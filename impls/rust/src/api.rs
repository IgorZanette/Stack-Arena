use axum::{
    Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, FromRef, Path, State, rejection::BytesRejection},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde::{Serialize, de::DeserializeOwned};
use tokio::task;

use crate::{
    assistente::{self, Llm},
    banco::Banco,
    modelos::{Extrato, LoginOk, NovaTransacao, PedidoLogin, TransacaoCriada},
};

const CORPO_MAXIMO: usize = 64 << 10;

/// Cada handler pede só a parte do estado que usa.
#[derive(Clone)]
pub struct Estado {
    pub banco: Banco,
    pub llm: Llm,
}

impl FromRef<Estado> for Banco {
    fn from_ref(estado: &Estado) -> Self {
        estado.banco.clone()
    }
}

impl FromRef<Estado> for Llm {
    fn from_ref(estado: &Estado) -> Self {
        estado.llm.clone()
    }
}

pub fn rotas(estado: Estado) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/contas/{id}/extrato", get(extrato))
        .route("/contas/{id}/transacoes", post(criar_transacao))
        .route("/auth/login", post(login))
        .route("/assistente/stream", get(assistente::stream))
        .layer(DefaultBodyLimit::max(CORPO_MAXIMO))
        .with_state(estado)
}

#[derive(Serialize)]
struct Health {
    status: &'static str,
}

async fn health() -> Json<Health> {
    Json(Health { status: "ok" })
}

async fn extrato(
    State(banco): State<Banco>,
    Path(id): Path<String>,
) -> Result<Json<Extrato>, Erro> {
    Ok(Json(banco.extrato(ler_conta_id(&id)?).await?))
}

async fn criar_transacao(
    State(banco): State<Banco>,
    Path(id): Path<String>,
    corpo: Result<Bytes, BytesRejection>,
) -> Result<(StatusCode, Json<TransacaoCriada>), Erro> {
    let conta_id = ler_conta_id(&id)?;
    let nova: NovaTransacao = ler_corpo(corpo)?;
    if !nova.valida() {
        return Err(Erro::RequisicaoInvalida);
    }
    let criada = banco.criar_transacao(conta_id, &nova).await?;
    Ok((StatusCode::CREATED, Json(criada)))
}

async fn login(
    State(banco): State<Banco>,
    corpo: Result<Bytes, BytesRejection>,
) -> Result<Json<LoginOk>, Erro> {
    let pedido: PedidoLogin = ler_corpo(corpo)?;
    if !pedido.valido() {
        return Err(Erro::RequisicaoInvalida);
    }
    // A conexão já voltou ao pool quando o bcrypt começa.
    let credencial = banco
        .credencial(&pedido.email)
        .await?
        .ok_or(Erro::CredenciaisInvalidas)?;

    // Fora das threads que atendem requisições, que o bcrypt deixaria paradas.
    let confere =
        task::spawn_blocking(move || bcrypt::verify(&pedido.senha, &credencial.senha_hash))
            .await
            .map_err(|e| Erro::Interno(e.to_string()))?
            .map_err(|e| Erro::Interno(e.to_string()))?;
    if !confere {
        return Err(Erro::CredenciaisInvalidas);
    }
    Ok(Json(LoginOk {
        conta_id: credencial.conta_id,
        nome: credencial.nome,
    }))
}

fn ler_conta_id(texto: &str) -> Result<i32, Erro> {
    // O parse aceitaria um sinal na frente, como em "+5".
    if !texto.bytes().all(|b| b.is_ascii_digit()) {
        return Err(Erro::RequisicaoInvalida);
    }
    texto
        .parse()
        .ok()
        .filter(|id| *id >= 1)
        .ok_or(Erro::RequisicaoInvalida)
}

/// Lê o JSON sem o extrator do Axum, que responderia fora do contrato.
fn ler_corpo<T: DeserializeOwned>(corpo: Result<Bytes, BytesRejection>) -> Result<T, Erro> {
    let corpo = corpo.map_err(|_| Erro::RequisicaoInvalida)?;
    // O serde também aceitaria uma lista com os campos na ordem.
    if corpo.trim_ascii_start().first() != Some(&b'{') {
        return Err(Erro::RequisicaoInvalida);
    }
    serde_json::from_slice(&corpo).map_err(|_| Erro::RequisicaoInvalida)
}

pub enum Erro {
    RequisicaoInvalida,
    CredenciaisInvalidas,
    ContaNaoEncontrada,
    LimiteExcedido,
    Interno(String),
}

impl From<sqlx::Error> for Erro {
    fn from(erro: sqlx::Error) -> Self {
        Erro::Interno(erro.to_string())
    }
}

#[derive(Serialize)]
struct CorpoDoErro {
    erro: &'static str,
}

impl IntoResponse for Erro {
    fn into_response(self) -> Response {
        let (status, erro) = match self {
            Erro::RequisicaoInvalida => (StatusCode::BAD_REQUEST, "requisicao_invalida"),
            Erro::CredenciaisInvalidas => (StatusCode::UNAUTHORIZED, "credenciais_invalidas"),
            Erro::ContaNaoEncontrada => (StatusCode::NOT_FOUND, "conta_nao_encontrada"),
            Erro::LimiteExcedido => (StatusCode::UNPROCESSABLE_ENTITY, "limite_excedido"),
            Erro::Interno(detalhe) => {
                eprintln!("erro interno: {detalhe}");
                (StatusCode::INTERNAL_SERVER_ERROR, "erro_interno")
            }
        };
        (status, Json(CorpoDoErro { erro })).into_response()
    }
}
