"""Regras da medição, sem Docker nem rede: SLO, busca da capacidade e validação."""

from statistics import mean, median, stdev

from bancada import SLO_ERROS, SLO_P99_MS

# Acima disto, o k6 já atrasa as próprias medidas, mesmo com CPU sobrando.
CPU_MAXIMA_DO_GERADOR = 0.60
CPU_MAXIMA_DO_BANCO = 0.80
# Da stack mais lenta: assim, todas atendem a taxa comum com folga.
FRACAO_DA_MENOR_CAPACIDADE = 0.70
# Uma reprovação assim não é soluço da máquina, e repeti-la só gastaria tempo.
LONGE_DO_SLO_P99 = 3
LONGE_DO_SLO_ERROS = 10
# Resposta de `avaliar` na busca: reprovada sem precisar repetir.
LONGE = "longe"


def extrair(metricas, duracao, fase="medicao"):
    """Reduz o resumo do k6 ao que interessa, só de uma fase medida."""

    def valores(nome):
        return metricas.get(nome, {}).get("values", {})

    fase = f"scenario:{fase}"
    requisicoes = valores(f"http_reqs{{{fase}}}").get("count", 0)
    falhas_http = valores(f"http_req_failed{{{fase}}}").get("rate", 0)
    # S6: a fração das respostas 200 que terminou sem o fim da conversa.
    incompletas = valores(f"incompletas{{{fase}}}").get("rate", 0)
    erros = falhas_http + (1 - falhas_http) * incompletas
    prefixo = f"http_req_duration{{{fase},name:"
    return {
        "requisicoes": requisicoes,
        "vazao": requisicoes / duracao,
        "goodput": requisicoes * (1 - erros) / duracao,
        "taxa_de_erros": erros,
        "perdidas": valores(f"dropped_iterations{{{fase}}}").get("count", 0),
        "latencia_ms": valores(f"http_req_duration{{{fase}}}"),
        # S6: até o primeiro token. Nos outros cenários, o k6 não o separa.
        "primeiro_byte_ms": valores(f"http_req_waiting{{{fase}}}"),
        "latencia_por_operacao_ms": {
            nome[len(prefixo) : -1]: metrica["values"]
            for nome, metrica in metricas.items()
            if nome.startswith(prefixo)
        },
    }


def linha_do_tempo(metricas, janela):
    """Vazão, erros e latência de cada janela, desde o início do aquecimento."""
    pontos = []
    while f"http_reqs{{janela:{len(pontos)}}}" in metricas:
        indice = len(pontos)

        def valores(nome):
            return metricas.get(f"{nome}{{janela:{indice}}}", {}).get("values", {})

        latencia = valores("http_req_duration")
        pontos.append(
            {
                "inicio_s": indice * janela,
                "vazao": valores("http_reqs").get("count", 0) / janela,
                "taxa_de_erros": valores("http_req_failed").get("rate", 0),
                "p50_ms": latencia.get("med"),
                "p99_ms": latencia.get("p(99)"),
            }
        )
    return pontos


def resumir_linha_do_tempo(rodadas):
    """Mediana de cada janela entre as rodadas. Vazia se alguma rodada não tiver a linha."""
    linhas = [r.get("linha_do_tempo") or [] for r in rodadas]
    if not linhas or not all(linhas):
        return []
    pontos = []
    for i in range(min(len(linha) for linha in linhas)):
        ponto = {"inicio_s": linhas[0][i]["inicio_s"]}
        for campo in ("vazao", "taxa_de_erros", "p50_ms", "p99_ms"):
            valores = [linha[i][campo] for linha in linhas if linha[i][campo] is not None]
            ponto[campo] = median(valores) if valores else None
        pontos.append(ponto)
    return pontos


def fracao_de_falhas(medida):
    """Requisição perdida pelo k6 conta como erro: o cliente ficou sem resposta."""
    falhas = medida["requisicoes"] * medida["taxa_de_erros"] + medida["perdidas"]
    pedidas = medida["requisicoes"] + medida["perdidas"]
    return falhas / pedidas if pedidas else 1


def dentro_do_slo(medida, p99_maximo=SLO_P99_MS):
    if medida["requisicoes"] == 0:
        return False
    return medida["latencia_ms"]["p(99)"] < p99_maximo and fracao_de_falhas(medida) < SLO_ERROS


def longe_do_slo(medida, p99_maximo=SLO_P99_MS):
    if medida["requisicoes"] == 0:
        return True
    return (
        medida["latencia_ms"]["p(99)"] >= LONGE_DO_SLO_P99 * p99_maximo
        or fracao_de_falhas(medida) >= LONGE_DO_SLO_ERROS * SLO_ERROS
    )


def tempo_de_recuperacao(janelas, segundos_por_janela):
    """Segundos até a API voltar ao SLO e ficar nele, ou None se não voltar.

    `janelas` diz, em ordem, se cada janela depois da sobrecarga ficou no SLO.
    """
    ultima_fora = max((i for i, ok in enumerate(janelas) if not ok), default=-1)
    if ultima_fora == len(janelas) - 1:
        return None
    return (ultima_fora + 1) * segundos_por_janela


def gerador_saturado(medida, cpus_do_gerador):
    """`cpus_do_gerador` leva cada serviço do lado do cliente às CPUs dele: o k6 e o
    LLM falso do S6. Os dois fazem o papel de quem chama a API."""
    cpu = medida["recursos"]["cpu"]
    return any(cpu.get(servico, 0) > CPU_MAXIMA_DO_GERADOR * cpus for servico, cpus in cpus_do_gerador.items())


def banco_saturado(medida, cpus_do_banco):
    return medida["recursos"]["cpu"].get("postgres", 0) > CPU_MAXIMA_DO_BANCO * cpus_do_banco


def taxa_comum(capacidades):
    """Uma taxa só para todas as stacks: a única forma de comparar latência e CPU."""
    return int(min(capacidades) * FRACAO_DA_MENOR_CAPACIDADE)


def grupos_de_taxa(capacidades, stacks, com_grupos=True):
    """Grupo -> (taxa comum, stacks), só com as que couberam no SLO em alguma taxa.

    A taxa de "todas" sai da mais lenta e pode deixar as outras quase ociosas. Por isso,
    um segundo grupo compara todas menos a mais lenta deste cenário, na taxa delas.
    """
    aptas = [s for s in stacks if capacidades.get(s)]
    if not aptas:
        return {}
    grupos = {"todas": aptas}
    if com_grupos and len(aptas) > 2:
        mais_lenta = min(aptas, key=lambda s: capacidades[s])
        grupos["sem-a-mais-lenta"] = [s for s in aptas if s != mais_lenta]
    return {grupo: (taxa_comum([capacidades[s] for s in membros]), membros) for grupo, membros in grupos.items()}


def alternar(stacks, repeticao):
    """Muda quem começa a cada repetição, para a temperatura não favorecer ninguém."""
    inicio = repeticao % len(stacks)
    return stacks[inicio:] + stacks[:inicio]


def buscar_capacidade(avaliar, inicial, fator=2, precisao=0.05, minima=50, maxima=200_000):
    """Maior taxa aprovada por `avaliar`, ou None se nem a mínima passar.

    Multiplica a taxa por `fator` até reprovar e depois divide o intervalo ao meio.
    `avaliar` devolve True, False ou LONGE. Uma reprovação perto do SLO (False) é
    repetida uma vez, para que um soluço da máquina não derrube o resultado.
    """

    def passa(taxa):
        resultado = avaliar(taxa)
        if resultado is False:
            resultado = avaliar(taxa)
        return resultado is True

    aprovada, reprovada = None, None
    taxa = inicial
    while reprovada is None or aprovada is None:
        if passa(taxa):
            aprovada = taxa
            if taxa >= maxima:
                return aprovada
            taxa = min(int(taxa * fator), maxima)
        else:
            reprovada = taxa
            if taxa <= minima:
                return None
            taxa = max(int(taxa / fator), minima)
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
    if not {"api", "carga"} <= medida["recursos"]["cpu"].keys():
        problemas.append("sem medida de CPU da API ou do gerador")
    elif gerador_saturado(medida, cpus_do_gerador):
        problemas.append(f"gerador de carga acima de {CPU_MAXIMA_DO_GERADOR:.0%} de CPU")
    return problemas


def estatisticas(valores):
    media = mean(valores)
    desvio = stdev(valores) if len(valores) > 1 else 0
    return {
        "mediana": median(valores),
        "minimo": min(valores),
        "maximo": max(valores),
        "coeficiente_de_variacao": desvio / media if media else 0,
    }


def resumir_saturacao(rodadas):
    """S8: o que acontece acima da capacidade e quanto a API leva para voltar."""
    tempos = [r["tempo_de_recuperacao_s"] for r in rodadas]
    voltou = [t for t in tempos if t is not None]
    return {
        "rodadas": len(rodadas),
        "sobreviveu": sum(r["api_sobreviveu"] for r in rodadas),
        "goodput_na_sobrecarga": estatisticas([r["sobrecarga"]["goodput"] for r in rodadas]),
        "falhas_na_sobrecarga": estatisticas([fracao_de_falhas(r["sobrecarga"]) for r in rodadas]),
        "p99_na_sobrecarga_ms": estatisticas([r["sobrecarga"]["latencia_ms"].get("p(99)", 0) for r in rodadas]),
        "memoria_maxima_bytes": estatisticas(
            [r["recursos"]["memoria_maxima_bytes"].get("api", 0) for r in rodadas]
        ),
        "voltou_ao_slo": len(voltou),
        "tempo_de_recuperacao_s": estatisticas(voltou) if voltou else None,
    }


def resumir_partidas(partidas):
    """S7: partida e memória ociosa, sem carga."""
    return {
        "partidas": len(partidas),
        "tempo_ate_1a_resposta_ms": estatisticas([p["tempo_ate_1a_resposta_ms"] for p in partidas]),
        "memoria_ociosa_bytes": estatisticas([p["memoria_ociosa_bytes"] for p in partidas]),
        "imagem_bytes": partidas[-1]["imagem_bytes"],
    }


def resumir_operacoes(rodadas):
    """p99 de cada operação, como extrato e transação no S5, se todas as rodadas o tiverem."""
    linhas = [r.get("latencia_por_operacao_ms", {}) for r in rodadas]
    return {
        operacao: estatisticas([linha[operacao]["p(99)"] for linha in linhas])
        for operacao in linhas[0]
        if all("p(99)" in linha.get(operacao, {}) for linha in linhas)
    }


def resumir(rodadas):
    """Mediana e dispersão entre as rodadas válidas."""
    return {
        "rodadas": len(rodadas),
        "dentro_do_slo": sum(r["dentro_do_slo"] for r in rodadas),
        "goodput": estatisticas([r["goodput"] for r in rodadas]),
        "cpu_us_por_requisicao": estatisticas(
            [r["recursos"]["cpu"]["api"] / r["vazao"] * 1_000_000 for r in rodadas]
        ),
        "p50_ms": estatisticas([r["latencia_ms"]["med"] for r in rodadas]),
        "p95_ms": estatisticas([r["latencia_ms"]["p(95)"] for r in rodadas]),
        "p99_ms": estatisticas([r["latencia_ms"]["p(99)"] for r in rodadas]),
        # A cauda: o k6 guarda p90, p99,9 e o máximo de cada rodada.
        "p90_ms": estatisticas([r["latencia_ms"].get("p(90)", 0) for r in rodadas]),
        "p999_ms": estatisticas([r["latencia_ms"].get("p(99.9)", 0) for r in rodadas]),
        "maximo_ms": estatisticas([r["latencia_ms"].get("max", 0) for r in rodadas]),
        "p99_por_operacao_ms": resumir_operacoes(rodadas),
        "linha_do_tempo": resumir_linha_do_tempo(rodadas),
        "perdidas": sum(r["perdidas"] for r in rodadas),
        "memoria_maxima_bytes": estatisticas(
            [r["recursos"].get("memoria_maxima_bytes", {}).get("api", 0) for r in rodadas]
        ),
        # S6: até o primeiro token. Nos outros cenários, o k6 não o separa.
        "primeiro_byte_p99_ms": estatisticas([r.get("primeiro_byte_ms", {}).get("p(99)", 0) for r in rodadas]),
    }


def resumir_cenario(stack, cenario, tipo, buscas, por_grupo):
    """O resumo.json dos cenários com rodadas em taxa comum.

    `por_grupo` leva cada grupo à taxa dele e às rodadas da stack nessa taxa. Fica
    vazio quando nem a menor taxa coube no SLO.
    """
    return {
        "stack": stack,
        "cenario": cenario,
        "tipo": tipo,
        "capacidade": estatisticas([b["capacidade"] or 0 for b in buscas]) if buscas else None,
        "limitada_pelo_gerador": any(b["limitada_pelo_gerador"] for b in buscas),
        "limitada_pelo_banco": any(b["limitada_pelo_banco"] for b in buscas),
        "consistente": all(r["consistente"] is not False for _, rodadas in por_grupo.values() for r in rodadas),
        "grupos": {grupo: {"taxa": taxa, **resumir(rodadas)} for grupo, (taxa, rodadas) in por_grupo.items() if rodadas},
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

    # O LLM falso só precisa de núcleos próprios, e cabe nos núcleos E.
    for nome, cpus in mapa.items():
        if nome not in ("CPUS_OBSERVABILIDADE", "CPUS_LLM") and not cpus <= nucleos_p:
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
