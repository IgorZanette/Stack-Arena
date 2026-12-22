"""Cria resultados falsos, no formato do runner, para desenvolver o site.

Só as medidas são inventadas; quem as resume são as funções do próprio runner, então o
formato é sempre o de verdade. Os números não dizem nada sobre as stacks. O
metadata.json sai marcado como simulado, e o site mostra isso.

    make site-simular
"""

import json
import random
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "runner"))

from bancada import CENARIOS, CONFIG, EXPERIMENTOS, SLO_ERROS, SLO_P99_MS, STACKS
from codigo import medir_todas
from regras import (
    estatisticas,
    grupos_de_taxa,
    resumir_cenario,
    resumir_partidas,
    resumir_saturacao,
)

# Peso relativo inventado de cada stack, só para os gráficos terem forma.
PESO = {
    "rust": 1.0, "go": 0.85, "zig": 0.8, "bun": 0.7, "java": 0.6, "node": 0.5, "python": 0.18,
    "node-express": 0.36, "node-hono": 0.47, "java-nativo": 0.5,
}  # fmt: skip
CAPACIDADE_BASE = {"S1": 80_000, "S2": 40_000, "S3": 9_000, "S4": 60, "S5": 30_000, "S6": 6_000}
# Banco remoto: cada transação prende a conexão por algumas idas e voltas, e o pool de
# 20 põe um teto parecido em todas.
TETO_DO_BANCO_REMOTO = 4_000
PARTIDA_MS = {"java": 2400, "java-nativo": 70, "python": 900, "node": 450, "bun": 180}
MEMORIA_OCIOSA_MIB = {"java": 210, "java-nativo": 48, "python": 95, "node": 110, "bun": 60}
IMAGEM_MB = {"java": 290, "java-nativo": 143, "python": 160, "node": 230, "bun": 140}
# Latência extra no começo, com a API recém-iniciada: o JIT ainda compilando.
AQUECIMENTO_DO_JIT = {"java": 18, "node": 6, "bun": 3, "node-express": 6, "node-hono": 6, "python": 1.5}
REPETICOES = range(1, CONFIG["rodadas"] + 1)


def variar(valor, quanto=0.04):
    return valor * random.uniform(1 - quanto, 1 + quanto)


def gravar(caminho, dados):
    caminho.parent.mkdir(parents=True, exist_ok=True)
    caminho.write_text(json.dumps(dados, ensure_ascii=False, indent=2), encoding="utf-8")


def p99_do_cenario(cenario, uso):
    """A latência sobe devagar e dispara perto da capacidade."""
    maximo = CENARIOS[cenario].get("p99_ms", SLO_P99_MS)
    piso = 1000 if cenario == "S6" else 0  # a conversa ideal já dura 1 s
    return piso + (maximo - piso) * (0.02 + 0.25 * uso**3 if uso < 1 else 1 + 8 * (uso - 1))


def buscar(cenario, capacidade, gerador=False):
    degraus, taxa = [], max(capacidade / 16, 1)
    while taxa < capacidade * 1.6:
        p99 = variar(p99_do_cenario(cenario, taxa / capacidade), 0.08)
        degraus.append({"taxa": int(taxa), "latencia_ms": {"p(99)": p99}, "dentro_do_slo": taxa < capacidade})
        taxa *= 1.35
    return {
        "capacidade": capacidade,
        "limitada_pelo_gerador": gerador,
        "limitada_pelo_banco": False,
        "degraus": degraus,
    }


def linha_do_tempo(stack, taxa, p99):
    """Janelas desde a partida: a rampa de 30 s, o patamar e a medição."""
    pontos, janela = [], CONFIG["linha_do_tempo_janela"]
    for i in range((CONFIG["aquecimento"] + 1 + CONFIG["duracao"]) // janela):
        meio = i * janela + janela / 2
        frio = AQUECIMENTO_DO_JIT.get(stack, 0.3) * 2.718 ** (-meio / 12)
        pausa = 1.8 if stack in ("java", "node", "bun") and random.random() < 0.12 else 1
        atual = variar(p99 * (1 + frio) * pausa, 0.06)
        vazao = variar(taxa * min(1, 0.05 + 0.95 * meio / (CONFIG["aquecimento"] / 2)), 0.01)
        pontos.append({"inicio_s": i * janela, "vazao": vazao, "taxa_de_erros": 0, "p50_ms": atual / 4, "p99_ms": atual})
    return pontos


def rodada(stack, cenario, taxa, capacidade):
    uso, jit = taxa / capacidade, AQUECIMENTO_DO_JIT.get(stack, 0.3)
    p99 = p99_do_cenario(cenario, uso)
    memoria = (40 + 360 * (1 - PESO[stack])) * 2**20
    if cenario == "S6":
        memoria += taxa * (20 + 120 * (1 - PESO[stack])) * 1024
    vazao = variar(taxa, 0.005)
    latencia = {
        "med": p99 / 4, "p(90)": p99 / 2, "p(95)": p99 / 1.6, "p(99)": p99,
        "p(99.9)": p99 * (1.8 + jit / 6), "max": p99 * (4 + jit),
    }  # fmt: skip
    operacoes = {"extrato": p99 * 0.8, "transacao": p99 * 1.5} if cenario == "S5" else {}
    return {
        "vazao": vazao,
        "goodput": vazao,
        "perdidas": 0,
        "dentro_do_slo": True,
        "consistente": True,
        "latencia_ms": {nome: variar(valor) for nome, valor in latencia.items()},
        "latencia_por_operacao_ms": {nome: {"p(99)": variar(valor)} for nome, valor in operacoes.items()},
        "primeiro_byte_ms": {"p(99)": variar(55 + 40 * uso)} if cenario == "S6" else {},
        "linha_do_tempo": [] if cenario == "S6" else linha_do_tempo(stack, taxa, p99),
        "recursos": {"cpu": {"api": variar(2 * uso)}, "memoria_maxima_bytes": {"api": variar(memoria, 0.02)}},
    }


def saturacao(stack, capacidade):
    folga = 1 - PESO[stack]
    pedidas, falhas = capacidade * CONFIG["sobrecarga"] * CONFIG["duracao"], variar(0.33 + 0.3 * folga)
    return {
        "api_sobreviveu": not (stack == "node" and random.random() < 0.4),
        "tempo_de_recuperacao_s": None if stack == "python" else variar(5 + 25 * folga),
        "sobrecarga": {
            "requisicoes": pedidas,
            "perdidas": 0,
            "taxa_de_erros": falhas,
            "goodput": pedidas * (1 - falhas) / CONFIG["duracao"],
            "latencia_ms": {"p(99)": variar(800 + 3000 * folga)},
        },
        "recursos": {"memoria_maxima_bytes": {"api": variar((60 + 600 * folga) * 2**20)}},
    }


def partida(stack):
    return {
        "tempo_ate_1a_resposta_ms": variar(PARTIDA_MS.get(stack, 90)),
        "memoria_ociosa_bytes": variar(MEMORIA_OCIOSA_MIB.get(stack, 9) * 2**20),
        "imagem_bytes": IMAGEM_MB.get(stack, 18) * 10**6,
    }


def simular_cenario(pasta, cenario, stacks, com_grupos=True, atraso_ms=None):
    """O mesmo caminho do runner: buscas, taxa comum de cada grupo e rodadas."""
    tipo = CENARIOS[cenario]["tipo"]
    if tipo == "partida":
        for stack in stacks:
            resumo = {"stack": stack, "cenario": cenario, "tipo": tipo, "consistente": True}
            gravar(pasta / stack / cenario / "resumo.json", {**resumo, **resumir_partidas([partida(stack) for _ in REPETICOES])})
        return

    buscas, capacidades = {}, {}
    for stack in stacks:
        capacidade = variar(CAPACIDADE_BASE[cenario] * PESO[stack], 0.1)
        if atraso_ms:
            capacidade = 1 / (1 / capacidade + 1 / TETO_DO_BANCO_REMOTO)
        gerador = cenario == "S6" and stack == "rust"
        buscas[stack] = [buscar(cenario, int(variar(capacidade, 0.03)), gerador) for _ in REPETICOES]
        capacidades[stack] = estatisticas([b["capacidade"] for b in buscas[stack]])["mediana"]

    if tipo == "taxa_fixa":
        grupos = {"todas": (CENARIOS[cenario]["taxa"], stacks)}
        buscas = {stack: [] for stack in stacks}
    else:
        grupos = grupos_de_taxa(capacidades, stacks, com_grupos)
    for stack in stacks:
        for numero, busca in enumerate(buscas[stack], 1):
            gravar(pasta / stack / cenario / f"busca-{numero}.json", busca)
        por_grupo = {
            grupo: (taxa, [rodada(stack, cenario, taxa, capacidades[stack]) for _ in REPETICOES])
            for grupo, (taxa, membros) in grupos.items()
            if stack in membros
        }
        resumo = resumir_cenario(stack, cenario, tipo, buscas[stack], por_grupo)
        if atraso_ms:
            resumo["rede"] = {"atraso_ms": atraso_ms, "rtt_ms": estatisticas([variar(1.07, 0.01) for _ in REPETICOES])}
        gravar(pasta / stack / cenario / "resumo.json", resumo)
        if cenario == "S5" and com_grupos:
            extremos = {"stack": stack, "cenario": "S8", "tipo": "saturacao", "consistente": True}
            rodadas = [saturacao(stack, capacidades[stack]) for _ in REPETICOES]
            gravar(pasta / stack / "S8" / "resumo.json", {**extremos, **resumir_saturacao(rodadas)})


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
            "configuracao": {"slo": {"p99_ms": SLO_P99_MS, "taxa_de_erros": SLO_ERROS}},
            # O tamanho do código é o de verdade: não depende da medição.
            "tamanho_do_codigo": medir_todas(),
        },
    )
    for cenario, definicao in CENARIOS.items():
        # O S8 parte da capacidade do S5 e sai junto com ele.
        if definicao["tipo"] != "saturacao":
            simular_cenario(pasta, cenario, list(STACKS))
    for nome, experimento in EXPERIMENTOS.items():
        stacks = [experimento["base"], *experimento["variacoes"]] if "base" in experimento else list(STACKS)
        for cenario in experimento["cenarios"]:
            destino = pasta / "experimentos" / nome
            simular_cenario(destino, cenario, stacks, com_grupos=False, atraso_ms=experimento.get("atraso_do_banco_ms"))
    print(f"resultados simulados em {pasta.relative_to(RAIZ)}")


if __name__ == "__main__":
    main()
