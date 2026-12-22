"""Fotografa as sete peças com a mesma luz, câmera e escala e monta as folhas de conferência,
em report/site/pecas (fora do git): cada uma de três ângulos, todas lado a lado, só as
silhuetas e o tabuleiro no tamanho em que elas aparecem no site.

    make pecas-conferir
"""

import os

from gerar import PASTA, fotografar, recortar
from PIL import Image

SAIDA = PASTA.parent / "site" / "pecas"
ORDEM = ["go", "rust", "zig", "java", "node", "bun", "python"]
ANGULOS = ["", "@110", "@200"]
FUNDO, OSSO, CASAS = "#090A0C", "#D8D5CE", ["#15171B", "#0F1013"]


def folha(linhas, espaco=40):
    """Junta fileiras de imagens, cada uma apoiada na base e centrada na sua coluna."""
    coluna = max(i.width for linha in linhas for i in linha) + espaco
    alturas = [max(i.height for i in linha) + espaco for linha in linhas]
    saida = Image.new("RGBA", (coluna * max(map(len, linhas)), sum(alturas)), FUNDO)
    for n, linha in enumerate(linhas):
        for k, imagem in enumerate(linha):
            saida.alpha_composite(imagem, (coluna * k + (coluna - imagem.width) // 2, sum(alturas[: n + 1]) - espaco // 2 - imagem.height))
    return saida


def tabuleiro(pecas, altura):
    """As casas da arena, com a peça mais alta na altura pedida."""
    escala = altura / max(p.height for p in pecas)
    casas = []
    for n, peca in enumerate(pecas):
        casa = Image.new("RGBA", (round(altura * 0.62), round(altura * 1.3)), CASAS[n % 2])
        peca = peca.resize((round(peca.width * escala), round(peca.height * escala)), Image.LANCZOS)
        casa.alpha_composite(peca, ((casa.width - peca.width) // 2, round(altura * 1.15) - peca.height))
        casas.append(casa)
    return casas


def main():
    os.environ.setdefault("AMOSTRAS", "120")
    fotos = {}
    fotografar([nome + angulo for nome in ORDEM for angulo in ANGULOS], lambda nome, png: fotos.update({nome: recortar(png)}))
    frente = [fotos[nome] for nome in ORDEM]
    silhuetas = []
    for peca in frente:
        chapada = Image.new("RGBA", peca.size, OSSO)
        chapada.putalpha(peca.getchannel("A"))
        silhuetas.append(chapada)
    SAIDA.mkdir(parents=True, exist_ok=True)
    folhas = {
        "1-individuais": folha([[fotos[nome + angulo] for nome in ORDEM] for angulo in ANGULOS]),
        "2-lado-a-lado": folha([frente], 10),
        "3-silhuetas": folha([silhuetas], 10),
        "4-tabuleiro": folha([tabuleiro(frente, 300), tabuleiro(frente, 96)], 0),
    }
    for nome, imagem in folhas.items():
        imagem.convert("RGB").save(SAIDA / f"{nome}.png")
        print(SAIDA / f"{nome}.png")


if __name__ == "__main__":
    main()
