use chrono::{DateTime, Utc};
use sqlx::PgPool;

use crate::{
    api::Erro,
    modelos::{Extrato, NovaTransacao, Transacao, TransacaoCriada},
};

// O SQL é o de referência, em spec/README.md. O SQLx prepara e reutiliza cada
// comando por conexão.

const EXTRATO: &str = "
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
    ORDER BY t.id DESC";

const MOVER_SALDO: &str = "
    UPDATE contas SET saldo = saldo + $2
    WHERE id = $1 AND saldo + $2 >= -limite
    RETURNING saldo, limite";

const INSERIR_TRANSACAO: &str = "
    INSERT INTO transacoes (conta_id, tipo, valor, descricao)
    VALUES ($1, $2, $3, $4)
    RETURNING id";

const CONTA_EXISTE: &str = "SELECT 1 FROM contas WHERE id = $1";

const CREDENCIAL: &str = "SELECT id, nome, senha_hash FROM contas WHERE email = $1";

/// Uma conta sem transações devolve uma única linha, com a parte de `t` nula.
type LinhaDoExtrato = (
    i64,
    i64,
    Option<i64>,
    Option<String>,
    Option<i64>,
    Option<String>,
    Option<DateTime<Utc>>,
);

pub struct Credencial {
    pub conta_id: i32,
    pub nome: String,
    pub senha_hash: String,
}

#[derive(Clone)]
pub struct Banco {
    pool: PgPool,
}

impl Banco {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn extrato(&self, conta_id: i32) -> Result<Extrato, Erro> {
        let linhas: Vec<LinhaDoExtrato> = sqlx::query_as(EXTRATO)
            .bind(conta_id)
            .fetch_all(&self.pool)
            .await?;

        let &(saldo, limite, ..) = linhas.first().ok_or(Erro::ContaNaoEncontrada)?;
        let transacoes = linhas
            .into_iter()
            .filter_map(|(_, _, id, tipo, valor, descricao, criada_em)| {
                Some(Transacao {
                    id: id?,
                    tipo: tipo?,
                    valor: valor?,
                    descricao: descricao?,
                    criada_em: criada_em?,
                })
            })
            .collect();
        Ok(Extrato {
            conta_id,
            saldo,
            limite,
            transacoes,
        })
    }

    pub async fn criar_transacao(
        &self,
        conta_id: i32,
        nova: &NovaTransacao,
    ) -> Result<TransacaoCriada, Erro> {
        // Se a função sair antes do commit, o SQLx desfaz a transação.
        let mut tx = self.pool.begin().await?;

        let movido: Option<(i64, i64)> = sqlx::query_as(MOVER_SALDO)
            .bind(conta_id)
            .bind(nova.valor_com_sinal())
            .fetch_optional(&mut *tx)
            .await?;
        let Some((saldo, limite)) = movido else {
            tx.rollback().await?;
            return Err(self.motivo_da_recusa(conta_id).await?);
        };

        let id: i64 = sqlx::query_scalar(INSERIR_TRANSACAO)
            .bind(conta_id)
            .bind(nova.tipo.nome())
            .bind(nova.valor)
            .bind(&nova.descricao)
            .fetch_one(&mut *tx)
            .await?;
        tx.commit().await?;
        Ok(TransacaoCriada { id, saldo, limite })
    }

    /// Explica por que o UPDATE não alterou nenhuma linha.
    async fn motivo_da_recusa(&self, conta_id: i32) -> Result<Erro, sqlx::Error> {
        let existe: Option<i32> = sqlx::query_scalar(CONTA_EXISTE)
            .bind(conta_id)
            .fetch_optional(&self.pool)
            .await?;
        Ok(match existe {
            Some(_) => Erro::LimiteExcedido,
            None => Erro::ContaNaoEncontrada,
        })
    }

    pub async fn credencial(&self, email: &str) -> Result<Option<Credencial>, sqlx::Error> {
        let linha: Option<(i32, String, String)> = sqlx::query_as(CREDENCIAL)
            .bind(email)
            .fetch_optional(&self.pool)
            .await?;
        Ok(linha.map(|(conta_id, nome, senha_hash)| Credencial {
            conta_id,
            nome,
            senha_hash,
        }))
    }
}
