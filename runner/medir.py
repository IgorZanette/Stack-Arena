#!/usr/bin/env python3
"""Mede cada stack em cada cenário.

Nos cenários de capacidade: busca três vezes a maior taxa de cada stack dentro do
SLO e depois faz três rodadas em duas taxas comuns: a de todas e a de todas menos a
mais lenta. O S1 só faz as
rodadas, numa taxa fixa; o S8 passa da capacidade medida no S5; o S7 mede a partida,
sem carga. As stacks se alternam a cada repetição. O que já foi medido fica em
results/; rodar de novo continua de onde parou.

Depois vêm os experimentos: variações de uma stack, medidas com as mesmas regras
e comparadas só entre si.

Com --ensaio, só confere em cerca de um minuto por stack se a esteira funciona:
carga baixa, sem busca e sem gravar nada.
"""

import argparse
import sys
import time
from datetime import datetime, timezone
from statistics import median

import ambiente
import codigo
from ambiente import RAIZ, Falha
from bancada import CENARIOS, CONFIG, EXPERIMENTOS, SLO_ERROS, SLO_P99_MS, STACKS
from medicao import Medicao, carregar, gravar, informar
from regras import alternar, grupos_de_taxa
from tabelas import mostrar


def definir_taxas(pasta, cenario, stacks, capacidades, com_grupos=True):
    """Grupo -> (taxa comum, stacks), gravado para valer também ao retomar a medição.

    Só entram as stacks que couberam no SLO em alguma taxa. Sem `com_grupos`, só
    "todas": os experimentos não repetem as rodadas dos grupos.
    """
    if CENARIOS[cenario]["tipo"] == "taxa_fixa":
        return {"todas": (CENARIOS[cenario]["taxa"], stacks)}
    arquivo = pasta / f"taxa-{cenario}.json"
    salva = carregar(arquivo)
    if salva:
        novas = capacidades.keys() - salva["capacidades"].keys()
        if novas:
            raise Falha(
                f"a taxa comum do {cenario} foi calculada sem {', '.join(sorted(novas))}. "
                "Meça todas juntas, em outra PASTA="
            )
        return {grupo: (g["taxa"], g["stacks"]) for grupo, g in salva["grupos"].items()}

    grupos = grupos_de_taxa(capacidades, stacks, com_grupos)
    gravar(
        arquivo,
        {"capacidades": capacidades, "grupos": {g: {"taxa": t, "stacks": m} for g, (t, m) in grupos.items()}},
    )
    return grupos


def capacidades_da_base(pasta, cenario, stacks):
    """S8: a capacidade de cada stack no cenário de base, ou o motivo de não haver."""
    base = CENARIOS[cenario]["base"]
    salva = carregar(pasta / f"taxa-{base}.json")
    if not salva:
        raise Falha(f"o {cenario} usa a capacidade do {base}, que ainda não foi medido")
    capacidades, motivos = {}, {}
    for stack in stacks:
        resumo = carregar(pasta / stack / base / "resumo.json") or {}
        if not salva["capacidades"].get(stack):
            motivos[stack] = f"sem capacidade no {base}"
        elif resumo.get("limitada_pelo_gerador"):
            # Acima de uma capacidade que já era o teto do k6, ele saturaria.
            motivos[stack] = f"a capacidade no {base} foi o limite do gerador"
        else:
            capacidades[stack] = salva["capacidades"][stack]
    return capacidades, motivos


def medir_cenario(pasta, cenario, stacks, atraso_do_banco_ms=None, com_grupos=True):
    """Devolve os resumos e as falhas. Uma falha não interrompe as outras stacks."""
    tipo = CENARIOS[cenario]["tipo"]
    medicoes = {s: Medicao(s, cenario, pasta, atraso_do_banco_ms) for s in stacks}
    buscas = {s: [] for s in stacks}
    rodadas = {s: [] for s in stacks}
    falhas = {}

    def repetir(vezes, destino, passo, participantes):
        for numero in range(1, vezes + 1):
            for stack in alternar(participantes, numero - 1):
                if stack in falhas:
                    continue
                try:
                    destino[stack].append(passo(medicoes[stack], numero))
                except (Falha, OSError) as falha:
                    falhas[stack] = str(falha)
                    informar(f"FALHOU {stack} {cenario}: {falha}")
                finally:
                    ambiente.derrubar_api(stack)

    if tipo in ("partida", "saturacao"):
        if tipo == "partida":
            vezes, aptas, passo = CONFIG["partidas"], stacks, lambda medicao, n: medicao.partida(n)
        else:
            capacidades, motivos = capacidades_da_base(pasta, cenario, stacks)
            for stack, motivo in motivos.items():
                informar(f"{stack} {cenario}: não medido, {motivo}")
            vezes, aptas = CONFIG["rodadas"], [s for s in stacks if s in capacidades]
            passo = lambda medicao, n: medicao.saturacao(n, capacidades[medicao.stack])
        repetir(vezes, rodadas, passo, aptas)
        resumos = [medicoes[s].resumo_especial(rodadas[s]) for s in aptas if s not in falhas]
        return resumos, [f"{s} {cenario}" for s in falhas]

    if tipo == "capacidade":
        repetir(CONFIG["buscas"], buscas, lambda medicao, n: medicao.buscar(n), stacks)
        # Sem a capacidade de todas, a taxa comum sairia errada.
        if falhas:
            return [], [f"{s} {cenario}" for s in falhas]

    capacidades = {s: median(b["capacidade"] or 0 for b in buscas[s]) for s in stacks if buscas[s]}
    grupos = definir_taxas(pasta, cenario, stacks, capacidades, com_grupos)
    # Grupos com a mesma taxa compartilham as rodadas: cada stack mede cada taxa uma vez.
    for taxa in sorted({t for t, _ in grupos.values()}, reverse=True):
        participantes = [s for s in stacks if any(t == taxa and s in m for t, m in grupos.values())]
        nomes = ", ".join(g for g, (t, _) in grupos.items() if t == taxa)
        informar(f"{cenario}: rodadas a {taxa} req/s ({nomes})")
        repetir(
            CONFIG["rodadas"],
            rodadas,
            lambda medicao, n, taxa=taxa: (taxa, medicao.rodada(n, taxa)),
            participantes,
        )

    def por_grupo(stack):
        return {
            g: (t, [r for taxa, r in rodadas[stack] if taxa == t]) for g, (t, m) in grupos.items() if stack in m
        }

    resumos = [medicoes[s].resumo(buscas[s], por_grupo(s)) for s in stacks if s not in falhas]
    return resumos, [f"{s} {cenario}" for s in falhas]


def stacks_do_experimento(nome, stacks):
    """As da medição, quando o experimento muda o ambiente; senão, a base e as variações."""
    experimento = EXPERIMENTOS[nome]
    if "base" not in experimento:
        return list(stacks)
    return [experimento["base"], *experimento["variacoes"]]


def cenarios_do_experimento(nome, cenarios):
    """Na ordem da tabela, só os que também foram pedidos."""
    return [c for c in cenarios if c in EXPERIMENTOS[nome]["cenarios"]]


def medir_experimentos(pasta, nomes, cenarios, stacks):
    """Cada experimento numa pasta própria, com a taxa comum só das stacks dele."""
    resumos, falhas = [], []
    for nome in nomes:
        destino = pasta / "experimentos" / nome
        atraso = EXPERIMENTOS[nome].get("atraso_do_banco_ms")
        for cenario in cenarios_do_experimento(nome, cenarios):
            informar(f"experimento {nome}: {cenario}")
            try:
                novos, novas_falhas = medir_cenario(
                    destino, cenario, stacks_do_experimento(nome, stacks), atraso, com_grupos=False
                )
            except Falha as falha:
                novos, novas_falhas = [], [f"{nome} {cenario}"]
                informar(f"FALHOU experimento {nome} {cenario}: {falha}")
            resumos += [{**r, "experimento": nome} for r in novos]
            falhas += novas_falhas
    return resumos, falhas


def abrir_pasta(pasta):
    """Uma pasta só recebe medidas do mesmo código, máquina e configuração."""
    atual = {
        "codigo": ambiente.versao_do_codigo(),
        "maquina": ambiente.descrever_maquina(),
        "imagens": ambiente.imagens(),
        "configuracao": {
            **CONFIG,
            "cenarios": CENARIOS,
            "experimentos": EXPERIMENTOS,
            "slo": {"p99_ms": SLO_P99_MS, "taxa_de_erros": SLO_ERROS},
        },
    }
    arquivo = pasta / "metadata.json"
    anterior = carregar(arquivo)
    if anterior:
        mudou = [c for c in ("codigo", "maquina", "imagens", "configuracao") if anterior[c] != atual[c]]
        if mudou:
            raise Falha(f"results/{pasta.name} foi medida com outra versão de: {', '.join(mudou)}. Use PASTA=")
        return
    # O tamanho do código sai do commit, já conferido acima; vai para o site.
    inicio = datetime.now(timezone.utc).isoformat(timespec="seconds")
    gravar(arquivo, {"inicio": inicio, **atual, "tamanho_do_codigo": codigo.medir_todas()})


def marcar_fim(pasta):
    """Quando a medição parou pela última vez. Com várias noites, o site mostra o período."""
    arquivo = pasta / "metadata.json"
    gravar(arquivo, {**carregar(arquivo), "fim": datetime.now(timezone.utc).isoformat(timespec="seconds")})


def ler_opcoes():
    opcoes = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    opcoes.add_argument("--stacks", nargs="+", choices=list(STACKS))
    opcoes.add_argument("--cenarios", nargs="+", choices=list(CENARIOS), default=list(CENARIOS))
    opcoes.add_argument(
        "--experimentos",
        nargs="*",
        choices=list(EXPERIMENTOS),
        help="padrão: todos, se --stacks não for usado; sem nomes, nenhum",
    )
    opcoes.add_argument("--ensaio", action="store_true", help="só confere se a esteira funciona")
    opcoes.add_argument("--pasta", help="nome da pasta em results/ (padrão: a data de hoje)")
    args = opcoes.parse_args()
    # Sempre na ordem da tabela: o S8 depende do S5.
    args.cenarios = [c for c in CENARIOS if c in args.cenarios]
    if args.experimentos is None:
        args.experimentos = [] if args.stacks else list(EXPERIMENTOS)
    args.experimentos = [e for e in args.experimentos if cenarios_do_experimento(e, args.cenarios)]
    args.stacks = args.stacks or list(STACKS)
    return args


def main():
    args = ler_opcoes()
    pasta = None
    if not args.ensaio:
        impedimentos = ambiente.problemas_do_ambiente()
        if ambiente.versao_do_codigo()["alteracoes_sem_commit"]:
            impedimentos.append("há alterações sem commit")
        if impedimentos:
            raise Falha("a medição oficial não pode começar:\n  - " + "\n  - ".join(impedimentos))
        pasta = RAIZ / "results" / (args.pasta or f"{datetime.now():%Y-%m-%d}")
        abrir_pasta(pasta)
        informar(f"resultados em results/{pasta.name}")

    variacoes = [v for e in args.experimentos for v in EXPERIMENTOS[e].get("variacoes", [])]
    for stack in [*args.stacks, *variacoes]:
        ambiente.conferir_isolamento(stack)
        ambiente.compose("build", f"api-{stack}", stack=stack)
    if any("atraso_do_banco_ms" in EXPERIMENTOS[e] for e in args.experimentos):
        ambiente.compose("build", "rede", stack="rede")
    ambiente.compose("up", "-d", "--build", "--wait", "postgres", "llm", *ambiente.OBSERVABILIDADE)

    inicio = time.monotonic()
    resumos, falhas = [], []
    if args.ensaio:
        # A base dos experimentos já passa pelo ensaio principal; as variações, só
        # pelos cenários do experimento. O atraso até o banco não depende da stack:
        # basta conferi-lo com a primeira.
        ensaios = [(s, args.cenarios, None) for s in args.stacks]
        for e in args.experimentos:
            cenarios = cenarios_do_experimento(e, args.cenarios)
            ensaios += [(v, cenarios, None) for v in EXPERIMENTOS[e].get("variacoes", [])]
            if "atraso_do_banco_ms" in EXPERIMENTOS[e]:
                ensaios.append((args.stacks[0], cenarios, EXPERIMENTOS[e]["atraso_do_banco_ms"]))
        for stack, cenarios, atraso in ensaios:
            for cenario in cenarios:
                try:
                    Medicao(stack, cenario, atraso_do_banco_ms=atraso).ensaiar()
                except (Falha, OSError) as falha:
                    falhas.append(f"{stack} {cenario}")
                    informar(f"FALHOU {stack} {cenario}: {falha}")
            ambiente.derrubar_api(stack)
    else:
        for cenario in args.cenarios:
            try:
                novos, novas_falhas = medir_cenario(pasta, cenario, args.stacks)
            except Falha as falha:
                novos, novas_falhas = [], [cenario]
                informar(f"FALHOU {cenario}: {falha}")
            resumos += novos
            falhas += novas_falhas
        novos, novas_falhas = medir_experimentos(pasta, args.experimentos, args.cenarios, args.stacks)
        resumos += novos
        falhas += novas_falhas
        marcar_fim(pasta)

    if resumos:
        mostrar(resumos)
    informar(f"terminou em {(time.monotonic() - inicio) / 60:.0f} min, {len(falhas)} falha(s)")
    return 1 if falhas else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Falha as falha:
        sys.exit(f"Erro: {falha}")
    except KeyboardInterrupt:
        sys.exit("\nInterrompido. Rode o mesmo comando para continuar.")
