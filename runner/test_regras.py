import unittest

from regras import (
    LONGE,
    alternar,
    banco_saturado,
    buscar_capacidade,
    dentro_do_slo,
    extrair,
    grupos_de_taxa,
    linha_do_tempo,
    lista_de_cpus,
    problemas_da_rodada,
    problemas_dos_nucleos,
    resumir,
    resumir_linha_do_tempo,
    taxa_comum,
)


def medida(**mudancas):
    base = {
        "requisicoes": 1000,
        "vazao": 100,
        "goodput": 100,
        "taxa_de_erros": 0,
        "perdidas": 0,
        "latencia_ms": {"med": 1, "p(95)": 5, "p(99)": 10},
        "recursos": {"cpu": {"api": 0.5, "carga": 1.0}},
        "dentro_do_slo": True,
    }
    return {**base, **mudancas}


class Busca(unittest.TestCase):
    def test_encontra_o_limite_com_a_precisao_pedida(self):
        for limite in (70, 999, 4000, 12_345, 87_654):
            with self.subTest(limite):
                achada = buscar_capacidade(lambda taxa: taxa <= limite, 2000)
                self.assertLessEqual(achada, limite)
                self.assertGreaterEqual(achada, limite / 1.06)

    def test_repeticao_em_passos_menores(self):
        for inicial in (9_000, 12_345, 15_000):
            with self.subTest(inicial):
                taxas = []
                achada = buscar_capacidade(lambda t: taxas.append(t) or t <= 12_345, inicial, fator=1.1)
                self.assertAlmostEqual(achada, 12_345, delta=12_345 * 0.06)
                self.assertLess(max(taxas), 12_345 * 1.3)

    def test_nem_a_minima_passa(self):
        self.assertIsNone(buscar_capacidade(lambda taxa: False, 2000))

    def test_para_na_maxima(self):
        self.assertEqual(buscar_capacidade(lambda taxa: True, 2000, maxima=50_000), 50_000)

    def test_um_soluco_isolado_nao_muda_o_resultado(self):
        vistas = set()

        def falha_na_primeira_vez(taxa):
            repetida = taxa in vistas
            vistas.add(taxa)
            return taxa <= 10_000 and repetida

        self.assertGreaterEqual(buscar_capacidade(falha_na_primeira_vez, 2000), 9_400)

    def test_reprovacao_longe_do_slo_nao_se_repete(self):
        for reprovada, vezes in ((False, 2), (LONGE, 1)):
            with self.subTest(reprovada):
                avaliadas = []
                buscar_capacidade(lambda t: avaliadas.append(t) or (t <= 10_000 or reprovada), 2000)
                self.assertEqual(avaliadas.count(16_000), vezes)


class Slo(unittest.TestCase):
    def test_limites(self):
        self.assertTrue(dentro_do_slo(medida()))
        self.assertFalse(dentro_do_slo(medida(latencia_ms={"p(99)": 100})))
        self.assertFalse(dentro_do_slo(medida(taxa_de_erros=0.001)))
        self.assertFalse(dentro_do_slo(medida(requisicoes=0, latencia_ms={})))

    def test_perdidas_contam_como_erro(self):
        self.assertTrue(dentro_do_slo(medida(requisicoes=100_000, perdidas=90)))
        self.assertFalse(dentro_do_slo(medida(requisicoes=100_000, perdidas=110)))
        self.assertFalse(dentro_do_slo(medida(requisicoes=100_000, perdidas=60, taxa_de_erros=0.0006)))


class Comparacao(unittest.TestCase):
    def test_taxa_comum_sai_da_mais_lenta(self):
        self.assertEqual(taxa_comum([30_000, 10_000, 20_000]), 7_000)

    def test_cada_repeticao_comeca_por_outra_stack(self):
        ordens = [alternar(["go", "node", "rust"], n) for n in range(3)]
        self.assertEqual([o[0] for o in ordens], ["go", "node", "rust"])
        self.assertTrue(all(sorted(o) == ["go", "node", "rust"] for o in ordens))

    def test_cpu_por_requisicao(self):
        resumo = resumir([medida(), medida()])
        self.assertEqual(resumo["cpu_us_por_requisicao"]["mediana"], 5_000)

    def test_banco_saturado(self):
        self.assertFalse(banco_saturado(medida(recursos={"cpu": {"postgres": 3.1}}), 4))
        self.assertTrue(banco_saturado(medida(recursos={"cpu": {"postgres": 3.3}}), 4))


class Rodada(unittest.TestCase):
    def test_gerador_saturado_ou_sem_medida_descarta(self):
        gerador = {"carga": 6, "llm": 8}
        self.assertEqual(problemas_da_rodada(medida(), gerador), [])
        self.assertTrue(problemas_da_rodada(medida(recursos={"cpu": {"api": 1, "carga": 3.7}}), gerador))
        self.assertTrue(problemas_da_rodada(medida(recursos={"cpu": {"carga": 1}}), gerador))
        self.assertTrue(problemas_da_rodada(medida(recursos={"cpu": {}}), gerador))
        # S6: o LLM falso também faz o papel do cliente.
        self.assertTrue(problemas_da_rodada(medida(recursos={"cpu": {"api": 1, "carga": 1, "llm": 5}}), gerador))

    def test_api_lenta_e_resultado_e_nao_descarte(self):
        self.assertEqual(problemas_da_rodada(medida(latencia_ms={"p(99)": 900}, perdidas=50), {"carga": 6}), [])

    def test_resumo_usa_a_mediana(self):
        resumo = resumir([medida(goodput=g) for g in (100, 101, 500)])
        self.assertEqual(resumo["goodput"]["mediana"], 101)
        self.assertEqual(resumo["rodadas"], 3)


    def test_p99_por_operacao_so_com_todas_as_rodadas(self):
        com = [medida(latencia_por_operacao_ms={"extrato": {"p(99)": p}, "transacao": {}}) for p in (4, 6, 5)]
        resumo = resumir(com)["p99_por_operacao_ms"]
        self.assertEqual((resumo.keys(), resumo["extrato"]["mediana"]), ({"extrato"}, 5))
        self.assertEqual(resumir([*com, medida()])["p99_por_operacao_ms"], {})


class Grupos(unittest.TestCase):
    CAPACIDADES = {"go": 1000, "node": 500, "python": 100}

    def test_o_segundo_grupo_deixa_a_mais_lenta_de_fora(self):
        grupos = grupos_de_taxa(self.CAPACIDADES, ["python", "go", "node"])
        self.assertEqual(grupos["todas"], (70, ["python", "go", "node"]))
        self.assertEqual(grupos["sem-a-mais-lenta"], (350, ["go", "node"]))

    def test_sem_segundo_grupo_com_duas_stacks_ou_nos_experimentos(self):
        self.assertEqual(grupos_de_taxa(self.CAPACIDADES, ["go", "node"]).keys(), {"todas"})
        self.assertEqual(grupos_de_taxa(self.CAPACIDADES, list(self.CAPACIDADES), com_grupos=False).keys(), {"todas"})

    def test_quem_nao_coube_no_slo_fica_fora(self):
        self.assertEqual(grupos_de_taxa({"go": 1000, "node": 0}, ["go", "node"]), {"todas": (700, ["go"])})
        self.assertEqual(grupos_de_taxa({"go": 0}, ["go"]), {})


class Extracao(unittest.TestCase):
    def test_usa_so_a_fase_de_medicao(self):
        r = extrair(
            {
                "http_reqs": {"values": {"count": 9999}},
                "http_reqs{scenario:medicao}": {"values": {"count": 1000}},
                "http_req_failed{scenario:medicao}": {"values": {"rate": 0.1}},
                "http_req_duration{scenario:medicao}": {"values": {"p(99)": 7}},
                "http_req_duration{scenario:medicao,name:extrato}": {"values": {"p(99)": 6}},
                "dropped_iterations": {"values": {"count": 50}},
                "dropped_iterations{scenario:medicao}": {"values": {"count": 2}},
            },
            duracao=10,
        )
        self.assertEqual((r["vazao"], r["goodput"], r["perdidas"]), (100, 90, 2))
        self.assertEqual(r["latencia_por_operacao_ms"], {"extrato": {"p(99)": 6}})

    def test_conversa_cortada_conta_como_erro(self):
        # S6: 10% de falhas HTTP e, das respostas 200, metade terminou sem o [DONE].
        r = extrair(
            {
                "http_reqs{scenario:medicao}": {"values": {"count": 1000}},
                "http_req_failed{scenario:medicao}": {"values": {"rate": 0.1}},
                "incompletas{scenario:medicao}": {"values": {"rate": 0.5}},
                "http_req_waiting{scenario:medicao}": {"values": {"p(99)": 25}},
            },
            duracao=10,
        )
        self.assertAlmostEqual(r["taxa_de_erros"], 0.55)
        self.assertAlmostEqual(r["goodput"], 45)
        self.assertEqual(r["primeiro_byte_ms"], {"p(99)": 25})


class Nucleos(unittest.TestCase):
    # i7-14700KF: 8 núcleos P com 2 threads (0 a 15) e 12 núcleos E (16 a 27).
    P = set(range(16))
    IRMAOS = {c: {c - c % 2, c - c % 2 + 1} for c in range(16)} | {c: {c} for c in range(16, 28)}

    def problemas(self, **mudancas):
        mapa = {
            "CPUS_API": "2,4",
            "CPUS_POSTGRES": "6-9",
            "CPUS_CARGA": "10-15",
            "CPUS_OBSERVABILIDADE": "16-19",
            "CPUS_LLM": "20-27",
            **mudancas,
        }
        return problemas_dos_nucleos({n: lista_de_cpus(v) for n, v in mapa.items()}, self.P, self.IRMAOS)

    def test_mapa_do_projeto(self):
        self.assertEqual(self.problemas(), [])

    def test_recusa_mapas_errados(self):
        errados = {
            "dois threads do mesmo núcleo": {"CPUS_API": "2,3"},
            "núcleo E no caminho medido": {"CPUS_API": "2,16", "CPUS_OBSERVABILIDADE": "17-19"},
            "LLM dividindo núcleo com a observabilidade": {"CPUS_LLM": "19-27"},
            "núcleo físico dividido": {"CPUS_POSTGRES": "5,7"},
            "CPU que não existe": {"CPUS_CARGA": "30-35"},
        }
        for caso, mudanca in errados.items():
            with self.subTest(caso):
                self.assertTrue(self.problemas(**mudanca))


class LinhaDoTempo(unittest.TestCase):
    def metricas(self, janelas):
        saida = {}
        for i, (requisicoes, p99) in enumerate(janelas):
            saida[f"http_reqs{{janela:{i}}}"] = {"values": {"count": requisicoes}}
            saida[f"http_req_failed{{janela:{i}}}"] = {"values": {"rate": 0}}
            saida[f"http_req_duration{{janela:{i}}}"] = {"values": {"med": p99 / 4, "p(99)": p99}}
        return saida

    def test_le_as_janelas_em_ordem_e_ignora_o_fim(self):
        metricas = self.metricas([(50, 40), (500, 3), (500, 2)])
        metricas["http_reqs{janela:fim}"] = {"values": {"count": 7}}
        pontos = linha_do_tempo(metricas, 5)
        self.assertEqual([p["inicio_s"] for p in pontos], [0, 5, 10])
        self.assertEqual([p["vazao"] for p in pontos], [10, 100, 100])
        self.assertEqual(pontos[0]["p99_ms"], 40)

    def test_resume_pela_mediana_de_cada_janela(self):
        rodadas = [
            {"linha_do_tempo": linha_do_tempo(self.metricas([(50, p), (500, 2)]), 5)}
            for p in (30, 40, 90)
        ]
        pontos = resumir_linha_do_tempo(rodadas)
        self.assertEqual(len(pontos), 2)
        self.assertEqual(pontos[0]["p99_ms"], 40)

    def test_sem_linha_em_alguma_rodada_nao_resume(self):
        rodadas = [{"linha_do_tempo": linha_do_tempo(self.metricas([(50, 3)]), 5)}, {}]
        self.assertEqual(resumir_linha_do_tempo(rodadas), [])
        self.assertEqual(resumir([medida(), medida()])["linha_do_tempo"], [])


if __name__ == "__main__":
    unittest.main()
