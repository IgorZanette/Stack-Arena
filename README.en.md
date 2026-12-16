<p align="center"><img src="docs/img/banner-en.png" alt="Stack Arena: seven languages, one banking API. Who holds up best?"></p>

# Stack-Arena

[Português](README.md) | **English**

**Same API, same rules, same resources.** An open, reproducible benchmark of Go, Rust, Zig, Java, Node.js, Bun and Python.

> **Status: in development, no results yet.** The APIs for all seven stacks and the measurement pipeline are ready. What remains is the official measurement, on native Linux: a single run covering all seven stacks, from which each delivery publishes a part.

## The question

Given the same resources, which stack serves the most requests without losing quality, and how much does each one cost compared with the others?

The headline result will be **capacity under SLO**: the highest throughput a stack sustains with 99% of responses under 100 ms (p99) and less than 0.1% errors. High throughput with many errors does not count as a win. Results will be split by workload type, with no single overall ranking.

## Architecture

![Animation of the measurement in five steps: the runner restores PostgreSQL, starts one API at a time, k6 applies the load with the fake LLM for streaming, cAdvisor and postgres_exporter collect metrics for Prometheus and Grafana, and the results go to results/, report/ and the site. Labels are in Portuguese](docs/img/arquitetura.gif)

Everything runs on the same machine, on native Linux, with dedicated CPU cores for each component. The animation shows the full version: the first delivery covers four of the seven stacks and leaves out the fake LLM, a server that mimics the response pace of an AI model.

The runner measures one stack at a time: it restores the database, starts and warms up the API, applies the load and keeps the raw data. Stacks take turns on every repetition.

## Stacks

| Stack | Implementation | Delivery | Status |
|---|---|---|---|
| Go | `net/http` + pgx | **1** | Ready |
| Rust | Axum + SQLx | **1** | Ready |
| Java | Spring Boot with virtual threads + HikariCP | 2 | Ready |
| Node.js | Fastify + `pg` | **1** | Ready |
| Bun | Hono + `Bun.sql` | **1** | Ready |
| Python | FastAPI + asyncpg | 2 | Ready |
| Zig | http.zig + pg.zig | 5 | Ready |

Go is the reference: the measurement is validated with it before running the others.

## Scenarios

The API simulates a fictional digital bank, with accounts, transactions, login and an AI assistant.

| # | Scenario | What it measures | Delivery |
|---|---|---|---|
| S1 | Overhead | CPU spent per request on a fixed response, no database | **1** |
| S2 | Read | Account statement from the database | **1** |
| S3 | Concurrent writes | Simultaneous transactions with a balance check | 3 |
| S4 | CPU | Login with bcrypt | 3 |
| S5 | Realistic mix | 75% reads and 25% transactions | **1** |
| S6 | AI streaming | Long-lived connections relaying a fake LLM | 4 |
| S7 | Startup and footprint | Time to first response, idle RAM and image size | 3 |
| S8 | Saturation | Behavior at 150% of capacity | 3 |

## Fairness rules

- **Same specification:** a single OpenAPI document and the same contract tests for every stack.
- **Same resources:** 2 vCPUs, 1 GB of RAM and 20 database connections per API.
- **Same work:** plain SQL, the same bcrypt cost and the same seed data.
- **Production mode:** release builds, no debug and no per-request logging.
- **Open-model load:** constant arrival rate, so latency is not hidden at saturation.
- **Repetitions:** 3 capacity searches and 3 rounds at a common rate for every stack, with median, spread and raw data published.
- **A single measurement:** all seven stacks and all scenarios are measured together, once, and each delivery publishes a part of that data.
- **Fast and correct:** a stack that fails the consistency check is disqualified from that scenario.

## How to run

You can start and test the APIs of every stack. You need Docker and `make`, plus Git on Windows. `make ensaio` also needs Python 3.

```bash
make                  # lists every command
make banco-restaurar  # creates the database or resets it to its initial state
make api-subir        # starts the API at http://localhost:8080 (Go by default; for another one, STACK=rust)
make api-testar       # contract, concurrency and consistency
make ensaio           # checks the measurement pipeline with low load
make editor-preparar  # installs the Node and Bun types for the editor (uses npm)
```

These commands do not measure performance. The official measurement, `make medir`, only runs on native Linux.

Commands, code and documentation are in Portuguese.

## Documentation

All documents are in Portuguese.

| Document | Contents |
|---|---|
| [Methodology](docs/metodologia.md) | How the measurement works and what its limitations are |
| [Fairness](docs/equidade.md) | Equal conditions for every stack and the versions used |
| [Decisions](docs/decisoes.md) | The reason behind each technical choice |
| [Specification](spec/README.md) | API contract, reference SQL and errors |
| [Contract tests](contract-tests/README.md) | What is tested and how to add a stack |
| [Measurement](runner/README.md) | Commands and results format |

## Layout

```
stack-arena/
├─ spec/            # OpenAPI, rules and database seed
├─ impls/           # one folder per stack, plus the experiment variants
├─ contract-tests/  # tests every implementation must pass
├─ load/            # k6 load scripts
├─ infra/           # compose, fake LLM, Postgres, network delay, Prometheus and Grafana
├─ runner/          # orchestrates the measurement and collects results
├─ report/          # builds the site with the charts
└─ docs/            # methodology, decisions and fairness rules
```

The `results/` folder, with the raw data, will be created by the official measurement. The site with the charts is built from `report/`: `make site-simular` builds it with made-up data, to preview the result.

## Roadmap

There is a single measurement, run once every scenario is ready. Each delivery publishes a part of it.

- [ ] **Delivery 1, reduced version:** Go, Rust, Node.js and Bun on S1, S2 and S5
- [ ] **Delivery 2, mainstream stacks:** Python and Java
- [ ] **Delivery 3, limits:** concurrent writes, CPU, startup and saturation
- [ ] **Delivery 4, AI streaming:** long-lived connections
- [ ] **Delivery 5, Zig and experiments:** Zig; Express × Fastify × Hono on the same Node.js; Java on the JVM × native Java; and all seven stacks with the database 1 ms away over the network. The experiments are measured at the end of the same run

The tasks are in the [action plan](PLANO-DE-ACAO.md) (in Portuguese).

## Use of AI

This project is developed with the help of AI (Claude, by Anthropic) for planning, code, tests and documentation. The decisions, and responsibility for the results, belong to the authors.

## License

[MIT](LICENSE)

## Authors

[Igor Zanette](https://github.com/IgorZanette) and [Marco Antônio Santolin](https://github.com/MrcSanto)
