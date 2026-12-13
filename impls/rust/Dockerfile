FROM rust:1.100.1-slim AS build
RUN rustup component add clippy rustfmt
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
# Compila só as dependências, para reaproveitar a camada quando o código mudar.
RUN mkdir src && echo 'fn main() {}' > src/main.rs \
    && cargo build --release --locked \
    && rm -r src
COPY src src
# A data do main.rs precisa ser mais nova que a do arquivo provisório.
RUN touch src/main.rs && cargo fmt --check && cargo clippy --release --locked -- -D warnings
RUN cargo build --release --locked

# Com glibc, e não musl, cujo alocador é bem mais lento com várias threads.
FROM gcr.io/distroless/cc-debian13:nonroot
COPY --from=build /src/target/release/api /api
EXPOSE 8080
ENTRYPOINT ["/api"]
