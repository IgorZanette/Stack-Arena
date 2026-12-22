"""Fotografa as peças em 3D e grava um WebP de cada uma, já com o fundo transparente.
Da mesma geometria saem os ícones em SVG (desenhos.json).

O three.js só é usado aqui, na geração; o site recebe as imagens prontas. Precisa do npm,
de um navegador com WebGL (Edge ou Chrome) e do Pillow.

    make pecas
    python report/pecas/gerar.py go rust    # só essas, por cima das que já existem
    make assinatura                         # o movimento que mostra a assinatura dos criadores
"""

import base64
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

from PIL import Image

PASTA = Path(__file__).resolve().parent
THREE = "three@0.188.0"
NAVEGADORES = ["msedge", "google-chrome", "chromium", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"]
ALTURA = {"heroi": 1250}
QUADROS = PASTA / "assinatura-quadros.js"


def navegador():
    for nome in [os.environ.get("NAVEGADOR", ""), *NAVEGADORES]:
        if nome and (caminho := shutil.which(nome)):
            return caminho
    raise SystemExit("Edge ou Chrome não encontrado: informe o caminho em NAVEGADOR")


def recortar(png):
    imagem = Image.open(io.BytesIO(png)).convert("RGBA")
    return imagem.crop(imagem.getbbox())


def salvar(nome, png):
    imagem = recortar(png)
    # As sete ficam na mesma escala: a altura do recorte é proporcional à da peça.
    fator = ALTURA[nome] / imagem.height if nome in ALTURA else 0.55
    imagem = imagem.resize((round(imagem.width * fator), round(imagem.height * fator)), Image.LANCZOS)
    imagem.save(PASTA / f"{nome}.webp", quality=90, method=6)
    print(f"{nome}.webp {imagem.width}x{imagem.height}, {(PASTA / f'{nome}.webp').stat().st_size // 1024} KB")
    return imagem.height


def fotografar(pedidos, receber):
    """Abre a página que monta as peças e entrega cada PNG a `receber`. Devolve os desenhos e o ritmo da assinatura."""
    desenhos, ritmo = {}, {}
    fim = threading.Event()
    erros = []
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as temporario:
        temporario = Path(temporario)
        npm = shutil.which("npm") or "npm"
        subprocess.run([npm, "pack", THREE, "--silent"], cwd=temporario, check=True, stdout=subprocess.DEVNULL)
        shutil.unpack_archive(next(temporario.glob("*.tgz")), temporario, filter="data")

        class Servidor(SimpleHTTPRequestHandler):
            extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".js": "text/javascript"}

            def translate_path(self, caminho):
                caminho = caminho.partition("?")[0]
                if caminho.startswith("/fontes/"):
                    return str(PASTA.parent / caminho.lstrip("/"))
                if caminho.startswith("/three/"):
                    return str(temporario / "package" / caminho.removeprefix("/three/"))
                return str(PASTA / caminho.lstrip("/"))

            def do_POST(self):
                corpo = self.rfile.read(int(self.headers.get("Content-Length", 0)))
                if self.path == "/fim":
                    fim.set()
                elif self.path == "/erro":
                    erros.append(corpo.decode())
                elif self.path == "/ritmo":
                    ritmo.update(json.loads(corpo))
                elif self.path == "/desenhos":
                    desenhos.update(json.loads(corpo))
                else:
                    receber(unquote(self.path.rsplit("/", 1)[-1]), corpo)
                self.send_response(204)
                self.end_headers()

            def log_message(self, *_):
                pass

        servidor = ThreadingHTTPServer(("127.0.0.1", 0), Servidor)
        threading.Thread(target=servidor.serve_forever, daemon=True).start()
        endereco = f"http://127.0.0.1:{servidor.server_port}/render.html?pecas={','.join(pedidos)}&amostras={os.environ.get('AMOSTRAS', '')}"
        opcoes = ["--headless=new", "--enable-unsafe-swiftshader", "--no-first-run", f"--user-data-dir={temporario / 'perfil'}"]
        processo = subprocess.Popen(
            [navegador(), *opcoes, "--remote-debugging-port=0", endereco],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        terminou = fim.wait(300)
        processo.terminate()
        processo.wait(10)
        servidor.shutdown()
    if erros or not terminou:
        raise SystemExit("\n".join(erros) or "o navegador não respondeu em 5 min")
    return desenhos, ritmo


def montar_assinatura(pngs, ritmo):
    """Junta o movimento num arquivo só, que o site baixa quando alguém pede a assinatura."""

    def abrir(nome):
        return Image.open(io.BytesIO(pngs[nome])).convert("RGBA")

    parado = abrir("parado")
    largura, altura = parado.size

    def quadro(nome, qualidade, escala=1.0):
        """Lugar do recorte, em partes do quadro inteiro, e a imagem."""
        imagem = abrir(nome)
        x0, y0, x1, y1 = imagem.getbbox()
        lugar = [round(v, 5) for v in (x0 / imagem.width, y0 / imagem.height, (x1 - x0) / imagem.width, (y1 - y0) / imagem.height)]
        recorte = imagem.crop((x0, y0, x1, y1))
        if escala != 1:
            recorte = recorte.resize((round(recorte.width * escala), round(recorte.height * escala)), Image.LANCZOS)
        saida = io.BytesIO()
        recorte.save(saida, "webp", quality=qualidade, alpha_quality=qualidade, method=6)
        return [*lugar, base64.b64encode(saida.getvalue()).decode()]

    total = sum(1 for nome in pngs if nome.startswith("quadro-"))
    # O borrão esconde a compressão; perto das duas paradas a peça está nítida e pede mais.
    qualidades = [80 if q < 12 or q > total - 40 else 60 for q in range(total)]
    with ThreadPoolExecutor() as fila:
        quadros = list(fila.map(quadro, [f"quadro-{q}" for q in range(total)], qualidades))
    x0, y0, x1, y1 = parado.getbbox()
    dados = {
        "ritmo": ritmo,
        "tela": abrir("quadro-0").size,
        # Onde a foto da abertura fica dentro do quadro inteiro.
        "heroi": [x0 / largura, y0 / altura, (x1 - x0) / largura, (y1 - y0) / altura],
        "assinatura": quadro("assinatura", 88, 0.85),
        "quadros": quadros,
    }
    QUADROS.write_text(f"receberAssinatura({json.dumps(dados, separators=(',', ':'))});\n", encoding="utf-8")
    print(f"{QUADROS.name} {total} quadros, {QUADROS.stat().st_size / 1e6:.1f} MB")


def main():
    if sys.argv[1:] == ["assinatura"]:
        pngs = {}
        _, ritmo = fotografar(["assinatura"], pngs.__setitem__)
        return montar_assinatura(pngs, ritmo)
    arquivo = PASTA / "desenhos.json"
    antigos = json.loads(arquivo.read_text(encoding="utf-8"))["pecas"] if arquivo.exists() else {}
    alturas = {nome: peca["altura"] for nome, peca in antigos.items()}

    def receber(nome, png):
        alturas[nome] = salvar(nome, png)

    desenhos, _ = fotografar(sys.argv[1:], receber)
    # O site usa a altura para pôr todas as peças na mesma escala.
    for nome, peca in desenhos["pecas"].items():
        peca["altura"] = alturas[nome]
    arquivo.write_text(json.dumps(desenhos, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
