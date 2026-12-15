"""Rotas e erros do contrato."""

import asyncio
from collections.abc import AsyncIterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
import os
from typing import Any

import aiohttp
import bcrypt
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.banco import Banco, abrir_pool
from app.erros import ErroDaApi
from app.modelos import Login, NovaTransacao

ID_MAXIMO = 2**31 - 1
LIMITE_DO_CORPO = 64 * 1024

# Uma thread de bcrypt por processo: são dois processos para os 2 vCPUs. O bcrypt
# libera o GIL, então o loop segue atendendo enquanto o hash é calculado.
_bcrypt = ThreadPoolExecutor(max_workers=1, thread_name_prefix="bcrypt")

banco: Banco
llm: aiohttp.ClientSession


@asynccontextmanager
async def ciclo(_: FastAPI) -> AsyncIterator[None]:
    global banco, llm
    pool = await abrir_pool(os.environ["DATABASE_URL"], int(os.environ["CONEXOES"]))
    banco = Banco(pool)
    # O padrão do aiohttp é de 100 conexões; no S6, cada conversa usa uma.
    llm = aiohttp.ClientSession(
        connector=aiohttp.TCPConnector(limit=0), timeout=aiohttp.ClientTimeout()
    )
    yield
    await llm.close()
    await pool.close()


api = FastAPI(lifespan=ciclo, docs_url=None, redoc_url=None, openapi_url=None)


def json(conteudo: Any, status: int = 200) -> JSONResponse:
    return JSONResponse(conteudo, status_code=status)


@api.exception_handler(ErroDaApi)
async def erro_da_api(_: Request, erro: ErroDaApi) -> JSONResponse:
    return json({"erro": erro.codigo}, erro.status)


# JSON malformado, corpo vazio, campo ausente, tipo errado ou valor fora da faixa.
# O FastAPI responderia 422.
@api.exception_handler(RequestValidationError)
async def requisicao_invalida(_: Request, __: RequestValidationError) -> JSONResponse:
    return json({"erro": "requisicao_invalida"}, 400)


@api.exception_handler(Exception)
async def erro_interno(_: Request, __: Exception) -> JSONResponse:
    # O uvicorn registra o erro no log depois desta resposta.
    return json({"erro": "erro_interno"}, 500)


def ler_conta_id(texto: str) -> int:
    id_ = int(texto) if len(texto) <= 10 and texto.isascii() and texto.isdigit() else 0
    if not 1 <= id_ <= ID_MAXIMO:
        raise ErroDaApi(400, "requisicao_invalida")
    return id_


@api.get("/health")
async def health() -> JSONResponse:
    return json({"status": "ok"})


@api.get("/contas/{id}/extrato")
async def extrato(id: str) -> JSONResponse:
    return json(await banco.extrato(ler_conta_id(id)))


@api.post("/contas/{id}/transacoes")
async def transacoes(id: str, nova: NovaTransacao) -> JSONResponse:
    return json(await banco.criar_transacao(ler_conta_id(id), nova), 201)


@api.post("/auth/login")
async def login(dados: Login) -> JSONResponse:
    # A conexão já voltou ao pool quando o bcrypt começa.
    credencial = await banco.credencial(dados.email)
    if credencial is None or not await asyncio.get_running_loop().run_in_executor(
        _bcrypt, conferir_senha, dados.senha, credencial.senha_hash
    ):
        raise ErroDaApi(401, "credenciais_invalidas")
    return json({"conta_id": credencial.id, "nome": credencial.nome})


@api.get("/assistente/stream")
async def assistente() -> StreamingResponse:
    # O status só sai depois da resposta do LLM; daí em diante, cada pedaço segue
    # assim que chega.
    resposta = await llm.get(os.environ["LLM_URL"])
    if resposta.status != 200:
        resposta.release()
        raise RuntimeError(f"LLM respondeu {resposta.status}")

    async def repassar() -> AsyncIterator[bytes]:
        try:
            async for pedaco in resposta.content.iter_any():
                yield pedaco
        finally:
            # Também se o cliente desistir no meio.
            resposta.release()

    return StreamingResponse(
        repassar(), media_type="text/event-stream", headers={"cache-control": "no-cache"}
    )


def conferir_senha(senha: str, hash_: str) -> bool:
    # O bcrypt só usa os primeiros 72 bytes, e a versão 5 recusa senhas maiores em
    # vez de cortá-las, como fazem as outras stacks. A senha tem até 72 caracteres,
    # que podem passar de 72 bytes.
    return bcrypt.checkpw(senha.encode()[:72], hash_.encode())


class LimitarCorpo:
    """Recusa corpos acima de 64 KB com o erro do contrato.

    O corpo é lido aqui, até o limite, e entregue inteiro à aplicação. Se o limite
    fosse conferido durante a leitura do FastAPI, ele trocaria o erro pelo dele.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] != "POST":
            return await self.app(scope, receive, send)

        partes: list[bytes] = []
        lidos = 0
        while True:
            mensagem = await receive()
            if mensagem["type"] != "http.request":
                return  # o cliente desconectou
            parte = mensagem.get("body", b"")
            lidos += len(parte)
            if lidos > LIMITE_DO_CORPO:
                return await grande_demais(send)
            partes.append(parte)
            if not mensagem.get("more_body", False):
                break

        entregue = False

        async def receber() -> Message:
            nonlocal entregue
            if entregue:
                return await receive()
            entregue = True
            return {"type": "http.request", "body": b"".join(partes), "more_body": False}

        await self.app(scope, receber, send)


async def grande_demais(send: Send) -> None:
    corpo = b'{"erro":"requisicao_invalida"}'
    await send(
        {
            "type": "http.response.start",
            "status": 400,
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(corpo)).encode()),
            ],
        }
    )
    await send({"type": "http.response.body", "body": corpo})


app = LimitarCorpo(api)
