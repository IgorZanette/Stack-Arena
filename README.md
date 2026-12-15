# Stack-Arena

**Mesma API, mesmas regras, mesmos recursos.** Um benchmark aberto e reproduzível de Go, Rust, Zig, Java, Node.js, Bun e Python.

> **Status: em desenvolvimento, ainda sem resultados.** As APIs das sete stacks e a esteira de medição estão prontas. Falta a medição oficial, em Linux nativo. A Entrega 1 mede Go, Rust, Node.js e Bun; Java, Python e Zig entram nas medições das próximas entregas.

## A pergunta

Com os mesmos recursos, qual stack atende mais requisições sem perder qualidade, e quanto cada uma custa em relação às outras?

O resultado principal será a **capacidade sob SLO**: a maior vazão que a stack sustenta com 99% das respostas abaixo de 100 ms (p99) e menos de 0,1% de erros. Vazão alta com muitos erros não conta como vitória. Os resultados serão separados por tipo de carga, sem um ranking único.

## Arquitetura

![Arquitetura planejada: o k6 envia carga para uma API por vez, que usa PostgreSQL e um LLM falso; o runner orquestra as rodadas e grava os resultados](docs/img/arquitetura.svg)

Tudo roda na mesma máquina, com Linux nativo e núcleos de CPU exclusivos para cada componente. O diagrama mostra a versão completa: a primeira entrega usa quatro das sete stacks e não inclui o LLM falso, um servidor que imita o ritmo de resposta de uma IA.

O runner mede uma stack por vez: restaura o banco, sobe e aquece a API, aplica a carga e guarda os dados brutos. As stacks se alternam a cada repetição.

## Stacks

| Stack | Implementação | Entrega | Situação |
|---|---|---|---|
| Go | `net/http` + pgx | **1** | Pronta |
| Rust | Axum + SQLx | **1** | Pronta |
| Java | Spring Boot com virtual threads + HikariCP | 2 | Pronta |
| Node.js | Fastify + `pg` | **1** | Pronta |
| Bun | Hono + `Bun.sql` | **1** | Pronta |
| Python | FastAPI + asyncpg | 2 | Pronta |
| Zig | http.zig + pg.zig | 5 | Pronta |

O Go é a referência: a medição é validada com ele antes de rodar com as outras.

## Cenários

A API simula um banco digital fictício, com contas, transações, login e um assistente de IA.

| # | Cenário | O que mede | Entrega |
|---|---|---|---|
| S1 | Overhead | CPU gasta por requisição numa resposta fixa, sem banco | **1** |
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

Dá para subir e testar as APIs de todas as stacks. É preciso ter Docker e `make`, além do Git no Windows. O `make ensaio` também usa Python 3.

```bash
make                  # lista todos os comandos
make banco-restaurar  # cria o banco ou volta ao estado inicial
make api-subir        # sobe a API em http://localhost:8080 (Go por padrão; para outra, STACK=rust)
make api-testar       # contrato, concorrência e consistência
make ensaio           # confere a esteira de medição, com carga baixa
make editor-preparar  # instala os tipos de Node e Bun para o editor (usa o npm)
```

Esses comandos não medem desempenho. A medição oficial, `make medir`, só roda em Linux nativo.

## Documentação

| Documento | Conteúdo |
|---|---|
| [Metodologia](docs/metodologia.md) | Como a medição funciona e quais são as limitações |
| [Equidade](docs/equidade.md) | Condições iguais para todas as stacks e versões usadas |
| [Decisões](docs/decisoes.md) | O motivo de cada escolha técnica |
| [Especificação](spec/README.md) | Contrato da API, SQL de referência e erros |
| [Testes de contrato](contract-tests/README.md) | O que é testado e como incluir uma stack |
| [Medição](runner/README.md) | Comandos e formato dos resultados |

## Estrutura

```
stack-arena/
├─ spec/            # OpenAPI, regras e seed do banco
├─ impls/           # uma pasta por stack
├─ contract-tests/  # testes que toda implementação precisa passar
├─ load/            # carga do k6
├─ infra/           # compose, Postgres, Prometheus e Grafana
├─ runner/          # orquestra a medição e coleta os resultados
└─ docs/            # metodologia, decisões e regras de equidade
```

Duas pastas ainda serão criadas: `results/`, com os dados brutos da medição, e `report/`, com os gráficos e o site.

## Roteiro

Cada entrega termina com os resultados publicados. Uma medição nova só começa depois disso.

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
