"""Regras da medição, sem Docker nem rede: SLO, busca da capacidade e validação."""

from statistics import mean, median, stdev

SLO_P99_MS = 100
SLO_ERROS = 0.001
CPU_MAXIMA_DO_GERADOR = 0.80
FRACAO_DA_CAPACIDADE = 0.90


def extrair(metricas, duracao):
    """Reduz o resumo do k6 ao que interessa, só da fase de medição."""

    def valores(nome):
        return metricas.get(nome, {}).get("values", {})

    fase = "scenario:medicao"
    requisicoes = valores(f"http_reqs{{{fase}}}").get("count", 0)
    erros = valores(f"http_req_failed{{{fase}}}").get("rate", 0)
    prefixo = f"http_req_duration{{{fase},name:"
    return {
        "requisicoes": requisicoes,
        "vazao": requisicoes / duracao,
        "goodput": requisicoes * (1 - erros) / duracao,
        "taxa_de_erros": erros,
        "perdidas": valores(f"dropped_iterations{{{fase}}}").get("count", 0),
        "latencia_ms": valores(f"http_req_duration{{{fase}}}"),
        "latencia_por_operacao_ms": {
            nome[len(prefixo) : -1]: metrica["values"]
            for nome, metrica in metricas.items()
            if nome.startswith(prefixo)
        },
    }


def dentro_do_slo(medida):
    """Iteração perdida também reprova: a taxa pedida não foi sustentada."""
    return (
        medida["requisicoes"] > 0
        and medida["latencia_ms"]["p(99)"] < SLO_P99_MS
        and medida["taxa_de_erros"] < SLO_ERROS
        and medida["perdidas"] == 0
    )


def gerador_saturado(medida, cpus_do_gerador):
    return medida["recursos"]["cpu"].get("carga", 0) > CPU_MAXIMA_DO_GERADOR * cpus_do_gerador


def buscar_capacidade(avaliar, inicial, precisao=0.05, minima=50, maxima=200_000):
    """Maior taxa aprovada por `avaliar`, ou None se nem a mínima passar.

    Dobra a taxa até reprovar e depois divide o intervalo ao meio. Uma reprovação
    é repetida uma vez, para que um soluço da máquina não derrube o resultado.
    """

    def passa(taxa):
        return avaliar(taxa) or avaliar(taxa)

    aprovada, reprovada = None, None
    taxa = inicial
    while reprovada is None or aprovada is None:
        if passa(taxa):
            aprovada = taxa
            if taxa >= maxima:
                return aprovada
            taxa = min(taxa * 2, maxima)
        else:
            reprovada = taxa
            if taxa <= minima:
                return None
            taxa = max(taxa // 2, minima)
    while reprovada - aprovada > aprovada * precisao:
        meio = (aprovada + reprovada) // 2
        if meio in (aprovada, reprovada):
            break
        if passa(meio):
            aprovada = meio
        else:
            reprovada = meio
    return aprovada


def problemas_da_rodada(medida, cpus_do_gerador):
    """Motivos para descartar e repetir uma rodada. Lista vazia: rodada válida.

    Só entram falhas da medição. Latência ou erros da API são resultado: ficam
    registrados em `dentro_do_slo`, e a rodada continua valendo.
    """
    problemas = []
    if medida["requisicoes"] == 0:
        problemas.append("nenhuma requisição medida")
    if "carga" not in medida["recursos"]["cpu"]:
        problemas.append("sem medida de CPU do gerador")
    elif gerador_saturado(medida, cpus_do_gerador):
        problemas.append("gerador de carga acima de 80% de CPU")
    return problemas


def resumir(rodadas):
    """Mediana e dispersão entre as rodadas válidas."""

    def estatisticas(valores):
        media = mean(valores)
        desvio = stdev(valores) if len(valores) > 1 else 0
        return {
            "mediana": median(valores),
            "minimo": min(valores),
            "maximo": max(valores),
            "coeficiente_de_variacao": desvio / media if media else 0,
        }

    return {
        "rodadas": len(rodadas),
        "dentro_do_slo": sum(r["dentro_do_slo"] for r in rodadas),
        "goodput": estatisticas([r["goodput"] for r in rodadas]),
        "p50_ms": estatisticas([r["latencia_ms"]["med"] for r in rodadas]),
        "p95_ms": estatisticas([r["latencia_ms"]["p(95)"] for r in rodadas]),
        "p99_ms": estatisticas([r["latencia_ms"]["p(99)"] for r in rodadas]),
        "perdidas": sum(r["perdidas"] for r in rodadas),
    }


def lista_de_cpus(texto):
    """'2,4' ou '6-9' -> conjunto de números."""
    cpus = set()
    for parte in texto.strip().split(","):
        inicio, _, fim = parte.partition("-")
        cpus.update(range(int(inicio), int(fim or inicio) + 1))
    return cpus


def problemas_dos_nucleos(mapa, nucleos_p, irmaos):
    """Confere o isolamento. `irmaos` leva cada CPU ao conjunto do seu núcleo físico."""
    problemas = []
    for nome, cpus in mapa.items():
        ausentes = cpus - irmaos.keys()
        if ausentes:
            problemas.append(f"{nome}: CPUs inexistentes {sorted(ausentes)}")
    if problemas:
        return problemas

    for nome, cpus in mapa.items():
        if nome != "CPUS_OBSERVABILIDADE" and not cpus <= nucleos_p:
            problemas.append(f"{nome}: {sorted(cpus - nucleos_p)} não são núcleos P")

    fisicos = {nome: set().union(*(irmaos[c] for c in cpus)) for nome, cpus in mapa.items()}
    nomes = list(mapa)
    for i, a in enumerate(nomes):
        for b in nomes[i + 1 :]:
            if fisicos[a] & fisicos[b]:
                problemas.append(f"{a} e {b} dividem um núcleo físico")

    api = mapa["CPUS_API"]
    if len(api) != 2 or any(len(irmaos[c] & api) > 1 for c in api):
        problemas.append("CPUS_API precisa de 2 CPUs em núcleos físicos diferentes")
    return problemas
