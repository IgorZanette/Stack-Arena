import unittest

from codigo import FONTES, linhas_de_codigo, medir


class Linhas(unittest.TestCase):
    def test_ignora_comentarios_e_linhas_em_branco(self):
        go = "package main\n\n// comentário\n/* bloco\n   longo */\nfunc main() {}\n"
        self.assertEqual(linhas_de_codigo(go, ".go"), 2)

    def test_python_ignora_docstrings(self):
        python = '"""Módulo.\n\nMais texto.\n"""\n# comentário\nimport os\n\ndef f():\n    """Uma linha."""\n    return 1\n'
        self.assertEqual(linhas_de_codigo(python, ".py"), 3)

    def test_todas_as_stacks_tem_codigo_e_manifesto(self):
        for stack in FONTES:
            with self.subTest(stack):
                medida = medir(stack)
                self.assertGreater(medida["linhas"], 100)
                self.assertGreater(medida["dependencias"], 0)


if __name__ == "__main__":
    unittest.main()
