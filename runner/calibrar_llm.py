"""Mede o k6 e o LLM falso sozinhos, sem API no meio.

Antes da medição oficial, confirma que nenhum dos dois limita o S6 na taxa dada:
o p99 deve ficar perto de 1 s, a conversa ideal, e a CPU de cada um abaixo do
limite que o runner usa para recusar uma taxa.

    make llm-calibrar TAXA=10000
"""

import argparse
import sys

import ambiente
from regras import CPU_MAXIMA_DO_GERADOR, extrair, gerador_saturado


def main():
    opcoes = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    opcoes.add_argument("taxas", nargs="+", type=int, help="conversas por segundo")
    opcoes.add_argument("--duracao", type=int, default=20)
    args = opcoes.parse_args()

    mapa = ambiente.mapa_de_nucleos()
    cpus = {"carga": len(mapa["CPUS_CARGA"]), "llm": len(mapa["CPUS_LLM"])}
    ambiente.compose("up", "-d", "--build", "--wait", "llm", *ambiente.OBSERVABILIDADE)
    saturou = False
    for taxa in args.taxas:
        metricas, fim = ambiente.gerar_carga("S6", taxa, 10, args.duracao, api="http://llm:8090")
        medida = extrair(metricas, args.duracao)
        medida["recursos"] = ambiente.recursos("nenhuma", fim, args.duracao)
        cpu = medida["recursos"]["cpu"]
        saturado = gerador_saturado(medida, cpus)
        saturou |= saturado
        print(
            f"{taxa:>6} conversas/s  p99 {medida['latencia_ms'].get('p(99)', 0):6.0f} ms  "
            f"1º token p99 {medida['primeiro_byte_ms'].get('p(99)', 0):5.0f} ms  "
            f"erros {medida['taxa_de_erros']:.2%}  perdidas {medida['perdidas']:.0f}  "
            f"CPU k6 {cpu.get('carga', 0) / cpus['carga']:.0%}  LLM {cpu.get('llm', 0) / cpus['llm']:.0%}"
            + (f"  acima de {CPU_MAXIMA_DO_GERADOR:.0%}" if saturado else ""),
            flush=True,
        )
    return 1 if saturou else 0


if __name__ == "__main__":
    sys.exit(main())
