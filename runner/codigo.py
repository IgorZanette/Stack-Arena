"""Tamanho do código de cada implementação: linhas, arquivos e dependências diretas.

Conta só o código da API, sem testes, comentários, linhas em branco e arquivos de
build. As dependências são as diretas de produção, do manifesto de cada stack; as
transitivas não entram, porque o Maven não as lista sem baixar tudo.

    make codigo
"""

import json
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
IMPLS = RAIZ / "impls"

# Pastas e extensões do código de cada stack.
FONTES = {
    "go": ("go", ".go"),
    "rust": ("rust/src", ".rs"),
    "zig": ("zig/src", ".zig"),
    "java": ("java/src/main/java", ".java"),
    "node": ("node/src", ".ts"),
    "bun": ("bun/src", ".ts"),
    "python": ("python/app", ".py"),
    "node-express": ("node-express/src", ".ts"),
    "node-hono": ("node-hono/src", ".ts"),
    # O mesmo código e o mesmo pom.xml da Java; só a compilação muda.
    "java-nativo": ("java/src/main/java", ".java"),
}
# Variações que usam o manifesto de outra stack.
MANIFESTO = {"java-nativo": "java"}
# A validação manual só é usada pelas variações do Node, que copiam estes arquivos.
FORA = {"node": {"validacao.ts"}}
COMPARTILHADOS = {
    variacao: ["node/src/processos.ts", "node/src/banco.ts", "node/src/erros.ts", "node/src/validacao.ts"]
    for variacao in ("node-express", "node-hono")
}


def linhas_de_codigo(texto, extensao):
    """Linhas que não são vazias nem comentário."""
    contadas = 0
    em_bloco = None
    for linha in texto.splitlines():
        limpa = linha.strip()
        if em_bloco:
            if em_bloco in limpa:
                em_bloco = None
            continue
        if not limpa:
            continue
        if extensao == ".py":
            if limpa.startswith("#"):
                continue
            aspas = limpa[:3]
            if aspas in ('"""', "'''"):
                # Docstring: termina na mesma linha ou mais adiante.
                if limpa.count(aspas) == 1:
                    em_bloco = aspas
                continue
        else:
            if limpa.startswith("//"):
                continue
            if limpa.startswith("/*") and extensao != ".zig":
                if "*/" not in limpa[2:]:
                    em_bloco = "*/"
                continue
        contadas += 1
    return contadas


def dependencias(stack):
    """Dependências diretas de produção, pelo manifesto da stack."""
    pasta = IMPLS / MANIFESTO.get(stack, stack)
    if (pasta / "package.json").exists():
        return sorted(json.loads((pasta / "package.json").read_text(encoding="utf-8")).get("dependencies", {}))
    if stack == "go":
        texto = (pasta / "go.mod").read_text(encoding="utf-8")
        blocos = re.findall(r"require \((.*?)\)", texto, re.S)
        return sorted(
            linha.split()[0]
            for bloco in blocos
            for linha in bloco.strip().splitlines()
            if linha.strip() and "// indirect" not in linha
        )
    if stack == "rust":
        texto = (pasta / "Cargo.toml").read_text(encoding="utf-8")
        secao = texto.split("[dependencies]", 1)[1].split("\n[", 1)[0]
        return sorted(linha.split("=")[0].strip() for linha in secao.strip().splitlines() if "=" in linha)
    if stack == "python":
        texto = (pasta / "requirements.in").read_text(encoding="utf-8")
        return sorted(re.split(r"[=<>\[ ]", l.strip())[0] for l in texto.splitlines() if l.strip() and not l.startswith("#"))
    if (pasta / "pom.xml").exists():
        texto = (pasta / "pom.xml").read_text(encoding="utf-8")
        secao = texto.split("<dependencies>", 1)[1].split("</dependencies>", 1)[0]
        return sorted(
            re.search(r"<artifactId>(.*?)</artifactId>", bloco).group(1)
            for bloco in secao.split("</dependency>")
            if "<artifactId>" in bloco and "<scope>test</scope>" not in bloco
        )
    if stack == "zig":
        texto = (pasta / "build.zig.zon").read_text(encoding="utf-8")
        return sorted(re.findall(r"\.([A-Za-z_][\w]*) = \.\{\s*\.url", texto))
    raise ValueError(f"manifesto desconhecido: {stack}")


def medir(stack):
    pasta, extensao = FONTES[stack]
    arquivos = [
        a
        for a in sorted((IMPLS / pasta).rglob(f"*{extensao}"))
        if a.name not in FORA.get(stack, set()) and not a.name.endswith(f"_test{extensao}")
    ]
    arquivos += [IMPLS / caminho for caminho in COMPARTILHADOS.get(stack, [])]
    linhas = sum(linhas_de_codigo(a.read_text(encoding="utf-8"), extensao) for a in arquivos)
    deps = dependencias(stack)
    return {"linhas": linhas, "arquivos": len(arquivos), "dependencias": len(deps), "lista_de_dependencias": deps}


def medir_todas():
    return {stack: medir(stack) for stack in FONTES}


def main():
    print(f"{'stack':<14}{'linhas':>8}{'arquivos':>10}{'dependências':>14}  diretas")
    for stack, m in medir_todas().items():
        print(f"{stack:<14}{m['linhas']:>8}{m['arquivos']:>10}{m['dependencias']:>14}  {', '.join(m['lista_de_dependencias'])}")


if __name__ == "__main__":
    sys.exit(main())
