use chrono::{DateTime, SecondsFormat, Utc};
use serde::{Deserialize, Serialize, Serializer};

const VALOR_MAXIMO: i64 = 100_000_000;

#[derive(Serialize)]
pub struct Extrato {
    pub conta_id: i32,
    pub saldo: i64,
    pub limite: i64,
    pub transacoes: Vec<Transacao>,
}

#[derive(Serialize)]
pub struct Transacao {
    pub id: i64,
    pub tipo: String,
    pub valor: i64,
    pub descricao: String,
    #[serde(serialize_with = "data_com_milissegundos")]
    pub criada_em: DateTime<Utc>,
}

fn data_com_milissegundos<S: Serializer>(data: &DateTime<Utc>, s: S) -> Result<S::Ok, S::Error> {
    s.serialize_str(&data.to_rfc3339_opts(SecondsFormat::Millis, true))
}

#[derive(Serialize)]
pub struct TransacaoCriada {
    pub id: i64,
    pub saldo: i64,
    pub limite: i64,
}

#[derive(Serialize)]
pub struct LoginOk {
    pub conta_id: i32,
    pub nome: String,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tipo {
    Credito,
    Debito,
}

impl Tipo {
    pub fn nome(self) -> &'static str {
        match self {
            Tipo::Credito => "credito",
            Tipo::Debito => "debito",
        }
    }
}

#[derive(Deserialize)]
pub struct NovaTransacao {
    pub tipo: Tipo,
    pub valor: i64,
    pub descricao: String,
}

impl NovaTransacao {
    pub fn valida(&self) -> bool {
        (1..=VALOR_MAXIMO).contains(&self.valor) && texto_valido(&self.descricao, 100)
    }

    pub fn valor_com_sinal(&self) -> i64 {
        match self.tipo {
            Tipo::Credito => self.valor,
            Tipo::Debito => -self.valor,
        }
    }
}

#[derive(Deserialize)]
pub struct PedidoLogin {
    pub email: String,
    pub senha: String,
}

impl PedidoLogin {
    pub fn valido(&self) -> bool {
        texto_valido(&self.email, 100) && texto_valido(&self.senha, 72)
    }
}

/// Conta caracteres, não bytes. O Postgres não armazena o caractere nulo.
fn texto_valido(texto: &str, maximo: usize) -> bool {
    !texto.is_empty() && texto.chars().count() <= maximo && !texto.contains('\0')
}
