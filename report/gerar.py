"""Gera o site estático com os resultados de uma medição.

Lê uma pasta no formato do runner (results/<pasta>/) e escreve report/site/index.html,
um arquivo só, com os dados embutidos. Os dados brutos continuam em results/.

    make site PASTA=2027-01-10
"""

import argparse
import json
from pathlib import Path
from statistics import median

RAIZ = Path(__file__).resolve().parent.parent
MODELO = Path(__file__).resolve().parent / "modelo.html"

NOMES = {
    "go": "Go",
    "rust": "Rust",
    "node": "Node.js",
    "bun": "Bun",
    "python": "Python",
    "java": "Java",
    "zig": "Zig",
}
# Nos experimentos, cada versão leva o nome do que muda nela.
EXPERIMENTOS = {
    "frameworks-node": {"node": "Fastify", "node-express": "Express", "node-hono": "Hono"},
}
CAPACIDADE = ["S2", "S3", "S4", "S5", "S6"]
TAXA_COMUM = ["S1", "S2", "S3", "S4", "S5", "S6"]


def carregar(caminho):
    try:
        return json.loads(caminho.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None


def curva(pasta_do_cenario):
    """Todas as taxas testadas nas buscas, com a mediana do p99 de cada taxa."""
    por_taxa = {}
    for arquivo in sorted(pasta_do_cenario.glob("busca-*.json")):
        for degrau in (carregar(arquivo) or {}).get("degraus", []):
            p99 = degrau.get("latencia_ms", {}).get("p(99)")
            if p99 is not None:
                por_taxa.setdefault(degrau["taxa"], []).append(p99)
    return [[taxa, median(valores)] for taxa, valores in sorted(por_taxa.items())]


def montar(pasta):
    metadata = carregar(pasta / "metadata.json")
    if metadata is None:
        raise SystemExit(f"{pasta} não tem metadata.json: é uma pasta de resultados do runner?")
    stacks = sorted(p.name for p in pasta.iterdir() if p.is_dir() and p.name in NOMES)
    grupos = {"todas": stacks}
    for grupo, membros in metadata.get("configuracao", {}).get("grupos", {}).items():
        if set(membros) <= set(stacks):
            grupos[grupo] = membros

    dados = {
        "meta": {
            "simulado": bool(metadata.get("simulado")),
            "inicio": metadata.get("inicio"),
            "commit": metadata.get("codigo", {}).get("commit"),
            "maquina": metadata.get("maquina", {}),
        },
        "stacks": stacks,
        "nomes": {s: NOMES[s] for s in stacks},
        "grupos": grupos,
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
    for nome, nomes in EXPERIMENTOS.items():
        base = pasta / "experimentos" / nome
        membros = [s for s in nomes if (base / s).is_dir()]
        if not membros:
            continue
        experimento = {"stacks": membros, "nomes": {s: nomes[s] for s in membros}}
        experimento.update(capacidade={}, taxa_comum={}, curvas={})
        ler_cenarios(base, membros, experimento)
        dados["experimentos"][nome] = experimento
    return dados


def ler_cenarios(pasta, stacks, dados):
    """Capacidade, taxa comum e curvas, no formato do runner, para dentro de `dados`."""
    for stack in stacks:
        for cenario in TAXA_COMUM:
            resumo = carregar(pasta / stack / cenario / "resumo.json")
            if not resumo:
                continue
            if cenario in CAPACIDADE and resumo.get("capacidade"):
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


def main():
    opcoes = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    opcoes.add_argument("pasta", help="pasta de resultados, como results/2027-01-10")
    opcoes.add_argument("--saida", default=str(RAIZ / "report" / "site"))
    args = opcoes.parse_args()

    dados = montar(Path(args.pasta))
    # Os nomes vêm dos arquivos; "</" fecharia o <script> antes da hora.
    embutidos = json.dumps(dados, ensure_ascii=False).replace("</", "<\\/")
    html = MODELO.read_text(encoding="utf-8").replace("/*DADOS*/null", embutidos)
    saida = Path(args.saida)
    saida.mkdir(parents=True, exist_ok=True)
    (saida / "index.html").write_text(html, encoding="utf-8")
    aviso = " (dados simulados)" if dados["meta"]["simulado"] else ""
    print(f"site em {saida / 'index.html'}{aviso}")


if __name__ == "__main__":
    main()
