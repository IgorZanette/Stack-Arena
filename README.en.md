<p align="center"><a href="https://igorzanette.github.io/Stack-Arena/"><img src="docs/img/banner-en.png" alt="Stack Arena: seven stacks, one banking API. Same API, same rules, different performance."></a></p>

<p align="center"><a href="https://igorzanette.github.io/Stack-Arena/"><img src="https://img.shields.io/badge/preview-view_the_site-d4b666?style=for-the-badge&labelColor=1b1712" alt="View the site (preview)"></a></p>

# Stack-Arena

[Português](README.md) | **English**

**Same API, same rules, same resources.** An open, reproducible benchmark of Go, Rust, Zig, Java, Node.js, Bun and Python.

> **No results yet.** The APIs and the test bench are ready. What remains is the official measurement, on native Linux. Until then, the [site](https://igorzanette.github.io/Stack-Arena/) (in Portuguese) is a preview with made-up numbers.

## The question

Given the same resources, which stack serves the most requests without losing quality?

The answer is **capacity under SLO**: the highest throughput with 99% of responses under 100 ms and less than 0.1% errors. Results are split by workload, with no single overall ranking.

## Stacks

| Stack | Implementation |
|---|---|
| Go | `net/http` + pgx |
| Rust | Axum + SQLx |
| Zig | http.zig + pg.zig |
| Java | Spring Boot with virtual threads + HikariCP |
| Node.js | Fastify + `pg` |
| Bun | Hono + `Bun.sql` |
| Python | FastAPI + asyncpg |

## Scenarios

The API simulates a digital bank, with accounts, transactions, login and an AI assistant.

| # | Scenario | What it measures |
|---|---|---|
| S1 | Overhead | CPU per request for a fixed response, no database |
| S2 | Reads | Account statement |
| S3 | Contended writes | Concurrent transactions on 100 accounts |
| S4 | Login | bcrypt at cost 10 |
| S5 | Realistic mix | 75% reads and 25% transactions |
| S6 | AI streaming | Long-lived connections to a fake LLM |
| S7 | Startup | Time to first response, idle RAM and image size |
| S8 | Saturation | Behavior at 150% of capacity |

Three experiments complete the run: Express × Fastify × Hono, Java on the JVM × native, and the database 1 ms away over the network.

## How it works

![Animation of the measurement: the runner restores PostgreSQL, starts one API at a time, k6 applies the load, metrics go to Prometheus and the result goes to the site. Labels are in Portuguese](docs/img/arquitetura.gif)

- **Same work:** one OpenAPI file, the same contract tests and the same SQL, with no ORM.
- **Same resources:** 2 vCPUs, 1 GB of RAM and 20 connections per API, on dedicated cores.
- **Constant arrival rate**, so a slow API cannot hide its own latency.
- **Three repetitions**, with median, spread and raw data published.
- **Fast and correct:** if balances do not add up at the end, the stack is disqualified in that scenario.

## Running it

You need Docker and `make`; on Windows, Git too. The rehearsal and the site use Python 3.

```bash
make                    # lists every command
make banco-restaurar    # creates the database with the test data; the API won't start without it
make api-subir          # starts the API at http://localhost:8080 (for another one, STACK=rust)
make api-testar         # contract, concurrency and consistency
make ensaio STACKS=go   # rehearses the bench under light load, in ~3 min per stack
make site-simular       # builds the site with made-up numbers
make site-ver           # serves the built site at http://localhost:8000
```

None of these measure performance. The official measurement, `make medir`, only runs on native Linux.

- **The rehearsal uses the cores of the measurement machine**, an i7-14700KF with 28 threads, listed in [infra/nucleos.env](infra/nucleos.env). On another machine it stops with "Requested CPUs are not available". Replace the numbers with CPUs that exist on yours, without committing.
- **Without `STACKS`, the rehearsal goes through every stack and experiment**, building each image.
- **The first run downloads over 4 GB** for Go alone: Postgres, the Go compiler and, for the rehearsal, Prometheus and Grafana.

## Documentation

The remaining documents are in Portuguese.

| Document | Contents |
|---|---|
| [Methodology](docs/metodologia.md) | How the measurement works and what it does not say |
| [Fairness](docs/equidade.md) | Equal conditions for all stacks and versions used |
| [Decisions](docs/decisoes.md) | The reason behind each technical choice |
| [Specification](spec/README.md) | API rules and reference SQL |
| [Contract tests](contract-tests/README.md) | What is tested and how to add a stack |
| [Measurement](runner/README.md) | Commands and result format |
| [Site](report/README.md) | How the page is built |
| [Action plan](PLANO-DE-ACAO.md) | What is left to do |

## Authors and license

[Igor Zanette](https://github.com/IgorZanette) and [Marco Antônio Santolin](https://github.com/MrcSanto). [MIT](LICENSE) license.

This project is built with the help of AI (Claude, by Anthropic) for planning, code, tests and documentation. Decisions and responsibility for the results belong to the authors.
