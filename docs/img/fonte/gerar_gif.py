"""Gera docs/img/arquitetura.gif a partir de arquitetura.html.

Embute as fontes, a logo e as cores das stacks do site na página, abre num Chrome ou Edge sem janela, tira um print
de cada bloco de quadros, recorta e junta tudo num GIF com uma paleta só, para as cores
não piscarem.

    make arquitetura-gif

Precisa do Pillow, do NumPy e de um Chrome ou Edge. NAVEGADOR=/caminho/do/navegador escolhe outro.
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

AQUI = Path(__file__).resolve().parent
FONTE = AQUI / "arquitetura.html"
SAIDA = AQUI.parent / "arquitetura.gif"
LARGURA, ALTURA, FPS, DURACAO = 1200, 720, 10, 15
POR_PRINT = 6
# As de COR, em arquitetura.html. As das stacks vêm do site e entram junto.
CORES_FIXAS = [
    "#090a0c", "#0e0f12", "#15171b", "#1d2025", "#d8d5ce", "#a0a4aa", "#b99a65", "#d3707f",
    "#d9a441", "#8fa3b8", "#a9b58a", "#b5806a",
]

CANDIDATOS = [
    os.environ.get("NAVEGADOR"),
    shutil.which("google-chrome"),
    shutil.which("chromium"),
    shutil.which("msedge"),
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
]


def navegador():
    for caminho in CANDIDATOS:
        if caminho and Path(caminho).exists():
            return caminho
    raise SystemExit("Chrome ou Edge não encontrado. Informe com NAVEGADOR=/caminho")


def fotografar(programa, pagina, pasta, inicio):
    arquivo = pasta / f"bloco-{inicio:04d}.png"
    subprocess.run(
        [
            programa,
            "--headless=new",
            "--disable-gpu",
            "--hide-scrollbars",
            "--force-device-scale-factor=1",
            f"--window-size={LARGURA},{ALTURA * POR_PRINT}",
            f"--screenshot={arquivo}",
            f"{pagina.as_uri()}?inicio={inicio}&quantos={POR_PRINT}",
        ],
        check=True,
        capture_output=True,
        timeout=120,
    )
    # No Windows, o Edge pode devolver o controle antes de gravar o arquivo.
    for _ in range(300):
        if arquivo.exists() and arquivo.stat().st_size:
            time.sleep(0.2)
            return arquivo
        time.sleep(0.1)
    raise SystemExit(f"o navegador não gravou {arquivo.name}")


def main():
    # Importado aqui: o gerar_marca.py usa este arquivo só pelo navegador().
    sys.path.insert(0, str(AQUI.parents[2] / "report"))
    from gerar import LOGO, fontes, imagem
    from paleta import cores_das_stacks

    programa = navegador()
    stacks = cores_das_stacks()
    total = FPS * DURACAO
    with tempfile.TemporaryDirectory() as temporaria:
        pasta = Path(temporaria)
        pagina = pasta / "arquitetura.html"
        html = FONTE.read_text(encoding="utf-8").replace("/*FONTES*/", fontes()).replace("/*LOGO*/", imagem(LOGO / "logo-3x.webp"))
        html = html.replace("/*CORES*/{}", json.dumps(stacks))
        pagina.write_text(html, encoding="utf-8")
        with ThreadPoolExecutor(max_workers=4) as tarefas:
            blocos = list(tarefas.map(lambda i: fotografar(programa, pagina, pasta, i), range(0, total, POR_PRINT)))
        quadros = []
        for bloco in blocos:
            folha = Image.open(bloco).convert("RGB")
            for i in range(POR_PRINT):
                if len(quadros) < total:
                    quadros.append(folha.crop((0, i * ALTURA, LARGURA, (i + 1) * ALTURA)))

    # Uma paleta para todos os quadros, tirada de uma amostra deles. O índice 255
    # fica livre para a transparência.
    # As cores das partículas aparecem pouco e se misturariam umas com as outras: entram
    # na amostra também como blocos grandes, para cada uma ganhar o próprio índice.
    amostra = Image.new("RGB", (LARGURA, ALTURA * 7))
    for i, quadro in enumerate(quadros[:: max(1, total // 6)][:6]):
        amostra.paste(quadro, (0, i * ALTURA))
    fixas = [*CORES_FIXAS, *stacks.values()]
    bloco = LARGURA // len(fixas)
    for i, cor in enumerate(fixas):
        amostra.paste(cor, (i * bloco, ALTURA * 6, (i + 1) * bloco, ALTURA * 7))
    paleta = amostra.quantize(colors=255, method=Image.Quantize.MEDIANCUT)
    indices = [np.array(q.quantize(palette=paleta, dither=Image.Dither.NONE)) for q in quadros]

    # Cada quadro guarda só o que mudou: o resto fica transparente e mostra o anterior.
    # O GIF fica várias vezes menor, porque a maior parte da imagem é parada.
    cores = paleta.getpalette()[: 256 * 3]
    cores += [0] * (256 * 3 - len(cores))
    saida = []
    for i, atual in enumerate(indices):
        diferenca = atual.copy()
        if i:
            diferenca[atual == indices[i - 1]] = 255
        parte = Image.fromarray(diferenca, mode="P")
        parte.putpalette(cores)
        saida.append(parte)
    saida[0].save(
        SAIDA,
        save_all=True,
        append_images=saida[1:],
        duration=1000 // FPS,
        loop=0,
        transparency=255,
        disposal=1,
        optimize=False,
    )
    print(f"{SAIDA.relative_to(AQUI.parents[2])}: {len(quadros)} quadros, {SAIDA.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
