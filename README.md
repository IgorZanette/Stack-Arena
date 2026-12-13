# Stack-Arena

**Mesma API, mesmas regras, mesmos recursos.** Um benchmark aberto e reproduzível de Go, Rust, Zig, Java, Node.js, Bun e Python.

> **Status: em planejamento.** Ainda não há código nem resultados. Este README descreve o que será construído e pode mudar.

## A pergunta

Com os mesmos recursos, qual stack entrega mais dentro de um SLO, e quanto isso custa?

O resultado principal será a **capacidade sob SLO**: a maior vazão sustentada com p99 abaixo de 100 ms e menos de 0,1% de erro. Vazão com erro alto não conta como vitória. Os resultados também serão separados por tipo de carga, em vez de um ranking único.

## Arquitetura

![Arquitetura planejada: o k6 envia carga para uma API por vez, que usa PostgreSQL e um LLM falso; o runner orquestra as rodadas e grava os resultados](docs/img/arquitetura.svg)

Tudo roda na mesma máquina, com Linux nativo e núcleos de CPU exclusivos para cada componente. O runner sobe uma stack por vez, restaura o banco, aquece a API, executa os cenários e guarda os dados brutos.

## Stacks

| Stack | Implementação planejada |
|---|---|
| Go | `net/http` + pgx |
| Rust | Axum + SQLx |
| Java | Spring Boot com virtual threads + HikariCP |
| Node.js | Fastify + `pg` |
| Bun | Hono + `Bun.sql` |
| Python | FastAPI + asyncpg |
| Zig | http.zig + pg.zig |

O Go vem primeiro, como referência para validar a medição. Depois entram Rust, Node.js e Bun, e por fim as demais.

## Cenários

A API simula um banco digital fictício, com contas, transações, login e um assistente de IA.

| # | Cenário | O que mede |
|---|---|---|
| S1 | Overhead | Servidor HTTP e serialização |
| S2 | Leitura | Extrato de conta no banco de dados |
| S3 | Escrita concorrente | Transações simultâneas, com checagem de saldo |
| S4 | CPU | Login com bcrypt |
| S5 | Mix realista | 70% leitura, 25% transações e 5% login |
| S6 | Streaming de IA | Conexões longas com um LLM falso |
| S7 | Partida e pegada | Tempo até a 1ª resposta, RAM ociosa e tamanho da imagem |
| S8 | Saturação | Comportamento a 150% da capacidade |

## Regras de equidade

- **Mesma especificação:** um único OpenAPI e os mesmos testes de contrato para todas.
- **Mesmos recursos:** 2 vCPUs, 1 GB de RAM e 20 conexões com o banco por API.
- **Mesmo trabalho:** SQL puro, mesmo custo de bcrypt e mesmos dados iniciais.
- **Modo produção:** build de release, sem debug e sem log por requisição.
- **Carga em modelo aberto:** taxa de chegada constante, para não esconder a latência na saturação.
- **5 repetições por cenário:** mediana, dispersão e dados brutos publicados.
- **Rápido e correto:** a stack que falhar na checagem de consistência é desclassificada naquele cenário.

## Estrutura prevista

```
stack-arena/
├─ spec/            # OpenAPI, regras e seed do banco
├─ impls/           # uma pasta por stack
├─ contract-tests/  # testes que toda implementação precisa passar
├─ load/            # scripts k6 por cenário
├─ infra/           # compose, Postgres, LLM falso, Prometheus e Grafana
├─ runner/          # orquestra as rodadas e coleta os resultados
├─ results/         # dados brutos e metadados
├─ report/          # gráficos e site
└─ docs/            # metodologia, decisões e limitações
```

## Próximos passos

- [ ] Especificação, regras e seed do banco
- [ ] Esteira de medição validada com o Go de ponta a ponta
- [ ] Implementação das demais stacks
- [ ] Revisão aberta à comunidade
- [ ] Rodadas completas
- [ ] Relatório, site e dados brutos

## Autores

[Igor Zanette](https://github.com/IgorZanette) e [Marco Antônio Santolin](https://github.com/MrcSanto)
