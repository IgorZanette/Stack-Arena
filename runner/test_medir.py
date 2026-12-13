"""Fluxo da medição oficial com um ambiente simulado: sem Docker e sem espera."""

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import medir

CAPACIDADE = 10_000


class AmbienteFalso:
    """Uma API que respeita o SLO até CAPACIDADE requisições por segundo."""

    def __init__(self):
        self.cargas = []
        self.cpu_do_gerador = 1.0
        self.consistente = True

    def mapa_de_nucleos(self):
        return {"CPUS_CARGA": {10, 11, 12, 13, 14, 15}}

    def gerar_carga(self, cenario, taxa, aquecimento, duracao):
        self.cargas.append((taxa, duracao))
        perdidas = 0 if taxa <= CAPACIDADE else 500
        fase = "scenario:medicao"
        metricas = {
            f"http_reqs{{{fase}}}": {"values": {"count": taxa * duracao - perdidas}},
            f"http_req_failed{{{fase}}}": {"values": {"rate": 0}},
            f"http_req_duration{{{fase}}}": {"values": {"med": 1, "p(95)": 2, "p(99)": 3}},
            f"dropped_iterations{{{fase}}}": {"values": {"count": perdidas}},
        }
        return metricas, 0

    def recursos(self, stack, fim, duracao):
        return {"cpu": {"api": 1.0, "postgres": 1.0, "carga": self.cpu_do_gerador}}

    def banco_consistente(self):
        return self.consistente

    def api_responde(self):
        return True

    def banco(self, comando):
        pass

    def subir_api(self, stack):
        pass

    def derrubar_api(self, stack):
        pass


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

    def medir(self, cenario="S5"):
        return medir.Medicao("go", cenario, self.pasta).executar()

    def arquivos(self):
        return sorted(p.name for p in (self.pasta / "go/S5").iterdir())

    def test_busca_e_mede_a_90_por_cento(self):
        resumo = self.medir()
        self.assertAlmostEqual(resumo["capacidade"], CAPACIDADE, delta=CAPACIDADE * 0.06)
        self.assertEqual(resumo["taxa_das_rodadas"], int(resumo["capacidade"] * 0.9))
        self.assertEqual((resumo["rodadas"], resumo["dentro_do_slo"]), (5, 5))
        self.assertTrue(resumo["consistente"])
        self.assertEqual(
            self.arquivos(), ["busca.json", "resumo.json", *(f"rodada-{n}.json" for n in range(1, 6))]
        )

    def test_continua_de_onde_parou(self):
        self.medir()
        (self.pasta / "go/S5/resumo.json").unlink()
        (self.pasta / "go/S5/rodada-4.json").unlink()
        self.ambiente.cargas.clear()
        self.medir()
        self.assertEqual(len(self.ambiente.cargas), 1)

    def test_gerador_saturado_descarta_e_registra(self):
        self.medir()
        for nome in ("resumo.json", "rodada-1.json"):
            (self.pasta / "go/S5" / nome).unlink()
        self.ambiente.cpu_do_gerador = 5.5
        with self.assertRaises(medir.Falha):
            self.medir()
        self.assertIn("rodada-1.descartada-3.json", self.arquivos())
        self.assertNotIn("rodada-1.json", self.arquivos())

    def test_inconsistencia_desclassifica(self):
        self.ambiente.consistente = False
        self.assertFalse(self.medir()["consistente"])

    def test_cenario_sem_escrita_nao_confere_o_banco(self):
        self.ambiente.consistente = False
        self.assertTrue(self.medir("S2")["consistente"])
        rodada = json.loads((self.pasta / "go/S2/rodada-1.json").read_text(encoding="utf-8"))
        self.assertIsNone(rodada["consistente"])

    def test_tabela_final(self):
        medir.mostrar([self.medir()])


if __name__ == "__main__":
    unittest.main()
