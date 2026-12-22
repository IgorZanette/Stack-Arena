"""As tabelas que a medição mostra no terminal quando termina."""

from medicao import avisos


def mostrar(resumos):
    capacidade = [r for r in resumos if r["tipo"] in ("capacidade", "taxa_fixa")]
    if capacidade:
        mostrar_capacidade(capacidade)
    saturacao = [r for r in resumos if r["tipo"] == "saturacao"]
    if saturacao:
        print(f"\n{'stack':<14}{'cenário':<9}{'goodput':>10}{'falhas':>9}{'p99 ms':>9}{'recuperação':>13}{'no ar':>7}")
        for r in saturacao:
            tempo = r["tempo_de_recuperacao_s"]
            recuperacao = f"{tempo['mediana']:.0f} s" if tempo else "não voltou"
            print(
                f"{r['stack']:<14}{r['cenario']:<9}{r['goodput_na_sobrecarga']['mediana']:>10.0f}"
                f"{r['falhas_na_sobrecarga']['mediana']:>9.1%}{r['p99_na_sobrecarga_ms']['mediana']:>9.0f}"
                f"{recuperacao:>13}"
                f"{r['sobreviveu']:>5}/{r['rodadas']}" + ("" if r["consistente"] else " DESCLASSIFICADA")
            )
    partidas = [r for r in resumos if r["tipo"] == "partida"]
    if partidas:
        print(f"\n{'stack':<14}{'1ª resposta':>13}{'RAM ociosa':>12}{'imagem':>10}")
        for r in partidas:
            print(
                f"{r['stack']:<14}{r['tempo_ate_1a_resposta_ms']['mediana']:>10.0f} ms"
                f"{r['memoria_ociosa_bytes']['mediana'] / 2**20:>8.0f} MiB{r['imagem_bytes'] / 2**20:>6.0f} MiB"
            )


def mostrar_capacidade(resumos):
    print(
        f"\n{'stack':<14}{'cenário':<9}{'capacidade':>11}{'variação':>10}"
        f"  {'grupo':<16}{'taxa comum':>11}{'p99 ms':>9}{'CPU µs/req':>12}{'no SLO':>8}"
    )
    for r in resumos:
        capacidade = r["capacidade"]
        inicio = f"{r['stack']:<14}{r['cenario']:<9}" + (
            f"{capacidade['mediana']:>11.0f}{capacidade['coeficiente_de_variacao']:>10.1%}"
            if capacidade
            else f"{'-':>11}{'-':>10}"
        )
        marca = avisos(r) + ("" if r["consistente"] else " DESCLASSIFICADA")
        if not r["grupos"]:
            print(inicio + marca)
        for grupo, g in r["grupos"].items():
            # Num experimento, "todas" são as stacks dele.
            nome = r.get("experimento", grupo) if grupo == "todas" else grupo
            print(
                f"{inicio}  {nome:<16}{g['taxa']:>11}{g['p99_ms']['mediana']:>9.2f}"
                f"{g['cpu_us_por_requisicao']['mediana']:>12.1f}{g['dentro_do_slo']:>6}/{g['rodadas']}{marca}"
            )
            inicio = " " * len(inicio)
