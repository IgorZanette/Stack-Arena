"""Cria resultados falsos, no formato do runner, para desenvolver o site.

Os números são inventados e não dizem nada sobre as stacks. O metadata.json sai
marcado como simulado, e o site mostra isso no topo e em cada gráfico.

    make site-simular
"""

import json
import random
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "runner"))

from regras import estatisticas

STACKS = ["go", "rust", "node", "bun", "python", "java", "zig"]
GRUPOS = {"entrega-1": ["go", "rust", "node", "bun"]}
# Peso relativo inventado de cada stack, só para os gráficos terem forma.
PESO = {"rust": 1.0, "go": 0.85, "zig": 0.8, "bun": 0.7, "java": 0.6, "node": 0.5, "python": 0.18}
# Experimento de frameworks: as variações do Node, com pesos também inventados.
EXPERIMENTO = {"node": 0.5, "node-express": 0.36, "node-hono": 0.47}
PESO |= EXPERIMENTO
CAPACIDADE_BASE = {"S2": 40_000, "S3": 9_000, "S4": 60, "S5": 30_000, "S6": 6_000}
P99_MAXIMO = {"S4": 500, "S6": 1100}


def variar(valor, quanto=0.04):
    return valor * random.uniform(1 - quanto, 1 + quanto)


def gravar(caminho, dados):
    caminho.parent.mkdir(parents=True, exist_ok=True)
    caminho.write_text(json.dumps(dados, ensure_ascii=False, indent=2), encoding="utf-8")


def degraus(capacidade, p99_maximo):
    """Uma busca: a latência sobe devagar e dispara perto da capacidade."""
    medidas, taxa = [], max(capacidade / 16, 1)
    while taxa < capacidade * 1.6:
        uso = taxa / capacidade
        p99 = p99_maximo * (0.02 + 0.25 * uso**3) if uso < 1 else p99_maximo * (1 + 8 * (uso - 1))
        if p99_maximo > 500:  # S6: a conversa ideal já dura 1 s
            p99 = 1000 + (p99_maximo - 1000) * (0.1 + 0.7 * uso**3 if uso < 1 else 1 + 8 * (uso - 1))
        medidas.append({"taxa": int(taxa), "latencia_ms": {"p(99)": variar(p99, 0.08)}, "dentro_do_slo": uso < 1})
        taxa *= 1.35
    return medidas


def rodadas(stack, cenario, taxa, capacidade):
    uso = taxa / capacidade
    p99_maximo = P99_MAXIMO.get(cenario, 100)
    p99 = 1000 + 60 * uso if cenario == "S6" else p99_maximo * (0.02 + 0.25 * uso**3)
    memoria = (40 + 900 * (1 - PESO[stack]) * 0.4) * 2**20
    if cenario == "S6":
        memoria += taxa * (20 + 120 * (1 - PESO[stack])) * 1024
    medidas = [
        {
            "goodput": variar(taxa, 0.005),
            "cpu": variar(2 * uso * 1_000_000 / taxa),
            "p50": variar(p99 / 4),
            "p95": variar(p99 / 1.6),
            "p99": variar(p99),
            "memoria": variar(memoria, 0.02),
            "primeiro_byte": variar(55 + 40 * uso) if cenario == "S6" else 0,
        }
        for _ in range(3)
    ]

    def campo(nome):
        return estatisticas([m[nome] for m in medidas])

    return {
        "taxa": taxa,
        "rodadas": 3,
        "dentro_do_slo": 3,
        "goodput": campo("goodput"),
        "cpu_us_por_requisicao": campo("cpu"),
        "p50_ms": campo("p50"),
        "p95_ms": campo("p95"),
        "p99_ms": campo("p99"),
        "perdidas": 0,
        "memoria_maxima_bytes": campo("memoria"),
        "primeiro_byte_p99_ms": campo("primeiro_byte"),
    }


def main():
    random.seed(7)
    pasta = RAIZ / "report" / "simulado"
    gravar(
        pasta / "metadata.json",
        {
            "simulado": True,
            "inicio": "2027-01-01T00:00:00+00:00",
            "codigo": {"commit": "simulado", "alteracoes_sem_commit": False},
            "maquina": {"cpu": "Intel i7-14700KF (simulada)", "sistema": "Linux"},
            "configuracao": {"grupos": GRUPOS, "slo": {"p99_ms": 100, "taxa_de_erros": 0.001}},
        },
    )

    capacidades = {}
    for cenario, base in CAPACIDADE_BASE.items():
        capacidades[cenario] = {s: int(variar(base * PESO[s], 0.1)) for s in STACKS}
        for stack in STACKS:
            buscas = []
            for numero in (1, 2, 3):
                capacidade = int(variar(capacidades[cenario][stack], 0.03))
                busca = {"capacidade": capacidade, "degraus": degraus(capacidade, P99_MAXIMO.get(cenario, 100))}
                gravar(pasta / stack / cenario / f"busca-{numero}.json", busca)
                buscas.append(capacidade)
            capacidades[cenario][stack] = int(estatisticas(buscas)["mediana"])

    for cenario in ["S1", *CAPACIDADE_BASE]:
        if cenario == "S1":
            grupos = {"todas": (10_000, STACKS), **{g: (10_000, m) for g, m in GRUPOS.items()}}
        else:
            todas = capacidades[cenario]
            grupos = {"todas": (int(min(todas.values()) * 0.7), STACKS)}
            for grupo, membros in GRUPOS.items():
                grupos[grupo] = (int(min(todas[s] for s in membros) * 0.7), membros)
            gravar(
                pasta / f"taxa-{cenario}.json",
                {"capacidades": todas, "grupos": {g: {"taxa": t, "stacks": m} for g, (t, m) in grupos.items()}},
            )
        for stack in STACKS:
            capacidade = capacidades.get(cenario, {}).get(stack, 80_000 * PESO[stack])
            resumo = {
                "stack": stack,
                "cenario": cenario,
                "tipo": "taxa_fixa" if cenario == "S1" else "capacidade",
                "capacidade": None if cenario == "S1" else estatisticas([variar(capacidade, 0.03) for _ in range(3)]),
                "limitada_pelo_gerador": cenario == "S6" and stack == "rust",
                "limitada_pelo_banco": False,
                "consistente": True,
                "grupos": {
                    g: rodadas(stack, cenario, t, capacidade) for g, (t, membros) in grupos.items() if stack in membros
                },
            }
            gravar(pasta / stack / cenario / "resumo.json", resumo)

    for stack in STACKS:
        peso = PESO[stack]
        recuperacao = None if stack == "python" else estatisticas([variar(5 + 25 * (1 - peso)) for _ in range(3)])
        gravar(
            pasta / stack / "S8" / "resumo.json",
            {
                "stack": stack,
                "cenario": "S8",
                "tipo": "saturacao",
                "consistente": True,
                "rodadas": 3,
                "sobreviveu": 2 if stack == "node" else 3,
                "goodput_na_sobrecarga": estatisticas(
                    [variar(capacidades["S5"][stack] * (0.6 + 0.4 * peso)) for _ in range(3)]
                ),
                "falhas_na_sobrecarga": estatisticas([variar(0.3 * (1 - peso)) for _ in range(3)]),
                "p99_na_sobrecarga_ms": estatisticas([variar(800 + 3000 * (1 - peso)) for _ in range(3)]),
                "memoria_maxima_bytes": estatisticas([variar((60 + 600 * (1 - peso)) * 2**20) for _ in range(3)]),
                "voltou_ao_slo": 0 if recuperacao is None else 3,
                "tempo_de_recuperacao_s": recuperacao,
            },
        )
        gravar(
            pasta / stack / "S7" / "resumo.json",
            {
                "stack": stack,
                "cenario": "S7",
                "tipo": "partida",
                "consistente": True,
                "partidas": 3,
                "tempo_ate_1a_resposta_ms": estatisticas(
                    [variar({"java": 2400, "python": 900, "node": 450, "bun": 180}.get(stack, 90)) for _ in range(3)]
                ),
                "memoria_ociosa_bytes": estatisticas(
                    [
                        variar({"java": 210, "python": 95, "node": 110, "bun": 60}.get(stack, 9) * 2**20)
                        for _ in range(3)
                    ]
                ),
                "imagem_bytes": int({"java": 290, "python": 160, "node": 230, "bun": 140}.get(stack, 18) * 10**6),
            },
        )
    simular_experimento(pasta / "experimentos" / "frameworks-node")
    print(f"resultados simulados em {pasta.relative_to(RAIZ)}")


def simular_experimento(pasta):
    """S1, S2 e S5, com a taxa comum só das três versões do Node."""
    stacks = list(EXPERIMENTO)
    for cenario in ("S1", "S2", "S5"):
        capacidades = {}
        for stack in stacks:
            if cenario == "S1":
                capacidades[stack] = 80_000 * PESO[stack]
                continue
            buscas = []
            for numero in (1, 2, 3):
                capacidade = int(variar(CAPACIDADE_BASE[cenario] * PESO[stack], 0.03))
                gravar(pasta / stack / cenario / f"busca-{numero}.json", {"capacidade": capacidade, "degraus": degraus(capacidade, 100)})
                buscas.append(capacidade)
            capacidades[stack] = estatisticas(buscas)["mediana"]
        taxa = 10_000 if cenario == "S1" else int(min(capacidades.values()) * 0.7)
        for stack in stacks:
            gravar(
                pasta / stack / cenario / "resumo.json",
                {
                    "stack": stack,
                    "cenario": cenario,
                    "tipo": "taxa_fixa" if cenario == "S1" else "capacidade",
                    "capacidade": None if cenario == "S1" else estatisticas([variar(capacidades[stack], 0.03) for _ in range(3)]),
                    "limitada_pelo_gerador": False,
                    "limitada_pelo_banco": False,
                    "consistente": True,
                    "grupos": {"todas": rodadas(stack, cenario, taxa, capacidades[stack])},
                },
            )


if __name__ == "__main__":
    main()
