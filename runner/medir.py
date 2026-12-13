#!/usr/bin/env python3
"""Mede a capacidade sob SLO de cada stack, em cada cenário.

Para cada cenário: busca três vezes a maior taxa de cada stack dentro do SLO e
depois faz cinco rodadas com a mesma taxa para todas. As stacks se alternam a cada
repetição. O que já foi medido fica em results/; rodar de novo continua de onde parou.

Com --ensaio, só confere em cerca de um minuto por stack se a esteira funciona:
carga baixa, sem busca e sem gravar nada.
"""

import argparse
import json
import sys
import time
from datetime import datetime, timezone
from statistics import median

import ambiente
from ambiente import RAIZ, Falha
from regras import (
    SLO_ERROS,
    SLO_P99_MS,
    alternar,
    banco_saturado,
    buscar_capacidade,
    dentro_do_slo,
    estatisticas,
    extrair,
    gerador_saturado,
    problemas_da_rodada,
    resumir,
    taxa_comum,
)

CENARIOS = ["S1", "S2", "S5"]
TAXA_INICIAL_DA_BUSCA = {"S2": 2000, "S5": 2000}
# O S1 não tem busca: o k6 satura antes das APIs mais rápidas, e o resultado seria a
# capacidade dele. A taxa fixa compara quanta CPU cada stack gasta por requisição.
TAXA_FIXA = {"S1": 10_000}
CENARIOS_COM_ESCRITA = {"S5"}
TENTATIVAS_POR_RODADA = 3

CONFIG = {
    "buscas": 3,
    "busca_aquecimento": 20,
    "busca_duracao": 15,
    "rodadas": 5,
    "aquecimento": 60,
    "duracao": 60,
}
ENSAIO = {"taxa": 500, "aquecimento": 4, "duracao": 8}


def informar(texto):
    print(f"[{datetime.now():%H:%M:%S}] {texto}", flush=True)


def gravar(caminho, dados):
    """Só troca o nome no fim: uma interrupção nunca deixa um arquivo pela metade."""
    caminho.parent.mkdir(parents=True, exist_ok=True)
    parcial = caminho.with_suffix(".parcial")
    parcial.write_text(json.dumps(dados, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    parcial.replace(caminho)


def carregar(caminho):
    return json.loads(caminho.read_text(encoding="utf-8")) if caminho.exists() else None


class Medicao:
    def __init__(self, stack, cenario, pasta=None):
        self.stack = stack
        self.cenario = cenario
        self.pasta = pasta and pasta / stack / cenario
        mapa = ambiente.mapa_de_nucleos()
        self.cpus_do_gerador = len(mapa["CPUS_CARGA"])
        self.cpus_do_banco = len(mapa["CPUS_POSTGRES"])

    def resumo(self, buscas, taxa, rodadas):
        """Sem rodadas quando nem a menor taxa coube no SLO."""
        capacidades = [b["capacidade"] or 0 for b in buscas]
        resumo = {
            "stack": self.stack,
            "cenario": self.cenario,
            "capacidade": estatisticas(capacidades) if capacidades else None,
            "limitada_pelo_gerador": any(b["limitada_pelo_gerador"] for b in buscas),
            "limitada_pelo_banco": any(b["limitada_pelo_banco"] for b in buscas),
            "taxa_das_rodadas": taxa,
            "consistente": all(r["consistente"] is not False for r in rodadas),
            **(resumir(rodadas) if rodadas else {"rodadas": 0}),
        }
        gravar(self.pasta / "resumo.json", resumo)
        return resumo

    def ensaiar(self):
        """Uma carga baixa, que qualquer stack atende, passando por toda a esteira."""
        self.preparar()
        medida = self.medir(**ENSAIO)
        recursos = medida["recursos"]
        problemas = []
        if not medida["dentro_do_slo"]:
            problemas.append("fora do SLO com carga baixa")
        if self.consistencia() is False:
            problemas.append("dados inconsistentes")
        if recursos["cpu"].keys() != {"api", "postgres", "carga"} or None in recursos.values():
            problemas.append("métricas incompletas")
        if problemas:
            raise Falha("; ".join(problemas))
        informar(f"{self.stack} {self.cenario}: ok")

    def consistencia(self):
        """None quando o cenário não escreve no banco."""
        return ambiente.banco_consistente() if self.cenario in CENARIOS_COM_ESCRITA else None

    def preparar(self):
        # Restaurar derruba as conexões, então a API sobe depois.
        ambiente.derrubar_api(self.stack)
        ambiente.banco("restaurar")
        ambiente.subir_api(self.stack)

    def medir(self, taxa, aquecimento, duracao):
        metricas, fim = ambiente.gerar_carga(self.cenario, taxa, aquecimento, duracao)
        medida = {"taxa": taxa, **extrair(metricas, duracao)}
        medida["recursos"] = ambiente.recursos(self.stack, fim, duracao)
        medida["dentro_do_slo"] = dentro_do_slo(medida)
        return medida

    def buscar(self, numero):
        arquivo = self.pasta / f"busca-{numero}.json"
        salva = carregar(arquivo)
        if salva:
            return salva

        # As repetições partem da capacidade já achada, em passos menores.
        anterior = carregar(self.pasta / f"busca-{numero - 1}.json") or {}
        inicial, fator = TAXA_INICIAL_DA_BUSCA[self.cenario], 2
        if anterior.get("capacidade"):
            inicial, fator = anterior["capacidade"], 1.2

        informar(f"{self.stack} {self.cenario}: busca {numero} da capacidade")
        self.preparar()
        degraus = []

        def avaliar(taxa):
            medida = self.medir(taxa, CONFIG["busca_aquecimento"], CONFIG["busca_duracao"])
            medida["gerador_saturado"] = gerador_saturado(medida, self.cpus_do_gerador)
            medida["banco_saturado"] = banco_saturado(medida, self.cpus_do_banco)
            # Com o k6 saturado, nem a aprovação é confiável.
            passou = medida["dentro_do_slo"] and not medida["gerador_saturado"]
            degraus.append(medida)
            cpu = medida["recursos"]["cpu"]
            informar(
                f"  {taxa:>6} req/s  p99 {medida['latencia_ms'].get('p(99)', 0):7.2f} ms  "
                f"perdidas {medida['perdidas']:>6.0f}  "
                f"CPU api {cpu.get('api', 0):.2f} banco {cpu.get('postgres', 0):.2f} k6 {cpu.get('carga', 0):.2f}  "
                f"{'ok' if passou else 'k6 saturado' if medida['gerador_saturado'] else 'reprovada'}"
            )
            if not medida["dentro_do_slo"] and not ambiente.api_responde():
                ambiente.subir_api(self.stack)
            return passou

        capacidade = buscar_capacidade(avaliar, inicial, fator)
        # Quem saturou na menor taxa acima da capacidade pode ser o teto, e não a API.
        acima = [d for d in degraus if d["taxa"] > (capacidade or 0)]
        menor = min((d["taxa"] for d in acima), default=None)
        limite = [d for d in acima if d["taxa"] == menor]
        busca = {
            "capacidade": capacidade,
            "limitada_pelo_gerador": any(d["gerador_saturado"] for d in limite),
            "limitada_pelo_banco": any(d["banco_saturado"] for d in limite),
            "degraus": degraus,
        }
        gravar(arquivo, busca)
        informar(f"  capacidade: {capacidade} req/s{avisos(busca)}")
        return busca

    def rodada(self, numero, taxa):
        arquivo = self.pasta / f"rodada-{numero}.json"
        salva = carregar(arquivo)
        if salva:
            return salva

        for tentativa in range(1, TENTATIVAS_POR_RODADA + 1):
            self.preparar()
            medida = self.medir(taxa, CONFIG["aquecimento"], CONFIG["duracao"])
            medida["consistente"] = self.consistencia()
            medida["problemas"] = problemas_da_rodada(medida, self.cpus_do_gerador)
            if not medida["problemas"]:
                gravar(arquivo, medida)
                informar(
                    f"  {self.stack} rodada {numero}: {medida['goodput']:.0f} req/s  "
                    f"p99 {medida['latencia_ms']['p(99)']:.2f} ms  perdidas {medida['perdidas']:.0f}"
                    + ("  DADOS INCONSISTENTES" if medida["consistente"] is False else "")
                )
                return medida
            # A tentativa descartada também fica registrada.
            gravar(self.pasta / f"rodada-{numero}.descartada-{tentativa}.json", medida)
            informar(f"  {self.stack} rodada {numero} descartada: {'; '.join(medida['problemas'])}")
        raise Falha(f"rodada {numero} inválida em {TENTATIVAS_POR_RODADA} tentativas")


def avisos(dados):
    """O que pode ter limitado a capacidade no lugar da API."""
    texto = " (limite do gerador de carga)" if dados["limitada_pelo_gerador"] else ""
    return texto + (" (limite do banco)" if dados["limitada_pelo_banco"] else "")


def definir_taxa(pasta, cenario, capacidades):
    """A taxa comum do cenário, gravada para valer também ao retomar a medição."""
    if cenario in TAXA_FIXA:
        return TAXA_FIXA[cenario]
    arquivo = pasta / f"taxa-{cenario}.json"
    salva = carregar(arquivo)
    if salva:
        novas = capacidades.keys() - salva["capacidades"].keys()
        if novas:
            raise Falha(
                f"a taxa comum do {cenario} foi calculada sem {', '.join(sorted(novas))}. "
                "Meça todas juntas, em outra PASTA="
            )
        return salva["taxa"]
    medidas = [c for c in capacidades.values() if c]
    taxa = taxa_comum(medidas) if medidas else None
    gravar(arquivo, {"taxa": taxa, "capacidades": capacidades})
    return taxa


def medir_cenario(pasta, cenario, stacks):
    """Devolve os resumos e as falhas. Uma falha não interrompe as outras stacks."""
    medicoes = {s: Medicao(s, cenario, pasta) for s in stacks}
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

    if cenario not in TAXA_FIXA:
        repetir(CONFIG["buscas"], buscas, lambda medicao, n: medicao.buscar(n), stacks)
        # Sem a capacidade de todas, a taxa comum sairia errada.
        if falhas:
            return [], [f"{s} {cenario}" for s in falhas]

    capacidades = {s: median(b["capacidade"] or 0 for b in buscas[s]) for s in stacks if buscas[s]}
    taxa = definir_taxa(pasta, cenario, capacidades)
    aptas = [s for s in stacks if capacidades.get(s, taxa)]
    if aptas:
        informar(f"{cenario}: rodadas a {taxa} req/s para todas")
        repetir(CONFIG["rodadas"], rodadas, lambda medicao, n: medicao.rodada(n, taxa), aptas)
    resumos = [medicoes[s].resumo(buscas[s], taxa, rodadas[s]) for s in stacks if s not in falhas]
    return resumos, [f"{s} {cenario}" for s in falhas]


def abrir_pasta(pasta):
    """Uma pasta só recebe medidas do mesmo código, máquina e configuração."""
    atual = {
        "codigo": ambiente.versao_do_codigo(),
        "maquina": ambiente.descrever_maquina(),
        "imagens": ambiente.imagens(),
        "configuracao": {
            **CONFIG,
            "taxa_fixa": TAXA_FIXA,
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
    gravar(arquivo, {"inicio": datetime.now(timezone.utc).isoformat(timespec="seconds"), **atual})


def mostrar(resumos):
    print(
        f"\n{'stack':<8}{'cenário':<9}{'capacidade':>11}{'variação':>10}"
        f"{'taxa comum':>12}{'p99 ms':>9}{'CPU µs/req':>12}{'no SLO':>8}"
    )
    for r in resumos:
        capacidade = r["capacidade"]
        colunas = (
            f"{capacidade['mediana']:>11.0f}{capacidade['coeficiente_de_variacao']:>10.1%}"
            if capacidade
            else f"{'-':>11}{'-':>10}"
        )
        if r["rodadas"]:
            colunas += f"{r['taxa_das_rodadas']:>12}{r['p99_ms']['mediana']:>9.2f}"
            colunas += f"{r['cpu_us_por_requisicao']['mediana']:>12.1f}{r['dentro_do_slo']:>6}/{r['rodadas']}"
        marca = avisos(r) + ("" if r["consistente"] else " DESCLASSIFICADA")
        print(f"{r['stack']:<8}{r['cenario']:<9}{colunas}{marca}")


def ler_opcoes():
    stacks = ambiente.stacks_disponiveis()
    opcoes = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    opcoes.add_argument("--stacks", nargs="+", choices=stacks, default=stacks)
    opcoes.add_argument("--cenarios", nargs="+", choices=CENARIOS, default=CENARIOS)
    opcoes.add_argument("--ensaio", action="store_true", help="só confere se a esteira funciona")
    opcoes.add_argument("--pasta", help="nome da pasta em results/ (padrão: a data de hoje)")
    return opcoes.parse_args()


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

    for stack in args.stacks:
        ambiente.conferir_isolamento(stack)
        ambiente.compose("build", f"api-{stack}", stack=stack)
    ambiente.compose("up", "-d", "--wait", "postgres", *ambiente.OBSERVABILIDADE)

    inicio = time.monotonic()
    resumos, falhas = [], []
    if args.ensaio:
        for stack in args.stacks:
            for cenario in args.cenarios:
                try:
                    Medicao(stack, cenario).ensaiar()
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
