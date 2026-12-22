"""Prepara a logo do topo e o ícone da aba a partir de cavalo.png.

    make logo

Cada tamanho sai da imagem grande já com nitidez para ele: reduzida pelo navegador, a
logo perderia as facetas. Precisa do Pillow.
"""

from pathlib import Path

from PIL import Image, ImageEnhance, ImageFilter

PASTA = Path(__file__).resolve().parent
ALTURA = 60  # a do topo, em pixels de CSS


def main():
    imagem = Image.open(PASTA / "cavalo.png").convert("RGBA")
    # O recorte deixou um véu quase transparente em volta e o miolo um pouco translúcido.
    alfa = imagem.getchannel("A").point(lambda a: max(0, min(255, round((a - 24) * 255 / 212))))
    imagem.putalpha(alfa)
    imagem = imagem.crop(alfa.getbbox())
    # No topo escuro e pequena, ela precisa de um pouco mais de luz, contraste e cor.
    cores = imagem.convert("RGB")
    for ajuste, forca in ((ImageEnhance.Brightness, 1.08), (ImageEnhance.Contrast, 1.14), (ImageEnhance.Color, 1.18)):
        cores = ajuste(cores).enhance(forca)
    cores.putalpha(imagem.getchannel("A"))

    def reduzir(altura):
        # Cores multiplicadas pela transparência: o fundo não vaza para a borda.
        menor = cores.convert("RGBa").resize((round(cores.width * altura / cores.height), altura), Image.LANCZOS).convert("RGBA")
        nitida = menor.filter(ImageFilter.UnsharpMask(radius=0.8, percent=70, threshold=0))
        nitida.putalpha(menor.getchannel("A"))
        return nitida

    for vezes in (1, 2, 3):
        reduzir(ALTURA * vezes).save(PASTA / f"logo-{vezes}x.webp", quality=92, method=6)
    icone = Image.new("RGBA", (64, 64))
    cavalo = reduzir(64)
    icone.alpha_composite(cavalo, ((64 - cavalo.width) // 2, 0))
    icone.save(PASTA / "icone.png", optimize=True)
    print(", ".join(f"{a.name} {a.stat().st_size / 1024:.1f} KB" for a in sorted(PASTA.glob("*.*")) if a.suffix in (".webp", ".png")))


if __name__ == "__main__":
    main()
