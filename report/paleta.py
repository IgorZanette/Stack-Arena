"""Confere se as cores das stacks, em pagina/estilo.css, se distinguem entre si.

Compara os 21 pares pela distância no espaço OKLab (× 100): em visão normal, a partir de 15,
e com protanopia e deuteranopia simuladas (Machado, Oliveira e Fernandes, 2009), a partir de 8.
Contra o fundo dos gráficos, o contraste mínimo é 3:1.

    make paleta
"""

import re
import sys
from itertools import combinations
from math import cbrt, dist
from pathlib import Path

ESTILO = Path(__file__).resolve().parent / "pagina" / "estilo.css"
VISAO = {
    "normal": (15, ((1, 0, 0), (0, 1, 0), (0, 0, 1))),
    "protanopia": (
        8,
        ((0.152286, 1.052583, -0.204868), (0.114503, 0.786281, 0.099216), (-0.003882, -0.048116, 1.051998)),
    ),
    "deuteranopia": (
        8,
        ((0.367322, 0.860646, -0.227968), (0.280085, 0.672501, 0.047413), (-0.01182, 0.04294, 0.968881)),
    ),
}
PARA_LMS = (
    (0.4122214708, 0.5363325363, 0.0514459929),
    (0.2119034982, 0.6806995451, 0.1073969566),
    (0.0883024619, 0.2817188376, 0.6299787005),
)
PARA_LAB = (
    (0.2104542553, 0.793617785, -0.0040720468),
    (1.9779984951, -2.428592205, 0.4505937099),
    (0.0259040371, 0.7827717662, -0.808675766),
)


def aplicar(matriz, cor):
    return [sum(m * c for m, c in zip(linha, cor, strict=True)) for linha in matriz]


def linear(hexa):
    canais = [int(hexa[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in canais]


def oklab(hexa, visao):
    visto = [min(1, max(0, c)) for c in aplicar(visao, linear(hexa))]
    return aplicar(PARA_LAB, [cbrt(c) for c in aplicar(PARA_LMS, visto)])


def luminancia(hexa):
    r, g, b = linear(hexa)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def cores_das_stacks():
    """As cores como estão no site. O GIF do README também as lê daqui."""
    return dict(re.findall(r"--stack-(\w+): (#[0-9a-f]{6});", ESTILO.read_text(encoding="utf-8")))


def main():
    cores = cores_das_stacks()
    fundo = re.search(r"--carvao: (#[0-9a-f]{6});", ESTILO.read_text(encoding="utf-8"))[1]
    resultados = []
    for nome, (minimo, visao) in VISAO.items():
        vistas = {s: oklab(c, visao) for s, c in cores.items()}
        menor, a, b = min((100 * dist(vistas[a], vistas[b]), a, b) for a, b in combinations(cores, 2))
        resultados.append((nome, menor, minimo, f"{a} e {b}"))
    contraste, stack = min(((luminancia(c) + 0.05) / (luminancia(fundo) + 0.05), s) for s, c in cores.items())
    resultados.append(("contraste", contraste, 3, stack))
    for nome, valor, minimo, quem in resultados:
        print(f"{'ok   ' if valor >= minimo else 'FALHA'} {nome:13} {valor:5.1f} (mínimo {minimo}), em {quem}")
    sys.exit(any(valor < minimo for _, valor, minimo, _ in resultados))


if __name__ == "__main__":
    main()
