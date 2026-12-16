"""Gera o site estático com os resultados de uma medição.

Lê uma pasta no formato do runner (results/<pasta>/) e escreve report/site/index.html,
um arquivo só, com os dados embutidos. Os dados brutos continuam em results/.

    make site PASTA=2027-01-10
    make site               # a medição terminada mais recente em results/
"""

import argparse
import base64
import json
from pathlib import Path
from statistics import median

RAIZ = Path(__file__).resolve().parent.parent
MODELO = Path(__file__).resolve().parent / "modelo.html"
ANIMACAO = Path(__file__).resolve().parent / "animacao.js"
FONTES = Path(__file__).resolve().parent / "fontes"
# IBM Plex Sans (variável) e IBM Plex Mono, livres (OFL), embutidas para o site não
# depender de serviço externo: família, arquivo e pesos.
FAMILIAS = [
    ("IBM Plex Sans", "ibm-plex-sans.woff2", "100 700"),
    ("IBM Plex Mono", "ibm-plex-mono-400.woff2", "400"),
    ("IBM Plex Mono", "ibm-plex-mono-500.woff2", "500"),
    ("IBM Plex Mono", "ibm-plex-mono-600.woff2", "600"),
    # Só a palavra STACK ARENA.
    ("Unbounded", "unbounded-800.woff2", "800"),
]

NOMES = {
    "go": "Go",
    "rust": "Rust",
    "node": "Node.js",
    "bun": "Bun",
    "python": "Python",
    "java": "Java",
    "zig": "Zig",
}
# O que aparece no cartão de cada stack. As versões estão em docs/equidade.md.
INFO = {
    "go": {"versao": "Go 1.27", "bibliotecas": "net/http · pgx", "execucao": "compilada", "modelo": "1 processo, goroutines"},
    "rust": {"versao": "Rust 1.100", "bibliotecas": "Axum · SQLx", "execucao": "compilada", "modelo": "1 processo, Tokio"},
    "zig": {"versao": "Zig 0.17", "bibliotecas": "http.zig · pg.zig", "execucao": "compilada", "modelo": "1 processo, threads"},
    "java": {"versao": "Java 25", "bibliotecas": "Spring Boot · HikariCP", "execucao": "JIT", "modelo": "threads virtuais"},
    "node": {"versao": "Node.js 26", "bibliotecas": "Fastify · pg", "execucao": "JIT", "modelo": "2 processos"},
    "bun": {"versao": "Bun 1.4", "bibliotecas": "Hono", "execucao": "JIT", "modelo": "2 processos"},
    "python": {"versao": "Python 3.15", "bibliotecas": "FastAPI · asyncpg", "execucao": "interpretada", "modelo": "2 processos, asyncio"},
}
# Nos experimentos, cada versão leva o nome do que muda nela. O do banco remoto mede
# as próprias stacks, com outro ambiente, e fica com os nomes delas.
EXPERIMENTOS = {
    "frameworks-node": {"node": "Fastify", "node-express": "Express", "node-hono": "Hono"},
    "java-nativo": {"java": "JVM", "java-nativo": "Nativo"},
    "banco-remoto": NOMES,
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
    stacks = sorted(p.name for p in pasta.iterdir() if p.is_dir() and p.name in NOMES)
    grupos = {"todas": stacks}
    for grupo, membros in metadata.get("configuracao", {}).get("grupos", {}).items():
        if set(membros) <= set(stacks):
            grupos[grupo] = membros

    dados = {
        "meta": {
            "simulado": bool(metadata.get("simulado")),
            "inicio": metadata.get("inicio"),
            "fim": metadata.get("fim"),
            "commit": metadata.get("codigo", {}).get("commit"),
            "maquina": metadata.get("maquina", {}),
        },
        "stacks": stacks,
        "nomes": {s: NOMES[s] for s in stacks},
        "info": {s: INFO[s] for s in stacks},
        "codigo": {s: m for s, m in metadata.get("tamanho_do_codigo", {}).items() if s in stacks},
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
        for cenario in TAXA_COMUM:
            resumo = carregar(pasta / stack / cenario / "resumo.json")
            if not resumo:
                continue
            if resumo.get("rede") and "rede" in dados:
                dados["rede"][stack] = resumo["rede"]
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
    html = (
        MODELO.read_text(encoding="utf-8")
        .replace("/*FONTES*/", fontes())
        .replace("/*ANIMACAO*/", ANIMACAO.read_text(encoding="utf-8"))
        .replace("/*DADOS*/null", embutidos)
    )
    saida = Path(args.saida)
    saida.mkdir(parents=True, exist_ok=True)
    (saida / "index.html").write_text(html, encoding="utf-8")
    aviso = " (dados simulados)" if dados["meta"]["simulado"] else ""
    print(f"site em {saida / 'index.html'}{aviso}")


if __name__ == "__main__":
    main()
