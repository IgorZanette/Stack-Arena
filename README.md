<p align="center"><a href="https://igorzanette.github.io/Stack-Arena/"><img src="docs/img/banner.png" alt="Stack Arena: sete stacks, uma API de banco. Mesma API, mesmas regras, desempenhos diferentes."></a></p>

<p align="center"><a href="https://igorzanette.github.io/Stack-Arena/"><img src="https://img.shields.io/badge/pr%C3%A9via-ver_o_site-d4b666?style=for-the-badge&labelColor=1b1712" alt="Ver o site (prévia)"></a></p>

# Stack-Arena

**Português** | [English](README.en.md)

**Mesma API, mesmas regras, mesmos recursos.** Um benchmark aberto e reproduzível de Go, Rust, Zig, Java, Node.js, Bun e Python.

> **Ainda sem resultados.** As APIs e a bancada estão prontas. Falta a medição oficial, em Linux nativo. Até lá, o [site](https://igorzanette.github.io/Stack-Arena/) é uma prévia com números inventados.

## A pergunta

Com os mesmos recursos, qual stack atende mais requisições sem perder qualidade?

A resposta é a **capacidade sob SLO**: a maior vazão com 99% das respostas abaixo de 100 ms e menos de 0,1% de erros. Os resultados saem por tipo de carga, sem um ranking único.

## Stacks

| Stack | Implementação |
|---|---|
| Go | `net/http` + pgx |
| Rust | Axum + SQLx |
| Zig | http.zig + pg.zig |
| Java | Spring Boot com virtual threads + HikariCP |
| Node.js | Fastify + `pg` |
| Bun | Hono + `Bun.sql` |
| Python | FastAPI + asyncpg |

## Cenários

A API simula um banco digital, com contas, transações, login e um assistente de IA.

| # | Cenário | O que mede |
|---|---|---|
| S1 | Overhead | CPU por requisição numa resposta fixa, sem banco |
| S2 | Leitura | Extrato de conta |
| S3 | Escrita disputada | Transações simultâneas em 100 contas |
| S4 | Login | bcrypt de custo 10 |
| S5 | Mix realista | 75% leitura e 25% transações |
| S6 | Streaming de IA | Conexões longas com um LLM falso |
| S7 | Partida | Tempo até a 1ª resposta, RAM ociosa e tamanho da imagem |
| S8 | Saturação | Comportamento a 150% da capacidade |

Três experimentos completam a medição: Express × Fastify × Hono, Java na JVM × nativa, e o banco a 1 ms de rede.

## Como funciona

![Animação da medição: o runner restaura o PostgreSQL, sobe uma API por vez, o k6 aplica a carga, as métricas vão para o Prometheus e o resultado, para o site](docs/img/arquitetura.gif)

- **Mesmo trabalho:** um OpenAPI, os mesmos testes de contrato e o mesmo SQL, sem ORM.
- **Mesmos recursos:** 2 vCPUs, 1 GB de RAM e 20 conexões por API, em núcleos exclusivos.
- **Taxa de chegada constante**, para uma API lenta não esconder a própria latência.
- **Três repetições**, com mediana, dispersão e dados brutos publicados.
- **Rápido e correto:** se os saldos não fecharem no fim, a stack é desclassificada no cenário.

## Como rodar

Precisa de Docker e `make`; no Windows, também do Git. O ensaio e o site usam Python 3.

```bash
make                    # lista todos os comandos
make banco-restaurar    # cria o banco com os dados de teste; sem ele, a API não sobe
make api-subir          # sobe a API em http://localhost:8080 (para outra, STACK=rust)
make api-testar         # contrato, concorrência e consistência
make ensaio STACKS=go   # confere a bancada com carga baixa, em ~3 min por stack
make site-simular       # gera o site com números inventados
make site-ver           # mostra o site gerado em http://localhost:8000
```

Nenhum deles mede desempenho. A medição oficial, `make medir`, só roda em Linux nativo.

- **O ensaio usa os núcleos da máquina da medição**, um i7-14700KF com 28 threads, listados em [infra/nucleos.env](infra/nucleos.env). Em outra máquina, ele para com "Requested CPUs are not available". Troque os números por CPUs que existam na sua, sem fazer commit.
- **Sem `STACKS`, o ensaio passa por todas as stacks e experimentos**, e monta a imagem de cada uma.
- **Na primeira vez, os downloads passam de 4 GB** só para o Go: o Postgres, o compilador do Go e, no ensaio, o Prometheus e o Grafana.

## Documentação

| Documento | Conteúdo |
|---|---|
| [Metodologia](docs/metodologia.md) | Como a medição funciona e o que ela não diz |
| [Equidade](docs/equidade.md) | Condições iguais para todas e versões usadas |
| [Decisões](docs/decisoes.md) | O motivo de cada escolha técnica |
| [Especificação](spec/README.md) | Regras da API e SQL de referência |
| [Testes de contrato](contract-tests/README.md) | O que é testado e como incluir uma stack |
| [Medição](runner/README.md) | Comandos e formato dos resultados |
| [Site](report/README.md) | Como a página é gerada |
| [Plano de ação](PLANO-DE-ACAO.md) | O que falta fazer |

## Autores e licença

[Igor Zanette](https://github.com/IgorZanette) e [Marco Antônio Santolin](https://github.com/MrcSanto). Licença [MIT](LICENSE).

O projeto é feito com auxílio de IA (Claude, da Anthropic) no planejamento, no código, nos testes e na documentação. As decisões e a responsabilidade pelo resultado são dos autores.
