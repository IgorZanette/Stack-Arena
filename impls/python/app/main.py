"""API do Stack-Arena em Python, com FastAPI e asyncpg.

O Python de um processo usa um núcleo só. Para usar os 2 vCPUs, o processo
principal abre dois iguais, cada um com o próprio socket na mesma porta
(SO_REUSEPORT), e divide entre eles as conexões com o banco.
"""

import os
import signal
import socket
import sys

import uvicorn


def numero(nome: str, padrao: int) -> int:
    texto = os.environ.get(nome) or str(padrao)
    if not texto.isdigit() or int(texto) < 1:
        sys.exit(f"{nome} inválido: {texto}")
    return int(texto)


def atender(porta: int) -> None:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
    sock.bind(("0.0.0.0", porta))

    config = uvicorn.Config(
        "app.api:app",
        loop="uvloop",
        http="httptools",
        lifespan="on",
        access_log=False,
        log_level="warning",
        server_header=False,
        # Sem isto, o uvicorn fecha a conexão ociosa depois de 5 s.
        timeout_keep_alive=3600,
    )
    servidor = uvicorn.Server(config)
    print(f"processo {os.getpid()} ouvindo em :{porta}", flush=True)
    servidor.run(sockets=[sock])
    # Falha na partida, como o banco fora do ar, também encerra com erro.
    sys.exit(0 if servidor.started else 1)


def main() -> None:
    porta = numero("PORT", 8080)
    processos = numero("PROCESSOS", 2)
    for obrigatoria in ("DATABASE_URL", "LLM_URL"):
        if not os.environ.get(obrigatoria):
            sys.exit(f"{obrigatoria} não definida")
    os.environ["CONEXOES"] = str(numero("DB_POOL_SIZE", 20) // processos)

    filhos = []
    for _ in range(processos):
        pid = os.fork()
        if pid == 0:
            atender(porta)
            return
        filhos.append(pid)

    parando = False

    # O Docker só avisa o processo principal.
    def parar(*_: object) -> None:
        nonlocal parando
        parando = True
        for pid in filhos:
            os.kill(pid, signal.SIGTERM)

    signal.signal(signal.SIGTERM, parar)
    # No terminal, o Ctrl+C chega a todos; quem decide é o principal.
    signal.signal(signal.SIGINT, parar)

    while filhos:
        pid, situacao = os.wait()
        filhos.remove(pid)
        if not parando:
            # Seguir com metade da capacidade distorceria a medição em silêncio.
            print(f"processo {pid} terminou: {descrever(situacao)}", file=sys.stderr, flush=True)
            parar()
            sys.exit(1)


def descrever(situacao: int) -> str:
    if os.WIFSIGNALED(situacao):
        return signal.Signals(os.WTERMSIG(situacao)).name
    return f"código {os.waitstatus_to_exitcode(situacao)}"


if __name__ == "__main__":
    main()
