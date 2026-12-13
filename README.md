# Stack-Arena

**Mesma API, mesmas regras, mesmos recursos.** Um benchmark aberto e reproduzível de Go, Rust, Zig, Java, Node.js, Bun e Python.

> **Status: em desenvolvimento.** A especificação, o banco de dados, as APIs em Go, Rust, Node e Bun e a esteira de medição estão prontos; ainda não há resultados. Este README descreve o projeto completo e pode mudar. A primeira entrega compara Go, Rust, Node.js e Bun; as outras stacks entram depois.

## A pergunta

Com os mesmos recursos, qual stack entrega mais dentro de um SLO, e quanto isso custa?

O resultado principal será a **capacidade sob SLO**: a maior vazão sustentada com p99 abaixo de 100 ms e menos de 0,1% de erro. Vazão com erro alto não conta como vitória. Os resultados também serão separados por tipo de carga, em vez de um ranking único.

## Arquitetura

![Arquitetura planejada: o k6 envia carga para uma API por vez, que usa PostgreSQL e um LLM falso; o runner orquestra as rodadas e grava os resultados](docs/img/arquitetura.svg)

Tudo roda na mesma máquina, com Linux nativo e núcleos de CPU exclusivos para cada componente. O diagrama mostra a versão completa: a primeira entrega usa quatro das sete stacks e não inclui o LLM falso, um servidor que imita o ritmo de resposta de uma IA.

O runner sobe uma stack por vez, restaura o banco, aquece a API, executa os cenários e guarda os dados brutos.

## Stacks

| Stack | Implementação planejada | Entrega |
|---|---|---|
| Go | `net/http` + pgx | **1** |
| Rust | Axum + SQLx | **1** |
| Java | Spring Boot com virtual threads + HikariCP | 2 |
| Node.js | Fastify + `pg` | **1** |
| Bun | Hono + `Bun.sql` | **1** |
| Python | FastAPI + asyncpg | 2 |
| Zig | http.zig + pg.zig | 5 |

O Go é o primeiro a ser implementado, como referência para validar a medição.

## Cenários

A API simula um banco digital fictício, com contas, transações, login e um assistente de IA.

| # | Cenário | O que mede | Entrega |
|---|---|---|---|
| S1 | Overhead | Servidor HTTP e serialização | **1** |
| S2 | Leitura | Extrato de conta no banco de dados | **1** |
| S3 | Escrita concorrente | Transações simultâneas, com checagem de saldo | 3 |
| S4 | CPU | Login com bcrypt | 3 |
| S5 | Mix realista | 75% leitura e 25% transações | **1** |
| S6 | Streaming de IA | Conexões longas com um LLM falso | 4 |
| S7 | Partida e pegada | Tempo até a 1ª resposta, RAM ociosa e tamanho da imagem | 3 |
| S8 | Saturação | Comportamento a 150% da capacidade | 3 |

## Regras de equidade

- **Mesma especificação:** um único OpenAPI e os mesmos testes de contrato para todas.
- **Mesmos recursos:** 2 vCPUs, 1 GB de RAM e 20 conexões com o banco por API.
- **Mesmo trabalho:** SQL puro, mesmo custo de bcrypt e mesmos dados iniciais.
- **Modo produção:** build de release, sem debug e sem log por requisição.
- **Carga em modelo aberto:** taxa de chegada constante, para não esconder a latência na saturação.
- **Repetições:** 3 buscas da capacidade e 5 rodadas na mesma taxa para todas, com mediana, dispersão e dados brutos publicados.
- **Rápido e correto:** a stack que falhar na checagem de consistência é desclassificada naquele cenário.

## Como rodar

Por enquanto, dá para subir e testar as APIs em Go, Rust, Node e Bun. É preciso ter o Docker e o `make`; no Windows, também o Git:

```bash
make                  # lista todos os comandos
make banco-restaurar  # cria o banco ou volta ao estado inicial
make api-subir        # sobe a API em http://localhost:8080 (Go por padrão; para outra, STACK=rust)
make api-testar       # contrato, concorrência e consistência
make ensaio           # confere a esteira de medição, com carga baixa
```

O contrato da API está em [spec/](spec/README.md), a metodologia e as limitações em [docs/metodologia.md](docs/metodologia.md), as condições iguais para todas as stacks em [docs/equidade.md](docs/equidade.md), os motivos de cada escolha em [docs/decisoes.md](docs/decisoes.md) e a medição em [runner/](runner/README.md).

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

## Roteiro

Cada entrega termina com resultados publicados antes de a próxima começar.

- [ ] **Entrega 1, versão reduzida:** Go, Rust, Node.js e Bun em S1, S2 e S5
- [ ] **Entrega 2, stacks de mercado:** Python e Java
- [ ] **Entrega 3, limites:** escrita concorrente, CPU, partida e saturação
- [ ] **Entrega 4, streaming de IA:** conexões longas
- [ ] **Entrega 5, Zig e experimentos:** Zig e comparação de frameworks no Node.js

As tarefas estão no [plano de ação](PLANO-DE-ACAO.md).

## Uso de IA

Este projeto é desenvolvido com auxílio de IA (Claude, da Anthropic) no planejamento, no código, nos testes e na documentação. As decisões e a responsabilidade pelo resultado são dos autores.

## Licença

[MIT](LICENSE)

## Autores

[Igor Zanette](https://github.com/IgorZanette) e [Marco Antônio Santolin](https://github.com/MrcSanto)
