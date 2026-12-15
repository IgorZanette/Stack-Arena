"""Pool, SQL de referência e transação."""

from dataclasses import dataclass
from datetime import datetime
from typing import Any

import asyncpg

from app.erros import ErroDaApi
from app.modelos import NovaTransacao

# O SQL é o de referência, em spec/README.md. O asyncpg prepara cada comando uma
# vez por conexão e guarda o resultado; depois só envia os parâmetros.
EXTRATO = """
    SELECT c.saldo, c.limite, t.id, t.tipo, t.valor, t.descricao, t.criada_em
    FROM contas c
    LEFT JOIN LATERAL (
        SELECT id, tipo, valor, descricao, criada_em
        FROM transacoes
        WHERE conta_id = c.id
        ORDER BY id DESC
        LIMIT 10
    ) t ON true
    WHERE c.id = $1
    ORDER BY t.id DESC"""

MOVER_SALDO = """
    UPDATE contas SET saldo = saldo + $2
    WHERE id = $1 AND saldo + $2 >= -limite
    RETURNING saldo, limite"""

INSERIR_TRANSACAO = """
    INSERT INTO transacoes (conta_id, tipo, valor, descricao)
    VALUES ($1, $2, $3, $4)
    RETURNING id"""

CONTA_EXISTE = "SELECT 1 FROM contas WHERE id = $1"

CREDENCIAL = "SELECT id, nome, senha_hash FROM contas WHERE email = $1"


class _Recusada(Exception):
    """O UPDATE não alterou nenhuma linha, e a transação precisa ser desfeita."""


@dataclass(slots=True)
class Credencial:
    id: int
    nome: str
    senha_hash: str


async def abrir_pool(url: str, conexoes: int) -> asyncpg.Pool:
    # Todas as conexões abrem na partida e não expiram: todas as stacks medem com
    # o mesmo número de conexões já abertas.
    return await asyncpg.create_pool(
        url,
        min_size=conexoes,
        max_size=conexoes,
        max_inactive_connection_lifetime=0,
    )


def iso(momento: datetime) -> str:
    """2026-01-31T12:00:00.123Z. O asyncpg devolve timestamptz já em UTC."""
    return f"{momento:%Y-%m-%dT%H:%M:%S}.{momento.microsecond // 1000:03d}Z"


class Banco:
    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    async def extrato(self, conta_id: int) -> dict[str, Any]:
        linhas = await self._pool.fetch(EXTRATO, conta_id)
        if not linhas:
            raise ErroDaApi(404, "conta_nao_encontrada")

        # Uma conta sem transações devolve uma única linha, com os campos de t nulos.
        transacoes = [
            {
                "id": linha["id"],
                "tipo": linha["tipo"],
                "valor": linha["valor"],
                "descricao": linha["descricao"],
                "criada_em": iso(linha["criada_em"]),
            }
            for linha in linhas
            if linha["id"] is not None
        ]
        primeira = linhas[0]
        return {
            "conta_id": conta_id,
            "saldo": primeira["saldo"],
            "limite": primeira["limite"],
            "transacoes": transacoes,
        }

    async def criar_transacao(self, conta_id: int, nova: NovaTransacao) -> dict[str, int]:
        com_sinal = -nova.valor if nova.tipo == "debito" else nova.valor
        async with self._pool.acquire() as conexao:
            try:
                # Confirma ao sair do bloco; desfaz se alguma exceção escapar dele.
                async with conexao.transaction():
                    conta = await conexao.fetchrow(MOVER_SALDO, conta_id, com_sinal)
                    if conta is None:
                        raise _Recusada
                    id_ = await conexao.fetchval(
                        INSERIR_TRANSACAO, conta_id, nova.tipo, nova.valor, nova.descricao
                    )
                return {"id": id_, "saldo": conta["saldo"], "limite": conta["limite"]}
            except _Recusada:
                pass

            # O UPDATE não alterou nenhuma linha: falta descobrir o motivo.
            if await conexao.fetchval(CONTA_EXISTE, conta_id) is None:
                raise ErroDaApi(404, "conta_nao_encontrada")
            raise ErroDaApi(422, "limite_excedido")

    async def credencial(self, email: str) -> Credencial | None:
        linha = await self._pool.fetchrow(CREDENCIAL, email)
        if linha is None:
            return None
        return Credencial(linha["id"], linha["nome"], linha["senha_hash"])
