"""Fluxo da medição oficial com um ambiente simulado: sem Docker e sem espera."""

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import medir


class AmbienteFalso:
    """APIs que respeitam o SLO até a própria capacidade, em requisições por segundo."""

    def __init__(self):
        self.capacidades = {"go": 20_000, "node": 10_000, "python": 2_000}
        self.teto_do_gerador = 1_000_000
        self.cpu_do_banco = 1.0
        self.consistente = True
        self.no_ar = None
        self.quebrada = None
        self.cai_na_sobrecarga = None
        self.cargas = []  # (stack, taxa, duração)
        self.aquecimentos = []
        self.subidas = 0
        self.atrasos = []  # (stack, atraso em ms)

    def mapa_de_nucleos(self):
        return {
            "CPUS_CARGA": {10, 11, 12, 13, 14, 15},
            "CPUS_POSTGRES": {6, 7, 8, 9},
            "CPUS_LLM": set(range(20, 28)),
        }

    def fase(self, nome, taxa, duracao):
        perdidas = 0 if taxa <= min(self.capacidades[self.no_ar], self.teto_do_gerador) else taxa
        fase = f"scenario:{nome}"
        return {
            f"http_reqs{{{fase}}}": {"values": {"count": taxa * duracao - perdidas}},
            f"http_req_failed{{{fase}}}": {"values": {"rate": 0}},
            f"http_req_duration{{{fase}}}": {"values": {"med": 1, "p(95)": 2, "p(99)": 3}},
            f"dropped_iterations{{{fase}}}": {"values": {"count": perdidas}},
        }

    def gerar_carga(self, cenario, taxa, aquecimento, duracao, **extras):
        self.cargas.append((self.no_ar, taxa, duracao))
        self.aquecimentos.append(aquecimento)
        if cenario != "S8":
            return self.fase("medicao", taxa, duracao), 0
        # A API derrubada pela sobrecarga não volta; a que aguenta volta na hora.
        metricas = self.fase("sobrecarga", taxa, duracao)
        base = 0 if self.no_ar == self.cai_na_sobrecarga else extras["base"]
        for i in range(extras["recuperacao"] // extras["janela"]):
            metricas.update(self.fase(f"recuperacao_{i}", base, extras["janela"]))
        return metricas, 0

    def partida(self, stack):
        self.subir_api(stack)
        return {"go": 15.0, "node": 400.0}.get(stack, 100.0)

    def memoria(self, stack):
        return 50 * 2**20

    def tamanho_da_imagem(self, stack):
        return 20 * 2**20

    def recursos(self, stack, fim, duracao):
        gerador = 6 * min(self.cargas[-1][1] / self.teto_do_gerador, 1)
        cpu = {"api": 1.0, "postgres": self.cpu_do_banco, "carga": gerador, "llm": 0.1}
        return {"cpu": cpu, "memoria_maxima_bytes": {"api": 100 * 2**20}}

    def banco_consistente(self):
        return self.consistente

    def api_responde(self, timeout=2):
        return self.no_ar is not None and self.no_ar != self.cai_na_sobrecarga

    def banco(self, comando):
        pass

    def subir_api(self, stack):
        if stack == self.quebrada:
            raise medir.Falha("não subiu")
        self.no_ar = stack
        self.subidas += 1

    def atrasar_banco(self, stack, atraso_ms):
        self.atrasos.append((stack, atraso_ms))
        return {"atraso_ms": atraso_ms, "rtt_ms": atraso_ms + 0.05}

    def derrubar_api(self, stack):
        self.no_ar = None


class Fluxo(unittest.TestCase):
    def setUp(self):
        temporaria = tempfile.TemporaryDirectory()
        self.addCleanup(temporaria.cleanup)
        self.pasta = Path(temporaria.name)
        self.ambiente = AmbienteFalso()
        for contexto in (
            mock.patch.object(medir, "ambiente", self.ambiente),
            mock.patch.dict(medir.CONFIG, espera_ociosa=0),
            contextlib.redirect_stdout(io.StringIO()),
        ):
            contexto.__enter__()
            self.addCleanup(contexto.__exit__, None, None, None)

    def medir(self, cenario="S5", stacks=("go", "node")):
        # Sem a Entrega 1 inteira nos testes, um grupo próprio.
        with mock.patch.object(medir, "GRUPOS", {"rapidas": ["go", "node"]}):
            return self._medir(cenario, stacks)

    def _medir(self, cenario, stacks):
        resumos, self.falhas = medir.medir_cenario(self.pasta, cenario, list(stacks))
        return {r["stack"]: r for r in resumos}

    def arquivos(self, par="go/S5"):
        return sorted(p.name for p in (self.pasta / par).iterdir())

    def rodadas_feitas(self):
        return [(s, taxa) for s, taxa, duracao in self.ambiente.cargas if duracao == medir.CONFIG["duracao"]]

    def test_capacidade_repetida_e_taxa_comum(self):
        resumos = self.medir()
        for stack, real in self.ambiente.capacidades.items():
            if stack not in resumos:
                continue
            capacidade = resumos[stack]["capacidade"]
            self.assertAlmostEqual(capacidade["mediana"], real, delta=real * 0.06)
        taxas = {taxa for _, taxa in self.rodadas_feitas()}
        taxa = int(resumos["node"]["capacidade"]["mediana"] * 0.7)
        self.assertEqual(taxas, {taxa})
        self.assertEqual(resumos["go"]["grupos"]["todas"]["rodadas"], medir.CONFIG["rodadas"])
        self.assertEqual(resumos["go"]["grupos"]["rapidas"]["taxa"], taxa)
        self.assertEqual(self.arquivos(), [*(f"busca-{n}.json" for n in (1, 2, 3)), "resumo.json", f"rodadas-{taxa}"])
        rodadas = [f"rodada-{n}.json" for n in range(1, medir.CONFIG["rodadas"] + 1)]
        self.assertEqual(self.arquivos(f"go/S5/rodadas-{taxa}"), rodadas)

    def test_grupo_tem_taxa_propria_e_a_lenta_so_mede_a_de_todas(self):
        resumos = self.medir(stacks=("go", "node", "python"))
        todas = int(resumos["python"]["capacidade"]["mediana"] * 0.7)
        rapidas = int(resumos["node"]["capacidade"]["mediana"] * 0.7)
        self.assertEqual(resumos["go"]["grupos"].keys(), {"todas", "rapidas"})
        self.assertEqual(resumos["python"]["grupos"].keys(), {"todas"})
        grupos = resumos["go"]["grupos"]
        self.assertEqual((grupos["todas"]["taxa"], grupos["rapidas"]["taxa"]), (todas, rapidas))
        feitas = self.rodadas_feitas()
        self.assertEqual(len(feitas), medir.CONFIG["rodadas"] * 5)
        self.assertEqual({s for s, t in feitas if t == rapidas}, {"go", "node"})
        medir.mostrar(list(resumos.values()))

    def test_so_o_primeiro_degrau_da_busca_aquece_longo(self):
        self.medir(stacks=["go"])
        busca = self.ambiente.aquecimentos[: -medir.CONFIG["rodadas"]]
        inicial, curto = medir.CONFIG["busca_aquecimento_inicial"], medir.CONFIG["busca_aquecimento"]
        self.assertEqual(busca.count(inicial), medir.CONFIG["buscas"])
        self.assertEqual(len(busca) - busca.count(curto), medir.CONFIG["buscas"])

    def test_stacks_se_alternam(self):
        self.medir()
        ordem = [stack for stack, _ in self.rodadas_feitas()]
        self.assertEqual(ordem[:4], ["go", "node", "node", "go"])

    def test_s1_usa_taxa_fixa_e_nao_busca(self):
        resumos = self.medir("S1")
        self.assertIsNone(resumos["go"]["capacidade"])
        self.assertEqual({taxa for _, taxa, _ in self.ambiente.cargas}, {medir.CENARIOS["S1"]["taxa"]})
        self.assertEqual(len(self.ambiente.cargas), 2 * medir.CONFIG["rodadas"])

    def test_gerador_como_teto_marca_e_termina(self):
        self.ambiente.teto_do_gerador = 12_000
        resumos = self.medir()
        self.assertTrue(resumos["go"]["limitada_pelo_gerador"])
        self.assertLess(resumos["go"]["capacidade"]["mediana"], 12_000 * 0.61)
        self.assertEqual((resumos["go"]["grupos"]["todas"]["rodadas"], self.falhas), (medir.CONFIG["rodadas"], []))

    def test_banco_como_teto_marca(self):
        self.ambiente.cpu_do_banco = 3.5
        self.assertTrue(self.medir()["go"]["limitada_pelo_banco"])

    def test_continua_de_onde_parou(self):
        self.medir()
        (self.pasta / "go/S5/resumo.json").unlink()
        next((self.pasta / "go/S5").glob(f"rodadas-*/rodada-{medir.CONFIG["rodadas"]}.json")).unlink()
        self.ambiente.cargas.clear()
        self.medir()
        self.assertEqual([s for s, _, _ in self.ambiente.cargas], ["go"])

    def test_falha_na_busca_adia_as_rodadas(self):
        self.ambiente.quebrada = "node"
        self.assertEqual(self.medir(), {})
        self.assertEqual((self.falhas, self.rodadas_feitas()), (["node S5"], []))
        self.ambiente.quebrada = None
        self.assertEqual(self.medir().keys(), {"go", "node"})

    def test_stack_nova_nao_entra_na_taxa_ja_definida(self):
        self.medir(stacks=["go"])
        with self.assertRaises(medir.Falha):
            self.medir()

    def test_stack_fora_do_slo_nao_impede_as_outras(self):
        self.ambiente.capacidades["node"] = 10
        resumos = self.medir()
        self.assertEqual((resumos["node"]["capacidade"]["mediana"], resumos["node"]["grupos"]), (0, {}))
        self.assertEqual(resumos["go"]["grupos"]["todas"]["rodadas"], medir.CONFIG["rodadas"])
        medir.mostrar(list(resumos.values()))

    def test_gerador_saturado_na_rodada_descarta_e_registra(self):
        self.medir()
        rodadas = next((self.pasta / "go/S5").glob("rodadas-*"))
        (rodadas / "rodada-1.json").unlink()
        self.ambiente.teto_do_gerador = 8_000
        self.assertNotIn("go", self.medir())
        self.assertEqual(self.falhas, ["go S5"])
        self.assertIn("rodada-1.descartada-3.json", self.arquivos(f"go/S5/{rodadas.name}"))
        self.assertNotIn("rodada-1.json", self.arquivos(f"go/S5/{rodadas.name}"))

    def test_inconsistencia_desclassifica(self):
        self.ambiente.consistente = False
        self.assertFalse(self.medir()["go"]["consistente"])

    def test_cenario_sem_escrita_nao_confere_o_banco(self):
        self.ambiente.consistente = False
        self.assertTrue(self.medir("S2")["go"]["consistente"])
        rodada = json.loads(next((self.pasta / "go/S2").glob("rodadas-*/rodada-1.json")).read_text(encoding="utf-8"))
        self.assertIsNone(rodada["consistente"])

    def test_s4_tem_slo_proprio_e_busca_em_taxas_baixas(self):
        self.ambiente.capacidades.update(go=30, node=12)
        resumos = self.medir("S4")
        self.assertAlmostEqual(resumos["node"]["capacidade"]["mediana"], 12, delta=1)
        self.assertEqual(medir.Medicao("go", "S4").p99_maximo, 500)

    def test_s3_confere_o_banco(self):
        self.ambiente.consistente = False
        self.assertFalse(self.medir("S3")["go"]["consistente"])

    def test_s8_passa_da_capacidade_do_s5_e_mede_a_recuperacao(self):
        self.medir()
        self.ambiente.cai_na_sobrecarga = "node"
        self.ambiente.cargas.clear()
        resumos = self.medir("S8")
        sobrecarga = {taxa for stack, taxa, _ in self.ambiente.cargas if stack == "go"}
        self.assertEqual(sobrecarga, {int(20_000 * medir.CONFIG["sobrecarga"])})
        self.assertEqual(resumos["go"]["tempo_de_recuperacao_s"]["mediana"], 0)
        self.assertEqual((resumos["go"]["sobreviveu"], resumos["node"]["sobreviveu"]), (3, 0))
        self.assertIsNone(resumos["node"]["tempo_de_recuperacao_s"])
        medir.mostrar(list(resumos.values()))

    def test_s8_sem_o_s5_nao_mede(self):
        with self.assertRaises(medir.Falha):
            self.medir("S8")

    def test_s7_mede_partida_sem_carga(self):
        resumos = self.medir("S7")
        self.assertEqual(self.ambiente.cargas, [])
        self.assertEqual(resumos["go"]["tempo_ate_1a_resposta_ms"]["mediana"], 15)
        self.assertEqual(resumos["node"]["partidas"], medir.CONFIG["partidas"])
        self.assertEqual(self.arquivos("go/S7"), [*(f"partida-{n}.json" for n in (1, 2, 3)), "resumo.json"])
        medir.mostrar(list(resumos.values()))

    def test_tabela_final(self):
        medir.mostrar([*self.medir().values(), *self.medir("S1").values()])

    def test_experimento_mede_a_base_de_novo_numa_pasta_propria(self):
        self.ambiente.capacidades |= {"node-express": 6_000, "node-hono": 8_000}
        experimentos = {"frameworks": {"base": "node", "variacoes": ["node-express", "node-hono"], "cenarios": ["S1", "S5"]}}
        with mock.patch.object(medir, "EXPERIMENTOS", experimentos):
            resumos, falhas = medir.medir_experimentos(self.pasta, ["frameworks"], ["S1", "S2", "S5", "S8"], ["go", "node"])
        self.assertEqual(falhas, [])
        self.assertEqual({(r["stack"], r["cenario"]) for r in resumos}, {(s, c) for s in ("node", "node-express", "node-hono") for c in ("S1", "S5")})
        self.assertTrue(all(r["experimento"] == "frameworks" for r in resumos))
        # A taxa comum sai só das stacks do experimento, e nada vai para a pasta principal.
        taxa = json.loads((self.pasta / "experimentos/frameworks/taxa-S5.json").read_text(encoding="utf-8"))
        self.assertEqual(taxa["grupos"]["todas"]["stacks"], ["node", "node-express", "node-hono"])
        self.assertEqual(sorted(p.name for p in self.pasta.iterdir()), ["experimentos"])
        medir.mostrar(resumos)

    def test_experimento_de_banco_remoto_atrasa_toda_api_nova(self):
        experimentos = {"remoto": {"atraso_do_banco_ms": 1, "cenarios": ["S5"]}}
        with mock.patch.object(medir, "EXPERIMENTOS", experimentos), mock.patch.object(medir, "GRUPOS", {"rapidas": ["go", "node"]}):
            resumos, falhas = medir.medir_experimentos(self.pasta, ["remoto"], ["S2", "S5"], ["go", "node"])
        self.assertEqual(falhas, [])
        # As stacks da medição, só no S5, e cada API nova com o atraso aplicado.
        self.assertEqual({(r["stack"], r["cenario"]) for r in resumos}, {("go", "S5"), ("node", "S5")})
        self.assertEqual(len(self.ambiente.atrasos), self.ambiente.subidas)
        self.assertEqual({a for _, a in self.ambiente.atrasos}, {1})
        rodada = json.loads(next((self.pasta / "experimentos/remoto/go/S5").glob("rodadas-*/rodada-1.json")).read_text(encoding="utf-8"))
        self.assertEqual(rodada["rede"], {"atraso_ms": 1, "rtt_ms": 1.05})
        resumo = next(r for r in resumos if r["stack"] == "go")
        self.assertEqual((resumo["rede"]["atraso_ms"], resumo["rede"]["rtt_ms"]["mediana"]), (1, 1.05))
        # Sem as rodadas extras dos grupos: só a taxa comum das stacks do experimento.
        taxa = json.loads((self.pasta / "experimentos/remoto/taxa-S5.json").read_text(encoding="utf-8"))
        self.assertEqual(list(taxa["grupos"]), ["todas"])

    def test_fim_da_medicao_fica_no_metadata_sem_mudar_o_resto(self):
        arquivo = self.pasta / "metadata.json"
        arquivo.write_text(json.dumps({"inicio": "2025-01-10T22:00:00+00:00", "codigo": {"commit": "abc"}}), encoding="utf-8")
        medir.marcar_fim(self.pasta)
        metadata = json.loads(arquivo.read_text(encoding="utf-8"))
        self.assertEqual((metadata["inicio"], metadata["codigo"]), ("2025-01-10T22:00:00+00:00", {"commit": "abc"}))
        self.assertGreater(metadata["fim"], metadata["inicio"])

    def test_variacoes_ficam_fora_da_medicao_principal(self):
        with mock.patch.object(medir.ambiente, "stacks_disponiveis", lambda: ["go", "node", "node-express", "node-hono"], create=True):
            for argumentos, stacks, experimentos in (
                ([], ["go", "node"], list(medir.EXPERIMENTOS)),
                (["--stacks", "go"], ["go"], []),
                (["--experimentos"], ["go", "node"], []),
                (["--cenarios", "S4"], ["go", "node"], []),
            ):
                with mock.patch("sys.argv", ["medir.py", *argumentos]):
                    args = medir.ler_opcoes()
                self.assertEqual((args.stacks, args.experimentos), (stacks, experimentos), argumentos)


if __name__ == "__main__":
    unittest.main()
