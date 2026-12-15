//! Repasse do streaming do LLM (S6).

use axum::{
    body::Body,
    extract::State,
    http::header,
    response::{IntoResponse, Response},
};

use crate::api::Erro;

/// O cliente do reqwest guarda as conexões ociosas sem limite por destino.
#[derive(Clone)]
pub struct Llm {
    url: String,
    cliente: reqwest::Client,
}

impl Llm {
    pub fn new(url: String) -> Result<Self, reqwest::Error> {
        let cliente = reqwest::Client::builder().tcp_nodelay(true).build()?;
        Ok(Self { url, cliente })
    }
}

/// O status só sai depois da resposta do LLM; daí em diante, cada pedaço vai ao
/// cliente assim que chega.
pub async fn stream(State(llm): State<Llm>) -> Result<Response, Erro> {
    let resposta = llm
        .cliente
        .get(&llm.url)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|e| Erro::Interno(e.to_string()))?;
    let cabecalhos = [
        (header::CONTENT_TYPE, "text/event-stream"),
        (header::CACHE_CONTROL, "no-cache"),
    ];
    Ok((cabecalhos, Body::from_stream(resposta.bytes_stream())).into_response())
}
