"""Conversa com o Docker, o Prometheus e o sistema operacional."""

import json
import os
import platform
import subprocess
import threading
import time
from datetime import datetime
import urllib.parse
import urllib.request
from pathlib import Path

from regras import lista_de_cpus, problemas_dos_nucleos

RAIZ = Path(__file__).resolve().parent.parent
COMPOSE = ["docker", "compose", "--env-file", "infra/nucleos.env"]
COMPOSE += ["-f", "infra/compose.yaml", "-f", "infra/compose.medicao.yaml"]
OBSERVABILIDADE = ["cadvisor", "postgres-exporter", "prometheus", "grafana"]


class Falha(Exception):
    """Algo impediu a medição. Não é um resultado da stack."""


def executar(comando, **opcoes):
    r = subprocess.run(
        comando, capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=RAIZ, **opcoes
    )
    if r.returncode != 0:
        raise Falha(f"{' '.join(comando[:2])}: {(r.stdout + r.stderr).strip()[-800:]}")
    return r.stdout


def compose(*argumentos, stack=None):
    perfil = ["--profile", stack] if stack else []
    return executar([*COMPOSE, *perfil, *argumentos])


def banco(comando):
    # O Makefile informa o bash certo; no Windows, o do PATH é o do WSL.
    bash = os.environ.get("BASH_DO_PROJETO", "bash")
    return executar([bash, "infra/banco.sh", comando], env={**os.environ, "MEDICAO": "1"})


def banco_consistente():
    try:
        banco("consistencia")
        return True
    except Falha as falha:
        # O script também falha se o banco não responder; isso não é divergência.
        if "saldo_divergente" in str(falha):
            return False
        raise


# --- API -------------------------------------------------------------------


def stacks_disponiveis():
    return sorted(p.parent.name for p in RAIZ.glob("impls/*/Dockerfile"))


def conferir_isolamento(stack):
    servicos = json.loads(compose("config", "--format", "json", stack=stack))["services"]
    servico = servicos.get(f"api-{stack}", {})
    if not servico.get("cpuset") or not servico.get("mem_limit"):
        raise Falha(f"api-{stack} não tem núcleos e memória em infra/compose.medicao.yaml")


def api_responde(timeout=2):
    try:
        with urllib.request.urlopen("http://127.0.0.1:8080/health", timeout=timeout) as r:
            return r.status == 200
    except OSError:
        return False


def subir_api(stack):
    """Sempre um container novo: nenhuma rodada herda estado da anterior."""
    compose("up", "-d", "--force-recreate", "--no-deps", f"api-{stack}", stack=stack)
    limite = time.monotonic() + 60
    while time.monotonic() < limite:
        if api_responde():
            return
        time.sleep(0.2)
    raise Falha(f"api-{stack} não respondeu em 60 s")


def derrubar_api(stack):
    compose("rm", "--stop", "--force", f"api-{stack}", stack=stack)


def atrasar_banco(stack, atraso_ms):
    """Soma `atraso_ms` a cada ida e volta da API até o PostgreSQL, só nesse caminho.

    O auxiliar de infra/rede entra na rede da API, põe o netem na saída dela para o IP
    do banco e mede o RTT até ele. Vale até a API ser recriada. Devolve o atraso e o
    RTT medido, em ms.
    """
    api = compose("ps", "-q", f"api-{stack}", stack=stack).strip()
    banco = compose("ps", "-q", "postgres").strip()
    ip = executar(["docker", "inspect", "-f", "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}", banco])
    cpus = ",".join(map(str, sorted(mapa_de_nucleos()["CPUS_OBSERVABILIDADE"])))
    saida = executar(
        [
            "docker", "run", "--rm", f"--network=container:{api}", "--cap-add=NET_ADMIN",
            f"--cpuset-cpus={cpus}", "stack-arena-rede", ip.strip(), str(atraso_ms),
        ]
    )
    try:
        rtt = float(saida.split()[-1])
    except (IndexError, ValueError):
        raise Falha(f"o auxiliar de rede não mediu o RTT: {saida[-200:]}") from None
    # Sem o atraso, o RTT na mesma máquina fica perto de 0,05 ms.
    if rtt < atraso_ms * 0.9:
        raise Falha(f"o atraso até o banco não foi aplicado: RTT de {rtt:.3f} ms")
    return {"atraso_ms": atraso_ms, "rtt_ms": rtt}


def partida(stack):
    """Milissegundos entre o início do processo da API e a primeira resposta do /health.

    A sondagem começa antes de o container subir: o `compose up` demora mais que a
    partida das stacks mais rápidas.
    """
    derrubar_api(stack)
    respondeu = {}

    def sondar():
        limite = time.monotonic() + 120
        while time.monotonic() < limite:
            if api_responde(timeout=0.5):
                respondeu["em"] = time.time()
                return
            time.sleep(0.002)

    sonda = threading.Thread(target=sondar, daemon=True)
    sonda.start()
    compose("up", "-d", "--force-recreate", "--no-deps", f"api-{stack}", stack=stack)
    sonda.join()
    if "em" not in respondeu:
        raise Falha(f"api-{stack} não respondeu em 120 s")
    container = compose("ps", "-q", f"api-{stack}", stack=stack).strip()
    iniciado = executar(["docker", "inspect", "-f", "{{.State.StartedAt}}", container]).strip()
    # O Docker dá nanossegundos; o Python lê até microssegundos.
    segundos, _, fracao = iniciado.rstrip("Z").partition(".")
    inicio = datetime.fromisoformat(f"{segundos}.{(fracao + '000000')[:6]}+00:00").timestamp()
    return (respondeu["em"] - inicio) * 1000


def tamanho_da_imagem(stack):
    """Bytes da imagem da API; a imagem é construída aqui, então vem do container."""
    container = compose("ps", "-q", f"api-{stack}", stack=stack).strip()
    imagem = executar(["docker", "inspect", "-f", "{{.Image}}", container]).strip()
    return int(executar(["docker", "image", "inspect", "-f", "{{.Size}}", imagem]).strip())


def gerar_carga(cenario, taxa, aquecimento, duracao, **extras):
    """Roda o k6 e devolve as métricas e o instante em que ele terminou."""
    variaveis = {"CENARIO": cenario, "TAXA": taxa, "AQUECIMENTO": aquecimento, "DURACAO": duracao}
    variaveis.update({nome.upper(): valor for nome, valor in extras.items()})
    opcoes = [parte for nome, valor in variaveis.items() for parte in ("-e", f"{nome}={valor}")]
    saida = compose("run", "--rm", "-T", *opcoes, "carga", stack="carga")
    try:
        return json.loads(saida), time.time()
    except json.JSONDecodeError:
        raise Falha(f"saída inesperada do k6: {saida[-400:]}") from None


# --- Métricas ---------------------------------------------------------------


def consultar(expressao, instante):
    parametros = urllib.parse.urlencode({"query": expressao, "time": instante})
    with urllib.request.urlopen(f"http://127.0.0.1:9090/api/v1/query?{parametros}", timeout=10) as r:
        return json.load(r)["data"]["result"]


def memoria(stack, segundos=5):
    """Memória média da API nos últimos segundos, em bytes."""
    rotulo = "container_label_com_docker_compose_service"
    expressao = f'avg_over_time(container_memory_working_set_bytes{{{rotulo}="api-{stack}"}}[{segundos}s])'
    resultado = consultar(f"sum({expressao})", time.time())
    if not resultado:
        raise Falha(f"sem medida de memória da api-{stack}")
    return float(resultado[0]["value"][1])


def recursos(stack, fim, duracao):
    """Uso de CPU, memória e banco durante a fase medida, que termina em `fim`."""
    # Descarta as pontas: o início da medição e o encerramento do k6.
    instante = fim - 3
    janela = f"{max(duracao - 5, 5)}s"
    rotulo = "container_label_com_docker_compose_service"
    filtro = f'{{{rotulo}=~"api-{stack}|postgres|carga|llm"}}'

    def por_servico(expressao):
        resultado = consultar(f"sum by ({rotulo}) ({expressao})", instante)
        return {r["metric"][rotulo].replace(f"api-{stack}", "api"): float(r["value"][1]) for r in resultado}

    def numero(expressao):
        resultado = consultar(expressao, instante)
        return float(resultado[0]["value"][1]) if resultado else None

    return {
        "cpu": por_servico(f"rate(container_cpu_usage_seconds_total{filtro}[{janela}])"),
        "memoria_maxima_bytes": por_servico(
            f"max_over_time(container_memory_working_set_bytes{filtro}[{janela}])"
        ),
        "conexoes_ativas_media": numero(
            f'avg_over_time(sum(pg_stat_activity_count{{datname="arena",state="active"}})[{janela}:1s])'
        ),
        "transacoes_do_banco_por_segundo": numero(
            f'rate(pg_stat_database_xact_commit{{datname="arena"}}[{janela}])'
        ),
        # Vem de infra/observabilidade/postgres-consultas.yaml; no S3 é o que separa as stacks.
        "sessoes_esperando_lock_media": numero(
            f'avg_over_time(sum(pg_espera_sessoes{{tipo="Lock"}})[{janela}:1s])'
        ),
        "deadlocks": numero(f'increase(pg_stat_database_deadlocks{{datname="arena"}}[{janela}])'),
    }


# --- Máquina ----------------------------------------------------------------


def ler(caminho):
    try:
        return Path(caminho).read_text(encoding="utf-8").strip()
    except OSError:
        return None


def docker_info():
    return json.loads(executar(["docker", "info", "--format", "{{json .}}"]))


def mapa_de_nucleos():
    linhas = (RAIZ / "infra/nucleos.env").read_text(encoding="utf-8").splitlines()
    pares = (linha.split("=", 1) for linha in linhas if linha.startswith("CPUS_"))
    return {nome: lista_de_cpus(valor) for nome, valor in pares}


def problemas_do_ambiente():
    """O que impede de tratar os números como resultado oficial."""
    if platform.system() != "Linux" or "microsoft" in docker_info()["KernelVersion"].lower():
        return ["não é Linux nativo: os núcleos P e E não podem ser isolados"]

    sistema = Path("/sys/devices/system/cpu")
    irmaos = {
        int(p.parent.parent.name[3:]): lista_de_cpus(p.read_text())
        for p in sistema.glob("cpu[0-9]*/topology/thread_siblings_list")
    }
    nucleos_p = ler("/sys/devices/cpu_core/cpus")
    if nucleos_p is None:
        return ["o sistema não informa quais são os núcleos P"]

    mapa = mapa_de_nucleos()
    problemas = problemas_dos_nucleos(mapa, lista_de_cpus(nucleos_p), irmaos)
    usados = set().union(*mapa.values()) & irmaos.keys()
    if {ler(sistema / f"cpu{c}/cpufreq/scaling_governor") for c in usados} != {"performance"}:
        problemas.append('governador de CPU diferente de "performance"')
    return problemas


def descrever_maquina():
    info = docker_info()
    linhas = (ler("/proc/cpuinfo") or "").splitlines()
    modelos = [linha.split(":", 1)[1].strip() for linha in linhas if linha.startswith("model name")]
    return {
        "cpu": modelos[0] if modelos else platform.processor(),
        "cpus_logicas": info["NCPU"],
        "memoria_bytes": info["MemTotal"],
        "sistema": info["OperatingSystem"],
        "kernel": info["KernelVersion"],
        "docker": info["ServerVersion"],
        "nucleos": {nome: sorted(cpus) for nome, cpus in mapa_de_nucleos().items()},
    }


def versao_do_codigo():
    # Os próprios resultados não contam como mudança no código.
    mudancas = executar(["git", "status", "--porcelain", "--", ".", ":!results"])
    return {
        "commit": executar(["git", "rev-parse", "HEAD"]).strip(),
        "alteracoes_sem_commit": bool(mudancas.strip()),
    }


def imagens():
    servicos = json.loads(compose("config", "--format", "json", stack="carga"))["services"]
    # O LLM falso é construído aqui, a partir do código do commit registrado.
    return {nome: s.get("image", "construída do código") for nome, s in sorted(servicos.items())}
