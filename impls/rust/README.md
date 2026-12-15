# Rust

Axum com SQLx, sem ORM. As versões estão em [Cargo.toml](Cargo.toml), no `Cargo.lock` e no [Dockerfile](Dockerfile).

```bash
make api-subir STACK=rust   # http://localhost:8080
make api-testar STACK=rust
```

| Arquivo | Conteúdo |
|---|---|
| `src/main.rs` | Configuração, pool, runtime e encerramento |
| `src/api.rs` | Rotas, leitura do corpo e erros do contrato |
| `src/banco.rs` | SQL de referência e transação |
| `src/assistente.rs` | Repasse do streaming do LLM (S6) |
| `src/modelos.rs` | Formatos do JSON e validação |

## Escolhas

- **Um processo só**, com uma thread do Tokio por CPU.
- **bcrypt em threads separadas.** Nas threads que atendem requisições, ele deixaria todas as outras esperando. São no máximo uma por CPU: com o padrão do Tokio, de 512, centenas de hashes disputariam a CPU ao mesmo tempo.
- **Pool fixo de 20 conexões**, sem `test_before_acquire`. Essa opção vem ligada no SQLx e faz uma ida extra ao banco a cada uso da conexão.
- **`TCP_NODELAY` ligado**, como o Go faz por padrão.
- **SQL sem as macros do SQLx.** Elas conferem os comandos na compilação, mas exigem um banco no ar ou arquivos gerados. Aqui, quem confere são os testes de contrato.
- **Imagem com glibc.** O alocador do musl é bem mais lento com várias threads.
- **Compilação com LTO e uma só unidade de código**: demora mais para compilar e otimiza melhor.
- **Streaming com reqwest**: o corpo do LLM vira o corpo da resposta (`Body::from_stream`), e o hyper envia cada pedaço quando ele chega.

O `cargo fmt` e o `clippy` rodam na construção da imagem, e qualquer aviso interrompe o build.
