# Regras de equidade

Condições iguais para todas as stacks. Se uma regra não puder ser cumprida, a exceção vai para o README da implementação e para as limitações do relatório.

## O que é igual em todas

| Regra | Valor |
|---|---|
| Contrato | [openapi.yaml](../spec/openapi.yaml) e os mesmos testes |
| SQL | O de referência, em [spec/README.md](../spec/README.md), sem ORM |
| Banco | PostgreSQL 18.7, mesma configuração, restaurado antes de cada rodada |
| Conexões | 20 por API, somando todos os processos |
| Recursos | 2 vCPUs, um thread em cada um de 2 núcleos P, e 1 GB de RAM |
| bcrypt | Custo 10 |
| Extrato | 10 transações |
| Execução | Build de release, sem modo debug e sem log por requisição |

## O que cada stack escolhe

- **Como usar os 2 vCPUs**, do jeito idiomático: threads, ou 2 processos com 10 conexões cada.
- **Estrutura do código e bibliotecas**, desde que sejam de uso comum em produção.
- **Ajustes de runtime**, desde que documentados com o motivo no README da implementação.

## O que não vale

- Cache de respostas, do extrato ou do resultado do bcrypt.
- Respostas prontas por conta ou qualquer atalho que só funcione com o seed.
- Juntar os comandos da transação num único SQL ou numa função do banco.

## Versões da Entrega 1

Estáveis em 13/12/2026. Cada implementação fixa as suas em lockfile e na tag da imagem. Se uma mudar, todas as stacks do gráfico são medidas de novo.

| Stack | Runtime | Bibliotecas |
|---|---|---|
| Go | 1.27.5 | pgx 5.13.0 |
| Rust | 1.100.1 | Axum 0.8.9, SQLx 0.9.1 |
| Node | 26.15.0 LTS | Fastify 5.12.9, pg 8.23.1 |
| Bun | 1.4.5 | Hono 5.0.2 |

## Versões de Python, Java e Zig

Estáveis em 15/12/2026. Valem para as entregas em que essas stacks são medidas, salvo atualização, que leva todas as stacks do gráfico a serem medidas de novo.

| Stack | Runtime | Bibliotecas |
|---|---|---|
| Python | 3.15.3 | FastAPI 0.168.1, uvicorn 0.57.0, asyncpg 0.32.0, bcrypt 5.1.0 |
| Java | Temurin 25.0.5 | Spring Boot 4.2.0, HikariCP 7.1.0, pgjdbc 42.7.15, bcrypt 0.10.2 (at.favre) |
| Zig | 0.17.1 | http.zig e pg.zig, fixados por commit no `build.zig.zon` |
