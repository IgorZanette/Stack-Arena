#!/usr/bin/env python3
"""Mede a capacidade sob SLO de cada stack, em cada cenário.

Para cada par: busca a maior taxa dentro do SLO e depois repete rodadas a 90%
dela. O que já foi medido fica em results/; rodar de novo continua de onde parou.

Com --ensaio, só confere em cerca de um minuto por stack se a esteira funciona:
carga baixa, sem busca e sem gravar nada.
"""

import argparse
import json
import sys
import time
from datetime import datetime, timezone

import ambiente
from ambiente import RAIZ, Falha
from regras import (
    FRACAO_DA_CAPACIDADE,
    SLO_ERROS,
    SLO_P99_MS,
    buscar_capacidade,
    dentro_do_slo,
    extrair,
    gerador_saturado,
    problemas_da_rodada,
    resumir,
)

CENARIOS = {"S1": 4000, "S2": 2000, "S5": 2000}  # taxa inicial da busca
CENARIOS_COM_ESCRITA = {"S5"}
TENTATIVAS_POR_RODADA = 3

CONFIG = {"rodadas": 5, "aquecimento": 60, "duracao": 60, "busca_aquecimento": 20, "busca_duracao": 15}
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
        self.cpus_do_gerador = len(ambiente.mapa_de_nucleos()["CPUS_CARGA"])

    def executar(self):
        resumo = carregar(self.pasta / "resumo.json")
        if resumo:
            informar(f"{self.stack} {self.cenario}: já medido")
            return resumo

        busca = carregar(self.pasta / "busca.json") or self.buscar()
        if busca["capacidade"] is None:
            raise Falha("nem a taxa mínima ficou dentro do SLO")
        taxa = int(busca["capacidade"] * FRACAO_DA_CAPACIDADE)
        rodadas = [self.rodada(n, taxa) for n in range(1, CONFIG["rodadas"] + 1)]
        resumo = {
            "stack": self.stack,
            "cenario": self.cenario,
            "capacidade": busca["capacidade"],
            "limitada_pelo_gerador": busca["limitada_pelo_gerador"],
            "taxa_das_rodadas": taxa,
            "consistente": all(r["consistente"] is not False for r in rodadas),
            **resumir(rodadas),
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

    def buscar(self):
        informar(f"{self.stack} {self.cenario}: buscando a capacidade")
        self.preparar()
        degraus = []

        def avaliar(taxa):
            medida = self.medir(taxa, CONFIG["busca_aquecimento"], CONFIG["busca_duracao"])
            degraus.append(medida)
            cpu = medida["recursos"]["cpu"]
            informar(
                f"  {taxa:>6} req/s  p99 {medida['latencia_ms'].get('p(99)', 0):7.2f} ms  "
                f"perdidas {medida['perdidas']:>6.0f}  "
                f"CPU api {cpu.get('api', 0):.2f} banco {cpu.get('postgres', 0):.2f} k6 {cpu.get('carga', 0):.2f}  "
                f"{'ok' if medida['dentro_do_slo'] else 'reprovada'}"
            )
            if not medida["dentro_do_slo"] and not ambiente.api_responde():
                ambiente.subir_api(self.stack)
            return medida["dentro_do_slo"]

        capacidade = buscar_capacidade(avaliar, CENARIOS[self.cenario])
        # Se o k6 saturou na menor taxa reprovada, o teto pode ser dele, não da API.
        reprovados = [d for d in degraus if not d["dentro_do_slo"] and d["taxa"] > (capacidade or 0)]
        menor = min((d["taxa"] for d in reprovados), default=None)
        saturado = any(gerador_saturado(d, self.cpus_do_gerador) for d in reprovados if d["taxa"] == menor)
        busca = {"capacidade": capacidade, "limitada_pelo_gerador": saturado, "degraus": degraus}
        gravar(self.pasta / "busca.json", busca)
        aviso = " (limite do gerador de carga, não da API)" if saturado else ""
        informar(f"  capacidade: {capacidade} req/s{aviso}")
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
                    f"  rodada {numero}: {medida['goodput']:.0f} req/s  "
                    f"p99 {medida['latencia_ms']['p(99)']:.2f} ms  perdidas {medida['perdidas']:.0f}"
                    + ("  DADOS INCONSISTENTES" if medida["consistente"] is False else "")
                )
                return medida
            # A tentativa descartada também fica registrada.
            gravar(self.pasta / f"rodada-{numero}.descartada-{tentativa}.json", medida)
            informar(f"  rodada {numero} descartada: {'; '.join(medida['problemas'])}")
        raise Falha(f"rodada {numero} inválida em {TENTATIVAS_POR_RODADA} tentativas")


def abrir_pasta(pasta):
    """Uma pasta só recebe medidas do mesmo código, máquina e configuração."""
    atual = {
        "codigo": ambiente.versao_do_codigo(),
        "maquina": ambiente.descrever_maquina(),
        "imagens": ambiente.imagens(),
        "configuracao": {**CONFIG, "slo": {"p99_ms": SLO_P99_MS, "taxa_de_erros": SLO_ERROS}},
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
    titulos = f"{'stack':<8}{'cenário':<9}{'capacidade':>11}{'goodput':>10}{'p99 ms':>9}{'variação':>10}{'no SLO':>8}"
    print(f"\n{titulos}")
    for r in resumos:
        marca = " *" if r["limitada_pelo_gerador"] else ""
        marca += "" if r["consistente"] else " DESCLASSIFICADA"
        print(
            f"{r['stack']:<8}{r['cenario']:<9}{r['capacidade']:>11}{r['goodput']['mediana']:>10.0f}"
            f"{r['p99_ms']['mediana']:>9.2f}{r['p99_ms']['coeficiente_de_variacao']:>10.1%}"
            f"{r['dentro_do_slo']:>6}/{r['rodadas']}{marca}"
        )
    if any(r["limitada_pelo_gerador"] for r in resumos):
        print("* limite do gerador de carga: a capacidade real da API pode ser maior")


def ler_opcoes():
    stacks = ambiente.stacks_disponiveis()
    opcoes = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    opcoes.add_argument("--stacks", nargs="+", choices=stacks, default=stacks)
    opcoes.add_argument("--cenarios", nargs="+", choices=list(CENARIOS), default=list(CENARIOS))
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
    for stack in args.stacks:
        for cenario in args.cenarios:
            # Uma falha não interrompe as outras medições.
            try:
                medicao = Medicao(stack, cenario, pasta)
                if args.ensaio:
                    medicao.ensaiar()
                else:
                    resumos.append(medicao.executar())
            except (Falha, OSError) as falha:
                falhas.append(f"{stack} {cenario}")
                informar(f"FALHOU {stack} {cenario}: {falha}")
        ambiente.derrubar_api(stack)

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
