"""Gera o site estático com os resultados de uma medição.

Lê uma pasta no formato do runner (results/<pasta>/) e escreve report/site/index.html,
um arquivo só, com os dados embutidos. Os dados brutos continuam em results/.

    make site PASTA=2027-01-10
    make site               # a medição terminada mais recente em results/
"""

import argparse
import base64
import json
import shutil
import sys
from pathlib import Path
from statistics import median

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "runner"))

from bancada import CENARIOS, EXPERIMENTOS, SLO_P99_MS, STACKS

FONTES = Path(__file__).resolve().parent / "fontes"
PAGINA = Path(__file__).resolve().parent / "pagina"
PECAS = Path(__file__).resolve().parent / "pecas"
LOGO = Path(__file__).resolve().parent / "logo"
VERSAO = Path(__file__).resolve().parent / "VERSAO"
SCRIPTS = [
    "base.js", "medidas.js", "graficos.js", "barras.js", "lances.js", "abertura.js", "assinatura.js", "arena.js",
    "confronto.js", "explorar.js", "limites.js", "custo.js", "experimentos.js", "final.js", "animacao.js", "metodo.js", "inicio.js",
]
FAMILIAS = [
    ("Cinzel", "cinzel.woff2", "400 700"),
    ("Inter", "inter.woff2", "400 700"),
    ("JetBrains Mono", "jetbrains-mono.woff2", "400 700"),
]


def carregar(caminho):
    try:
        return json.loads(caminho.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None


def curva(pasta_do_cenario):
    """As taxas testadas nas buscas e o p99. Cada repetição para em taxas um pouco
    diferentes: as que ficam a menos de 8% viram um ponto só, com a mediana."""
    testes = []
    for arquivo in sorted(pasta_do_cenario.glob("busca-*.json")):
        for degrau in (carregar(arquivo) or {}).get("degraus", []):
            p99 = degrau.get("latencia_ms", {}).get("p(99)")
            if p99 is not None:
                testes.append((degrau["taxa"], p99))
    grupos = []
    for teste in sorted(testes):
        if grupos and teste[0] < grupos[-1][0][0] * 1.08:
            grupos[-1].append(teste)
        else:
            grupos.append([teste])
    return [[median(coluna) for coluna in zip(*grupo, strict=True)] for grupo in grupos]


def mais_recente():
    """A medição terminada (com "fim" no metadata.json) que começou por último."""
    terminadas = []
    for arquivo in (RAIZ / "results").glob("*/metadata.json"):
        metadata = carregar(arquivo)
        if metadata.get("fim") and not metadata.get("simulado"):
            terminadas.append((metadata["inicio"], arquivo.parent))
    if not terminadas:
        raise SystemExit("results/ não tem medição terminada: informe a pasta, como make site PASTA=2027-01-10")
    return max(terminadas)[1]


def montar(pasta):
    metadata = carregar(pasta / "metadata.json")
    if metadata is None:
        raise SystemExit(f"{pasta} não tem metadata.json: é uma pasta de resultados do runner?")
    stacks = [s for s in STACKS if (pasta / s).is_dir()]
    # O confronto põe duas stacks frente a frente: com uma só, a página não teria o lado B.
    if len(stacks) < 2:
        raise SystemExit(f"{pasta} tem {len(stacks)} stack(s); o site precisa de pelo menos duas")

    dados = {
        "meta": {
            "versao": VERSAO.read_text(encoding="utf-8").strip(),
            "simulado": bool(metadata.get("simulado")),
            "inicio": metadata.get("inicio"),
            "fim": metadata.get("fim"),
            "commit": metadata.get("codigo", {}).get("commit"),
            "maquina": metadata.get("maquina", {}),
        },
        "stacks": stacks,
        "nomes": {s: STACKS[s]["nome"] for s in stacks},
        "info": {s: STACKS[s] for s in stacks},
        "cenarios": {
            c: {"nome": d["nome"], "unidade": d["unidade"], "slo_ms": d.get("p99_ms", SLO_P99_MS)}
            for c, d in CENARIOS.items()
        },
        "codigo": {s: m for s, m in metadata.get("tamanho_do_codigo", {}).items() if s in stacks},
        "capacidade": {},
        "taxa_comum": {},
        "curvas": {},
        "saturacao": {},
        "partida": {},
    }
    ler_cenarios(pasta, stacks, dados)
    for stack in stacks:
        for cenario, chave in (("S8", "saturacao"), ("S7", "partida")):
            resumo = carregar(pasta / stack / cenario / "resumo.json")
            if resumo:
                dados[chave][stack] = resumo

    dados["experimentos"] = {}
    for nome, definicao in EXPERIMENTOS.items():
        # O do banco remoto mede as próprias stacks e fica com os nomes delas.
        nomes = definicao.get("nomes") or {s: STACKS[s]["nome"] for s in STACKS}
        base = pasta / "experimentos" / nome
        membros = [s for s in nomes if (base / s).is_dir()]
        if not membros:
            continue
        experimento = {"stacks": membros, "nomes": {s: nomes[s] for s in membros}}
        experimento["codigo"] = {s: metadata.get("tamanho_do_codigo", {}).get(s) for s in membros}
        experimento.update(capacidade={}, taxa_comum={}, curvas={}, partida={}, rede={})
        ler_cenarios(base, membros, experimento)
        for stack in membros:
            resumo = carregar(base / stack / "S7" / "resumo.json")
            if resumo:
                experimento["partida"][stack] = resumo
        dados["experimentos"][nome] = experimento
    return dados


def ler_cenarios(pasta, stacks, dados):
    """Capacidade, taxa comum, curvas e, se `dados` tiver "rede", o RTT até o banco."""
    for stack in stacks:
        for cenario in CENARIOS:
            resumo = carregar(pasta / stack / cenario / "resumo.json")
            # O S7 e o S8 têm um formato próprio e são lidos à parte.
            if not resumo or resumo["tipo"] not in ("capacidade", "taxa_fixa"):
                continue
            if resumo.get("rede") and "rede" in dados:
                dados["rede"][stack] = resumo["rede"]
            if resumo.get("capacidade"):
                dados["capacidade"].setdefault(cenario, {})[stack] = {
                    **resumo["capacidade"],
                    "gerador": resumo.get("limitada_pelo_gerador", False),
                    "banco": resumo.get("limitada_pelo_banco", False),
                    "consistente": resumo.get("consistente", True),
                }
                dados["curvas"].setdefault(cenario, {})[stack] = curva(pasta / stack / cenario)
            for grupo, medida in resumo.get("grupos", {}).items():
                dados["taxa_comum"].setdefault(cenario, {}).setdefault(grupo, {"taxa": medida["taxa"], "stacks": {}})
                dados["taxa_comum"][cenario][grupo]["stacks"][stack] = {
                    **medida,
                    "consistente": resumo.get("consistente", True),
                }


def fontes():
    """@font-face de cada família, com o arquivo embutido em base64."""
    regras = []
    for familia, arquivo, pesos in FAMILIAS:
        dados = base64.b64encode((FONTES / arquivo).read_bytes()).decode()
        regras.append(
            f"@font-face {{ font-family: '{familia}'; font-weight: {pesos}; font-display: swap; "
            f"src: url(data:font/woff2;base64,{dados}) format('woff2'); }}"
        )
    return "\n".join(regras)


def imagem(arquivo):
    return f"data:image/{arquivo.suffix[1:]};base64," + base64.b64encode(arquivo.read_bytes()).decode()


def desenhos():
    """A logo, as silhuetas e as imagens das peças, embutidas em base64."""
    dados = carregar(PECAS / "desenhos.json")
    dados["logo"] = [imagem(LOGO / f"logo-{escala}x.webp") for escala in (1, 2, 3)]
    dados["heroi"] = imagem(PECAS / "heroi.webp")
    for stack, peca in dados["pecas"].items():
        peca["imagem"] = imagem(PECAS / f"{stack}.webp")
    return dados


def pagina(embutidos):
    """Junta HTML, CSS, JavaScript, fontes, imagens e dados num arquivo só."""
    return (
        (PAGINA / "index.html")
        .read_text(encoding="utf-8")
        .replace("/*FONTES*/", fontes())
        .replace("/*ICONE*/", imagem(LOGO / "icone.png"))
        .replace("/*ESTILO*/", (PAGINA / "estilo.css").read_text(encoding="utf-8"))
        .replace("/*SCRIPTS*/", "\n".join((PAGINA / s).read_text(encoding="utf-8") for s in SCRIPTS))
        .replace("/*DESENHOS*/null", json.dumps(desenhos(), ensure_ascii=False).replace("</", "<\\/"))
        .replace("/*DADOS*/null", embutidos)
    )


def main():
    opcoes = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    opcoes.add_argument("pasta", nargs="?", help="pasta de resultados, como results/2027-01-10; sem ela, a medição terminada mais recente")
    opcoes.add_argument("--saida", default=str(RAIZ / "report" / "site"))
    args = opcoes.parse_args()

    pasta = Path(args.pasta) if args.pasta else mais_recente()
    print(f"medição: {pasta}")
    dados = montar(pasta)
    # Os nomes vêm dos arquivos; "</" fecharia o <script> antes da hora.
    embutidos = json.dumps(dados, ensure_ascii=False).replace("</", "<\\/")
    saida = Path(args.saida)
    saida.mkdir(parents=True, exist_ok=True)
    (saida / "index.html").write_text(pagina(embutidos), encoding="utf-8")
    # Os quadros da assinatura vão à parte: a página só os pede quando alguém chega ao botão.
    shutil.copyfile(PECAS / "assinatura-quadros.js", saida / "assinatura-quadros.js")
    aviso = " (dados simulados)" if dados["meta"]["simulado"] else ""
    print(f"site em {saida / 'index.html'}{aviso}")


if __name__ == "__main__":
    main()
