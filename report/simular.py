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

from codigo import medir_todas
from regras import estatisticas

STACKS = ["go", "rust", "node", "bun", "python", "java", "zig"]
GRUPOS = {"entrega-1": ["go", "rust", "node", "bun"]}
# Peso relativo inventado de cada stack, só para os gráficos terem forma.
PESO = {"rust": 1.0, "go": 0.85, "zig": 0.8, "bun": 0.7, "java": 0.6, "node": 0.5, "python": 0.18}
# Os experimentos, com pesos também inventados: as variações do Node e a Java nativa.
FRAMEWORKS = {"node": 0.5, "node-express": 0.36, "node-hono": 0.47}
NATIVO = {"java": 0.6, "java-nativo": 0.5}
PESO |= FRAMEWORKS | NATIVO
# Banco remoto: cada transação prende a conexão por algumas idas e voltas de 1 ms, e
# o pool de 20 põe um teto parecido em todas. O valor do teto também é inventado.
TETO_DO_BANCO_REMOTO = 4_000
# S7: partida, memória parada e imagem, inventadas como o resto.
PARTIDA_MS = {"java": 2400, "java-nativo": 70, "python": 900, "node": 450, "bun": 180}
MEMORIA_OCIOSA_MIB = {"java": 210, "java-nativo": 48, "python": 95, "node": 110, "bun": 60}
IMAGEM_MB = {"java": 290, "java-nativo": 143, "python": 160, "node": 230, "bun": 140}
CAPACIDADE_BASE = {"S2": 40_000, "S3": 9_000, "S4": 60, "S5": 30_000, "S6": 6_000}
P99_MAXIMO = {"S4": 500, "S6": 1100}
# Latência extra no começo, com a API recém-iniciada: o JIT ainda compilando.
AQUECIMENTO_DO_JIT = {"java": 18, "node": 6, "bun": 3, "node-express": 6, "node-hono": 6, "python": 1.5}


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


def linha_do_tempo(stack, taxa, p99, janela=5, aquecimento=60, duracao=60):
    """Janelas desde a partida: a rampa de 30 s, o patamar e a medição."""
    pontos = []
    for i in range((aquecimento + 1 + duracao) // janela):
        meio = i * janela + janela / 2
        vazao = taxa * min(1, 0.05 + 0.95 * meio / (aquecimento / 2))
        frio = AQUECIMENTO_DO_JIT.get(stack, 0.3) * 2.718 ** (-meio / 12)
        pausa = 1.8 if stack in ("java", "node", "bun") and random.random() < 0.12 else 1
        atual = variar(p99 * (1 + frio) * pausa, 0.06)
        pontos.append(
            {"inicio_s": i * janela, "vazao": variar(vazao, 0.01), "taxa_de_erros": 0, "p50_ms": atual / 4, "p99_ms": atual}
        )
    return pontos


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
            "p90": variar(p99 / 2),
            "p999": variar(p99 * (1.8 + AQUECIMENTO_DO_JIT.get(stack, 0.3) / 6)),
            "maximo": variar(p99 * (4 + AQUECIMENTO_DO_JIT.get(stack, 0.3))),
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
        "p90_ms": campo("p90"),
        "p999_ms": campo("p999"),
        "maximo_ms": campo("maximo"),
        "linha_do_tempo": [] if cenario == "S6" else linha_do_tempo(stack, taxa, p99),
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
            "inicio": "2027-01-08T22:00:00+00:00",
            "fim": "2027-01-11T07:30:00+00:00",
            "codigo": {"commit": "simulado", "alteracoes_sem_commit": False},
            "maquina": {"cpu": "Intel(R) Core(TM) i7-14700KF", "cpus_logicas": 28, "sistema": "Linux"},
            "configuracao": {"grupos": GRUPOS, "slo": {"p99_ms": 100, "taxa_de_erros": 0.001}},
            # O tamanho do código é o de verdade: não depende da medição.
            "tamanho_do_codigo": medir_todas(),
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
        gravar(pasta / stack / "S7" / "resumo.json", partida(stack))

    experimentos = pasta / "experimentos"
    simular_experimento(experimentos / "frameworks-node", FRAMEWORKS, ["S1", "S2", "S5"])
    simular_experimento(experimentos / "java-nativo", NATIVO, ["S1", "S5", "S7"])
    simular_experimento(experimentos / "banco-remoto", {s: PESO[s] for s in STACKS}, ["S5"], TETO_DO_BANCO_REMOTO)
    print(f"resultados simulados em {pasta.relative_to(RAIZ)}")


def partida(stack):
    return {
        "stack": stack,
        "cenario": "S7",
        "tipo": "partida",
        "consistente": True,
        "partidas": 3,
        "tempo_ate_1a_resposta_ms": estatisticas([variar(PARTIDA_MS.get(stack, 90)) for _ in range(3)]),
        "memoria_ociosa_bytes": estatisticas([variar(MEMORIA_OCIOSA_MIB.get(stack, 9) * 2**20) for _ in range(3)]),
        "imagem_bytes": int(IMAGEM_MB.get(stack, 18) * 10**6),
    }


def simular_experimento(pasta, pesos, cenarios, teto=None):
    """Os cenários pedidos, com a taxa comum só das stacks do experimento.

    Com `teto`, o banco está longe: a capacidade de cada uma esbarra nele."""
    stacks = list(pesos)
    for cenario in cenarios:
        if cenario == "S7":
            for stack in stacks:
                gravar(pasta / stack / cenario / "resumo.json", partida(stack))
            continue
        capacidades = {}
        for stack in stacks:
            if cenario == "S1":
                capacidades[stack] = 80_000 * pesos[stack]
                continue
            base = CAPACIDADE_BASE[cenario] * pesos[stack]
            if teto:
                base = 1 / (1 / base + 1 / teto)
            buscas = []
            for numero in (1, 2, 3):
                capacidade = int(variar(base, 0.03))
                gravar(pasta / stack / cenario / f"busca-{numero}.json", {"capacidade": capacidade, "degraus": degraus(capacidade, 100)})
                buscas.append(capacidade)
            capacidades[stack] = estatisticas(buscas)["mediana"]
        taxa = 10_000 if cenario == "S1" else int(min(capacidades.values()) * 0.7)
        for stack in stacks:
            resumo = {
                "stack": stack,
                "cenario": cenario,
                "tipo": "taxa_fixa" if cenario == "S1" else "capacidade",
                "capacidade": None if cenario == "S1" else estatisticas([variar(capacidades[stack], 0.03) for _ in range(3)]),
                "limitada_pelo_gerador": False,
                "limitada_pelo_banco": False,
                "consistente": True,
                "grupos": {"todas": rodadas(stack, cenario, taxa, capacidades[stack])},
            }
            if teto:
                resumo["rede"] = {"atraso_ms": 1, "rtt_ms": estatisticas([variar(1.07, 0.01) for _ in range(3)])}
            gravar(pasta / stack / cenario / "resumo.json", resumo)


if __name__ == "__main__":
    main()
