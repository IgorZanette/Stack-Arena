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
        self.capacidades = {"go": 20_000, "node": 10_000}
        self.teto_do_gerador = 1_000_000
        self.cpu_do_banco = 1.0
        self.consistente = True
        self.no_ar = None
        self.quebrada = None
        self.cargas = []  # (stack, taxa, duração)

    def mapa_de_nucleos(self):
        return {"CPUS_CARGA": {10, 11, 12, 13, 14, 15}, "CPUS_POSTGRES": {6, 7, 8, 9}}

    def gerar_carga(self, cenario, taxa, aquecimento, duracao):
        self.cargas.append((self.no_ar, taxa, duracao))
        perdidas = 0 if taxa <= min(self.capacidades[self.no_ar], self.teto_do_gerador) else taxa
        fase = "scenario:medicao"
        metricas = {
            f"http_reqs{{{fase}}}": {"values": {"count": taxa * duracao - perdidas}},
            f"http_req_failed{{{fase}}}": {"values": {"rate": 0}},
            f"http_req_duration{{{fase}}}": {"values": {"med": 1, "p(95)": 2, "p(99)": 3}},
            f"dropped_iterations{{{fase}}}": {"values": {"count": perdidas}},
        }
        return metricas, 0

    def recursos(self, stack, fim, duracao):
        gerador = 6 * min(self.cargas[-1][1] / self.teto_do_gerador, 1)
        return {"cpu": {"api": 1.0, "postgres": self.cpu_do_banco, "carga": gerador}}

    def banco_consistente(self):
        return self.consistente

    def api_responde(self):
        return True

    def banco(self, comando):
        pass

    def subir_api(self, stack):
        if stack == self.quebrada:
            raise medir.Falha("não subiu")
        self.no_ar = stack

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
            contextlib.redirect_stdout(io.StringIO()),
        ):
            contexto.__enter__()
            self.addCleanup(contexto.__exit__, None, None, None)

    def medir(self, cenario="S5", stacks=("go", "node")):
        resumos, self.falhas = medir.medir_cenario(self.pasta, cenario, list(stacks))
        return {r["stack"]: r for r in resumos}

    def arquivos(self, par="go/S5"):
        return sorted(p.name for p in (self.pasta / par).iterdir())

    def rodadas_feitas(self):
        return [(s, taxa) for s, taxa, duracao in self.ambiente.cargas if duracao == medir.CONFIG["duracao"]]

    def test_capacidade_repetida_e_taxa_comum(self):
        resumos = self.medir()
        for stack, real in self.ambiente.capacidades.items():
            capacidade = resumos[stack]["capacidade"]
            self.assertAlmostEqual(capacidade["mediana"], real, delta=real * 0.06)
        taxas = {taxa for _, taxa in self.rodadas_feitas()}
        self.assertEqual(taxas, {int(resumos["node"]["capacidade"]["mediana"] * 0.7)})
        self.assertEqual(resumos["go"]["rodadas"], 5)
        self.assertEqual(
            self.arquivos(),
            [*(f"busca-{n}.json" for n in (1, 2, 3)), "resumo.json", *(f"rodada-{n}.json" for n in range(1, 6))],
        )

    def test_stacks_se_alternam(self):
        self.medir()
        ordem = [stack for stack, _ in self.rodadas_feitas()]
        self.assertEqual(ordem[:4], ["go", "node", "node", "go"])

    def test_s1_usa_taxa_fixa_e_nao_busca(self):
        resumos = self.medir("S1")
        self.assertIsNone(resumos["go"]["capacidade"])
        self.assertEqual({taxa for _, taxa, _ in self.ambiente.cargas}, {medir.TAXA_FIXA["S1"]})
        self.assertEqual(len(self.ambiente.cargas), 10)

    def test_gerador_como_teto_marca_e_termina(self):
        self.ambiente.teto_do_gerador = 12_000
        resumos = self.medir()
        self.assertTrue(resumos["go"]["limitada_pelo_gerador"])
        self.assertLess(resumos["go"]["capacidade"]["mediana"], 12_000 * 0.61)
        self.assertEqual((resumos["go"]["rodadas"], self.falhas), (5, []))

    def test_banco_como_teto_marca(self):
        self.ambiente.cpu_do_banco = 3.5
        self.assertTrue(self.medir()["go"]["limitada_pelo_banco"])

    def test_continua_de_onde_parou(self):
        self.medir()
        (self.pasta / "go/S5/resumo.json").unlink()
        (self.pasta / "go/S5/rodada-4.json").unlink()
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
        self.assertEqual((resumos["node"]["capacidade"]["mediana"], resumos["node"]["rodadas"]), (0, 0))
        self.assertEqual(resumos["go"]["rodadas"], 5)
        medir.mostrar(list(resumos.values()))

    def test_gerador_saturado_na_rodada_descarta_e_registra(self):
        self.medir()
        (self.pasta / "go/S5/rodada-1.json").unlink()
        self.ambiente.teto_do_gerador = 8_000
        self.assertNotIn("go", self.medir())
        self.assertEqual(self.falhas, ["go S5"])
        self.assertIn("rodada-1.descartada-3.json", self.arquivos())
        self.assertNotIn("rodada-1.json", self.arquivos())

    def test_inconsistencia_desclassifica(self):
        self.ambiente.consistente = False
        self.assertFalse(self.medir()["go"]["consistente"])

    def test_cenario_sem_escrita_nao_confere_o_banco(self):
        self.ambiente.consistente = False
        self.assertTrue(self.medir("S2")["go"]["consistente"])
        rodada = json.loads((self.pasta / "go/S2/rodada-1.json").read_text(encoding="utf-8"))
        self.assertIsNone(rodada["consistente"])

    def test_tabela_final(self):
        medir.mostrar([*self.medir().values(), *self.medir("S1").values()])


if __name__ == "__main__":
    unittest.main()
