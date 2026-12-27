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
| bcrypt | Custo 10, com no máximo um hash por vCPU ao mesmo tempo; os outros esperam na fila |
| Extrato | 10 transações |
| Execução | Build de release, sem modo debug e sem log por requisição |
| Streaming (S6) | O mesmo LLM falso; os bytes repassados sem alteração, cada pedaço assim que chega |
| Cliente HTTP (S6) | Conexões com o LLM reaproveitadas, sem limite menor que o de conversas simultâneas |

## O que cada stack escolhe

- **Como usar os 2 vCPUs**, do jeito idiomático: threads, ou 2 processos com 10 conexões cada.
- **Estrutura do código e bibliotecas**, desde que sejam de uso comum em produção.
- **Ajustes de runtime**, desde que documentados com o motivo no README da implementação.

## Diferenças conhecidas

Ficam como estão porque vêm do comportamento padrão do driver, que é o que se usaria em produção. Igualar exigiria um ajuste que ninguém faz.

| Diferença | Stacks | Efeito |
|---|---|---|
| Idas ao banco por transação | Java: 3. As outras: 4 | O pgjdbc manda o `BEGIN` junto com o primeiro comando; os outros drivers esperam a resposta dele antes de seguir. Com o banco na mesma máquina, uma ida custa dezenas de microssegundos. No experimento do banco remoto, a 1 ms, a transação do Java ocupa a conexão por cerca de 3 ms, e a das outras, por cerca de 4 ms. A trava da linha dura o mesmo em todas: do `UPDATE` ao `COMMIT` |

## O que não vale

- Cache de respostas, do extrato ou do resultado do bcrypt.
- Respostas prontas por conta ou qualquer atalho que só funcione com o seed.
- Juntar os comandos da transação num único SQL ou numa função do banco.

## Versões

Cada implementação fixa as suas em lockfile e na tag da imagem. Se uma mudar, todas são medidas de novo.

| Stack | Runtime | Bibliotecas |
|---|---|---|
| Go | 1.27.5 | pgx 5.13.0 |
| Rust | 1.100.1 | Axum 0.8.9, SQLx 0.9.1 |
| Zig | 0.17.1 | http.zig e pg.zig, fixados por commit no `build.zig.zon` |
| Java | Temurin 25.0.5 | Spring Boot 4.2.0, HikariCP 7.1.0, pgjdbc 42.7.15, bcrypt 0.10.2 (at.favre) |
| Node | 26.15.0 LTS | Fastify 5.12.9, pg 8.23.1 |
| Bun | 1.4.5 | Hono 5.0.2 |
| Python | 3.15.3 | FastAPI 0.168.1, uvicorn 0.57.0, asyncpg 0.32.0, bcrypt 5.1.0 |

Nos experimentos: Express 5.3.0; Hono 5.0.2 com `@hono/node-server` 2.1.13; e GraalVM CE 25.0.5.1 para a Java nativa. O resto é igual ao da stack de base.

## Cliente HTTP do S6

Cada stack usa o cliente mais comum no ecossistema dela. Os limites padrão que ficariam abaixo do número de conversas foram removidos, cada um com o motivo no código.

| Stack | Cliente | Ajuste |
|---|---|---|
| Go | `net/http` | Conexões ociosas por destino: de 2 para sem limite prático |
| Rust | reqwest 0.13.5 | Nenhum; já não limita |
| Node | `fetch` nativo (undici) | Nenhum; já não limita |
| Bun | `fetch` nativo | Chamadas simultâneas: de 256 para 65.535 (`BUN_CONFIG_MAX_HTTP_REQUESTS`) |
| Python | aiohttp 3.14.5 | Conexões: de 100 para sem limite |
| Java | `java.net.http.HttpClient`, com threads virtuais | Nenhum; já não limita |
| Zig | `std.http.Client` | Conexões ociosas guardadas: de 32 para 65.535 |
