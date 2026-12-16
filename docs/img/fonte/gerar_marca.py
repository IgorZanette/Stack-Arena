"""Gera a marca e as imagens de divulgação em docs/img a partir de marca.html.

Embute as fontes do site na página, abre num Chrome ou Edge sem janela e fotografa
cada peça no tamanho dela:

    docs/img/marca.png         512 × 512, fundo transparente
    docs/img/banner.png        1280 × 400, topo do README (banner-en.png, em inglês)
    docs/img/capa.png          1280 × 640, compartilhamento no GitHub e no LinkedIn (capa-en.png)

    make marca

Precisa do Pillow e de um Chrome ou Edge. NAVEGADOR=/caminho/do/navegador escolhe outro.
"""

import subprocess
import sys
import tempfile
import time
from pathlib import Path

from PIL import Image

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[2]
SAIDA = AQUI.parent
sys.path.insert(0, str(RAIZ / "report"))
sys.path.insert(0, str(AQUI))

from gerar import fontes  # noqa: E402
from gerar_gif import navegador  # noqa: E402

PECAS = [
    ("marca.png", "marca", "pt", 512, 512),
    ("banner.png", "banner", "pt", 1280, 400),
    ("banner-en.png", "banner", "en", 1280, 400),
    ("capa.png", "capa", "pt", 1280, 640),
    ("capa-en.png", "capa", "en", 1280, 640),
]


def fotografar(programa, pagina, peca, lingua, largura, altura, destino):
    subprocess.run(
        [
            programa,
            "--headless=new",
            "--disable-gpu",
            "--hide-scrollbars",
            "--force-device-scale-factor=1",
            "--default-background-color=00000000",
            f"--window-size={largura},{altura}",
            f"--screenshot={destino}",
            f"{pagina.as_uri()}?peca={peca}&lingua={lingua}",
        ],
        check=True,
        capture_output=True,
        timeout=120,
    )
    # No Windows, o Edge pode devolver o controle antes de gravar o arquivo.
    for _ in range(300):
        if destino.exists() and destino.stat().st_size:
            time.sleep(0.2)
            return
        time.sleep(0.1)
    raise SystemExit(f"o navegador não gravou {destino.name}")


def main():
    programa = navegador()
    html = (AQUI / "marca.html").read_text(encoding="utf-8").replace("/*FONTES*/", fontes())
    with tempfile.TemporaryDirectory() as temporaria:
        pagina = Path(temporaria) / "marca.html"
        pagina.write_text(html, encoding="utf-8")
        for arquivo, peca, lingua, largura, altura in PECAS:
            bruto = Path(temporaria) / arquivo
            fotografar(programa, pagina, peca, lingua, largura, altura, bruto)
            imagem = Image.open(bruto)
            imagem = imagem.convert("RGBA" if peca == "marca" else "RGB").crop((0, 0, largura, altura))
            destino = SAIDA / arquivo
            imagem.save(destino, optimize=True)
            print(f"{destino.relative_to(RAIZ).as_posix()}: {largura}×{altura}, {destino.stat().st_size / 1e3:.0f} KB")


if __name__ == "__main__":
    main()
