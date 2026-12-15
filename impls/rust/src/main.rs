//! API do Stack-Arena em Rust, com Axum e SQLx.

mod api;
mod assistente;
mod banco;
mod modelos;

use std::{env, error::Error, thread};

use axum::serve::ListenerExt;
use sqlx::postgres::PgPoolOptions;
use tokio::{
    net::TcpListener,
    signal::unix::{SignalKind, signal},
};

use crate::{api::Estado, assistente::Llm, banco::Banco};

type Resultado<T> = Result<T, Box<dyn Error>>;

fn main() -> Resultado<()> {
    // Uma thread por CPU para as requisições e outra para o bcrypt, que é o único
    // a usar as threads bloqueantes. Com o padrão de 512, centenas de hashes
    // disputariam a CPU ao mesmo tempo e todos ficariam lentos.
    let cpus = thread::available_parallelism()?.get();
    tokio::runtime::Builder::new_multi_thread()
        .worker_threads(cpus)
        .max_blocking_threads(cpus)
        .enable_all()
        .build()?
        .block_on(executar())
}

async fn executar() -> Resultado<()> {
    let url = env::var("DATABASE_URL").map_err(|_| "DATABASE_URL não definida")?;
    let llm = Llm::new(env::var("LLM_URL").map_err(|_| "LLM_URL não definida")?)?;
    let porta: u16 = numero("PORT", 8080)?;
    let conexoes: u32 = numero("DB_POOL_SIZE", 20)?;

    // Pool sempre cheio: todas as stacks medem com o mesmo número de conexões já
    // abertas. Sem test_before_acquire, que custaria uma ida ao banco por uso.
    let pool = PgPoolOptions::new()
        .max_connections(conexoes)
        .min_connections(conexoes)
        .test_before_acquire(false)
        .connect(&url)
        .await
        .map_err(|e| format!("conectar ao banco: {e}"))?;

    let ouvinte = TcpListener::bind(("0.0.0.0", porta))
        .await?
        .tap_io(|conexao| {
            // Sem o algoritmo de Nagle, como o Go faz por padrão.
            let _ = conexao.set_nodelay(true);
        });
    eprintln!("ouvindo em :{porta}");

    let estado = Estado {
        banco: Banco::new(pool.clone()),
        llm,
    };
    axum::serve(ouvinte, api::rotas(estado))
        .with_graceful_shutdown(pedido_de_parada())
        .await?;
    pool.close().await;
    Ok(())
}

fn numero<T: std::str::FromStr>(nome: &str, padrao: T) -> Resultado<T> {
    match env::var(nome) {
        Ok(texto) => texto
            .parse()
            .map_err(|_| format!("{nome} inválido: {texto:?}").into()),
        Err(_) => Ok(padrao),
    }
}

async fn pedido_de_parada() {
    let mut termino = signal(SignalKind::terminate()).expect("registrar SIGTERM");
    let mut interrupcao = signal(SignalKind::interrupt()).expect("registrar SIGINT");
    tokio::select! {
        _ = termino.recv() => {}
        _ = interrupcao.recv() => {}
    }
}
