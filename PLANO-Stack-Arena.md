# Stack-Arena: plano do projeto

> Plano de trabalho de Igor Zanette e Marco Antônio Santolin para o v2 do benchmark de APIs.
> A metodologia completa e as limitações estão em [docs/metodologia.md](docs/metodologia.md).

**Descrição do repositório:** Mesma API, mesmas regras, mesmos recursos: benchmark aberto e reproduzível de Go, Rust, Zig, Java, Node.js, Bun e Python, medindo p95/p99, goodput e capacidade sob SLO.

**Topics:** `benchmark` `performance` `load-testing` `k6` `rest-api` `golang` `rust` `zig` `java` `spring-boot` `nodejs` `bun` `python` `fastapi` `postgresql` `docker` `observability` `prometheus` `grafana` `latency`

---

## 1. A ideia central

A pergunta do v1 era "qual aguenta mais carga?". A do v2 é: **com os mesmos recursos, qual stack entrega mais dentro de um SLO, e quanto isso custa?**

> **O projeto sai em partes.** A Entrega 1 é uma versão reduzida, com 4 stacks e 3 cenários. As seções 2 a 9 descrevem a visão completa; a seção 10 diz o que entra em cada entrega.

- **Resultado principal: capacidade sob SLO.** É a maior vazão sustentada com p99 abaixo de 100 ms e menos de 0,1% de erro. Vazão com erro alto não conta como vitória.
- **Resultados por tipo de carga** (CPU, banco, espera de I/O, partida), em vez de um ranking único.
- **Rápido e correto:** cada rodada termina com uma checagem de consistência dos dados.

## 2. Tendências que o plano cobre

- **IA generativa:** APIs passam boa parte do tempo esperando um LLM e repassando streaming (cenário S6).
- **FinOps:** custo por requisição e memória por instância pesam na escolha de stack (métrica de custo).
- **Serverless e autoscaling:** tempo de partida importa (cenário S7, Java nativo com GraalVM).
- **Disputa de runtimes JavaScript:** Node, Bun e Deno.
- **Java moderno:** virtual threads e Java 25 LTS, muito usados em bancos.
- **Rust e Zig saindo do nicho**, e Python 3.14 com build sem GIL.

## 3. O que os comentários do v1 pediram

| O que pediram | Como entra no v2 |
|---|---|
| Goodput, p95/p99, conexões ativas no banco, pool fixo, comportamento na saturação | Métricas principais + cenário de saturação (S8) |
| Mesma topologia e mesmo limite de conexões | Regras de equidade (seção 7), sem gateway no teste principal |
| Pool de conexões no Go | Pool fixo em todas + experimento variando o pool |
| Várias rodadas e boxplot | 3 buscas da capacidade e 3 rodadas, com mediana e boxplot |
| Fastify ou Hono no lugar do Express | Node com Fastify + experimento Express × Fastify × Hono |
| Rust e Bun | Os dois entram; Zig também (o Bun é escrito em Zig) |
| Case real de Python para Go | Métrica "quantas instâncias para atender 10 mil req/s" |

## 4. Lições do v1 (não repetir)

- Os testes de carga foram direto em uma instância de cada API (portas 8081, 8083 e 8085), sem passar pelo gateway.
- Os pools eram diferentes: Go sem limite (provável causa dos 41% de erros), Node com 10 conexões, Python com até 15.
- O Python não fazia hash de senha, enquanto Go e Node usavam bcrypt. Por isso o POST do Python parecia mais rápido.
- O Node parecia lento porque o bcrypt roda nas 4 threads do libuv: ~110 hashes/s, exatamente o teto de vazão medido.
- O Go estava com log de SQL ligado e o Gin em modo debug.
- Os CSVs brutos e os resumos vinham de execuções diferentes, e o gráfico usava a vazão média por operação em vez da total.
- Só houve uma execução por cenário, com JMeter, banco e APIs disputando os mesmos núcleos, sem nenhuma separação.

## 5. Stacks

Regra: **uma implementação idiomática, de produção, por stack** no ranking principal. Variações vão para os experimentos bônus. Fixem a versão estável mais recente de cada uma antes de implementar e registrem no repositório.

| Stack | Implementação | Por que entra | Entrega |
|---|---|---|---|
| Go | `net/http` + pgx | Referência do v1, agora sem ORM | **1** |
| Rust | Axum + SQLx | Sai do gateway e vira API | **1** |
| Java | Java 25 + Spring Boot com virtual threads + HikariCP | Stack dominante em bancos e grandes empresas | 2 |
| Node | Node LTS + Fastify + `pg` | Pedido nos comentários | **1** |
| Bun | Bun + Hono + `Bun.sql` (cliente Postgres nativo) | O runtime mais pedido nos comentários | **1** |
| Python | FastAPI + asyncpg, com 1 worker por vCPU | Linha de base do v1, agora corrigida | 2 |
| Zig | http.zig + pg.zig | O azarão: o ecossistema ainda é pré-1.0, e isso faz parte da história | 5 |
| .NET (opcional) | Minimal API + Native AOT | Costuma liderar benchmarks e é forte no mercado brasileiro | sem data |

**Experimentos bônus** (o segundo entra na Entrega 5; os demais ficam sem data):

- Mesmo app Hono em Node × Bun × Deno (isola o runtime)
- Express × Fastify × Hono no Node (isola o framework)
- Pool de 5, 10, 20, 50 e sem limite
- Java na JVM × GraalVM native image (partida e memória contra vazão)
- ORM × SQL puro (GORM × pgx, SQLAlchemy × asyncpg)
- Python 3.14 sem GIL
- Custo do gateway: acesso direto × gateway Rust do v1 × Nginx

## 6. Domínio e cenários

**Domínio recomendado: um banco digital fictício**, com contas, transações, login e um "assistente de IA". Ele permite testar consistência sob concorrência e conversa com o público de pagamentos. Lembra a Rinha de Backend 2024, então vale citar como inspiração; o diferencial é comparar stacks com regras iguais e vários cenários.

| # | Cenário | Endpoint | O que isola | Métrica-chave | Entrega |
|---|---|---|---|---|---|
| S1 | Overhead | `GET /health` (JSON fixo) | Servidor HTTP e serialização | CPU por requisição | **1** |
| S2 | Leitura | `GET /contas/{id}/extrato` | Driver, pool, índice | p99 | **1** |
| S3 | Escrita concorrente | `POST /contas/{id}/transacoes` | Transação com concorrência | Goodput + consistência | 3 |
| S4 | CPU | `POST /auth/login` (bcrypt, custo fixo) | Paralelismo de CPU | Logins/s por vCPU | 3 |
| S5 | Mix realista | 75% leitura, 25% transações | Comportamento geral | **Capacidade sob SLO (resultado principal)** | **1** |
| S6 | Streaming de IA | `GET /assistente/stream` (SSE) | Conexões longas, espera de I/O | Conexões simultâneas por GB, p99 do 1º token | 4 |
| S7 | Partida e pegada | (sem carga) | Serverless e autoscaling | Tempo até a 1ª resposta, RAM ociosa, tamanho da imagem | 3 |
| S8 | Saturação | S5 a 150% da capacidade | Falha rápida, fila ou queda | Erros, latência, tempo de recuperação | 3 |

- **S6:** a API chama um LLM falso e repassa os tokens ao cliente. O LLM falso é um serviço no compose que responde em streaming com atraso fixo, então não há custo de API.
- **Consistência:** depois de S3 e S5, o saldo de cada conta precisa bater com a soma das transações, e nenhum saldo pode passar do limite. Stack que falhar é desclassificada naquele cenário.

## 7. Regras de equidade

1. **Mesma especificação:** um único OpenAPI + testes de contrato (com Hurl) que toda implementação precisa passar. Mesmos status HTTP, mesmo JSON, senha nunca exposta, paginação fixa.
2. **Mesmos recursos:** cada API num container com 2 vCPUs e 1 GB, presa a núcleos dedicados (`cpuset`). Uma stack por vez na máquina.
3. **Mesmo banco:** Postgres com configuração fixa e o mesmo seed (ex.: 100 mil contas), restaurado antes de cada rodada com `CREATE DATABASE ... TEMPLATE`.
4. **Mesmo pool:** 20 conexões por API, em todas.
5. **Mesmo trabalho:** bcrypt com o mesmo custo, SQL puro sem ORM, mesmo limite de paginação.
6. **Modo produção:** build release, log por requisição desligado, nada de modo debug.
7. **Todos os núcleos em uso:** cada stack usa os 2 vCPUs do jeito idiomático (threads, ou 2 processos em Node, Bun e Python), e isso fica documentado.
8. **Aquecimento:** 60 s descartados antes de medir, por causa do JIT no Java, no V8 e no JavaScriptCore.
9. **Carga em modelo aberto:** taxa de chegada constante no k6. Com número fixo de threads, o gerador espera cada resposta antes de mandar a próxima e esconde a latência real na saturação (*coordinated omission*).
10. **Uma máquina, núcleos separados:** tudo roda no mesmo PC, mas cada parte fica presa a núcleos exclusivos (`cpuset`), sem dividir CPU com as outras. Detalhes na seção 8.1.
11. **Repetições:** 3 buscas da capacidade e 3 rodadas por cenário. Publicar mediana, dispersão e os dados brutos.
12. **Revisão cruzada e comunidade:** um revisa a implementação do outro antes das rodadas finais. Depois da publicação, PRs de quem domina cada stack são bem-vindos e entram na medição seguinte.

## 8. Medição e ferramentas

- **Carga:** primeiro, o k6 sobe a taxa em degraus, com `constant-arrival-rate`, até achar o ponto em que o p99 estoura o SLO, 3 vezes por stack. Depois, mede todas as stacks na mesma taxa, 5 vezes. O S1 usa só a taxa fixa, porque o k6 satura antes das APIs mais rápidas. Acompanhar `dropped_iterations` e a CPU do k6 para garantir que o gargalo não é o gerador.
- **Métricas:**
  - latência, erros e goodput vêm do k6;
  - CPU e RAM por container vêm do cAdvisor;
  - conexões ativas, locks e transações por segundo vêm do postgres_exporter.

  Tudo vai para Prometheus e Grafana. Nada de instrumentação dentro das APIs no teste principal, porque o custo dela varia por stack.
- **Runner:** um script que faz, para cada stack:
  1. sobe os containers e espera ficarem saudáveis;
  2. restaura o banco e aquece;
  3. mede, coleta os dados e derruba tudo, alternando as stacks a cada repetição.

  A medição roda uma vez, com todas as stacks e cenários. S1, S2 e S5 levam ~45 min por stack, ~6 h com as sete e a taxa própria do grupo da Entrega 1. Com todos os cenários, a estimativa é de 16 h, mais 2h30 do experimento de frameworks do Node, que roda no fim. Tudo pode ser dividido em várias noites: o runner continua de onde parou.
- **Saída:** `results/<data>/<stack>/<cenário>/<rodada>.json` + `metadata.json` (versões, commit, hardware). Gráficos e site saem só desses arquivos.
- **Gráficos:**
  - curva latência × vazão (mostra onde cada stack quebra);
  - boxplot da capacidade e do p99 na taxa comum;
  - CPU por requisição;
  - custo relativo entre as stacks, sem valor em reais: na nuvem, 2 vCPUs costumam ser um núcleo físico, e aqui são dois.

### 8.1 Rodando em uma única máquina

O i7-14700KF tem 8 núcleos P (com hyperthreading, 16 threads) e 12 núcleos E. A divisão proposta:

| Componente | Núcleos | Observação |
|---|---|---|
| API em teste | 2 núcleos P | Um thread de cada núcleo, com o segundo livre: 2 vCPUs |
| PostgreSQL | 2 núcleos P | |
| k6 (gerador de carga) | 3 núcleos P | Precisa de CPU forte para não virar gargalo |
| LLM falso (S6) | 8 núcleos E | Faz o papel de um serviço externo e não pode virar gargalo |
| Prometheus, Grafana, cAdvisor, exporters | 4 núcleos E | Nada disso entra no caminho da medição |
| Sistema, Docker e runner | 1 núcleo P | |

Regras:

- **Mapear os núcleos antes:** rodar `lscpu --extended` para ver quais CPUs lógicas são P ou E e quais são threads irmãs do mesmo núcleo físico. Nunca colocar dois componentes nos dois threads de um mesmo núcleo.
- **Linux nativo:** dual boot ou pendrive com Ubuntu. No Windows, o Docker Desktop roda dentro de uma VM do WSL2, e o `cpuset` não garante núcleos físicos P ou E, o que invalida a separação.
- **Rede local:** o k6 acessa a API pela rede do Docker na própria máquina. Não há latência de rede real; isso entra nas limitações. Em troca, a rede deixa de ser gargalo.
- **Máquina quieta:** governador de CPU em `performance`, nada mais aberto durante as rodadas, e temperatura monitorada para evitar queda de clock.
- **Limitação a documentar:** cache L3 e memória continuam compartilhados entre os componentes. O efeito é pequeno e igual para todas as stacks, mas deve constar no README.

## 9. Estrutura do repositório

```
stack-arena/
├─ spec/            # openapi.yaml, regras, seed do banco
├─ impls/           # go/ rust/ java/ node/ bun/ python/ zig/
├─ contract-tests/  # testes Hurl que toda implementação precisa passar
├─ load/            # scripts k6 por cenário
├─ infra/           # compose, Postgres, LLM falso, Prometheus, Grafana
├─ runner/          # orquestra as rodadas e coleta resultados
├─ results/         # dados brutos + metadados de cada execução
├─ report/          # gera gráficos e o site (GitHub Pages)
└─ docs/            # metodologia, decisões (ADRs), lições do v1, limitações
```

- **CI:** o GitHub Actions builda cada imagem e roda os testes de contrato. O benchmark em si não roda no CI, porque o ambiente é ruidoso.
- **README por stack:** cada `impls/<stack>/README.md` registra o que foi aprendido. Vira material de post.
- **README principal em português e inglês.**

## 10. Entregas

O projeto sai em partes, todas a partir de uma única medição, feita quando todos os cenários estiverem prontos. Cada entrega publica a sua parte, com resultados, site e post.

| Entrega | Stacks | Cenários |
|---|---|---|
| **1. Versão reduzida** | Go, Rust, Node e Bun | S1, S2 e S5 |
| 2. Stacks de mercado | + Python e Java | S1, S2 e S5 |
| 3. Limites | as seis | + S3, S4, S7 e S8 |
| 4. Streaming de IA | as seis | + S6 |
| 5. Zig e experimentos | + Zig | os que o driver permitir |

- **A Entrega 1 já é um projeto completo.** Ela é a maior porque inclui a esteira de medição, que as outras reaproveitam.
- **Medição primeiro:** o problema do v1 estava na forma de medir, não no código. Validar toda a esteira com o Go antes das rodadas finais. As outras APIs podem ser escritas em paralelo.
- **Uma medição para todas as entregas:** todas as stacks e cenários são medidos juntos, uma vez, com as mesmas versões. Cada entrega publica uma parte desses dados.

**Divisão sugerida** (qualquer um pode pegar qualquer tarefa):

- **Igor:** Rust, Python, Java, Zig + runner e k6.
- **Marco:** Node, Bun + compose, observabilidade e site, e a revisão de Python, Java e Zig.
- **Go:** em dupla, por ser a referência.

Não há prazos nem reuniões: cada um avança no próprio ritmo. As tarefas estão em [PLANO-DE-ACAO.md](PLANO-DE-ACAO.md).

## 11. Série no LinkedIn

**Só postamos o que já está pronto.** Nada de anúncio, enquete ou promessa do que vem depois. Cada post sai com os resultados no ar e o link do repositório.

| Entrega | Post | Gancho | Quem publica |
|---|---|---|---|
| 1 | **Resultado da versão reduzida** | Go × Rust × Node × Bun: capacidade sob SLO e custo + site | Marco |
| 1 | O que o v1 errou e como o v2 corrigiu | O Node "lento" era o bcrypt preso às 4 threads do libuv; Go sem limite de pool; Python sem hash. Inclui o que os comentários pediram (seção 3) | Igor |
| 2 | Python e Java | Vale trocar Python ou Java por Go? | Igor |
| 3 | Saturação (S8) | Quem cai com elegância | Igor |
| 3 | Partida e memória (S7) | O que muda no serverless | Marco |
| 4 | Streaming de IA (S6) | "Quantas conversas simultâneas cabem em 1 GB?" | Marco |
| 5 | Zig | Onde dói | Igor |
| 5 | Artigo em inglês | Resultado completo, no dev.to ou no Medium | Marco |

- **Quem não publica** comenta e compartilha com texto próprio, não só repost.
- **Formato:** carrossel em PDF no tamanho 1080×1350, com o link do repositório no primeiro comentário.
- **Fechamento:** terminar cada post com uma pergunta sobre o resultado (ex.: "esse resultado bate com o que você vê em produção?").
- **Evento:** com resultados em mãos, conferir o calendário da ERAD/RS (Escola Regional de Alto Desempenho) para submeter um artigo.

## 12. Riscos

- **Escopo grande:** o projeto sai em entregas (seção 10), e nada novo entra numa entrega em andamento.
- **Zig instável:** a linguagem é pré-1.0 e as bibliotecas quebram entre versões. Fixar a versão. Se o driver do Postgres não funcionar, o Zig participa só de S1, S6 e S7.
- **Viés de familiaridade:** revisão cruzada e PRs da comunidade; o que sobrar vira limitação documentada.
- **Ruído nas medições:** Linux nativo, `cpuset`, 3 buscas, 3 rodadas e dispersão publicada.
- **k6 como gargalo:** com tudo na mesma máquina, o k6 tem só 3 núcleos. Se `dropped_iterations` aparecer ou a CPU do k6 passar de ~60%, o limite medido é dele, e o runner avisa. Um núcleo P a mais não ajudou nos testes.
- **Memória da JVM:** ajustar `-XX:MaxRAMPercentage` para caber no limite do container.

## 13. Decisões adotadas

Valem como ponto de partida, para ninguém ficar parado esperando. Quem quiser mudar alguma avisa o outro e atualiza este arquivo.

| Decisão | Escolha |
|---|---|
| Domínio | Banco digital fictício |
| Stacks da Entrega 1 | Go, Rust, Node e Bun |
| Cenários da Entrega 1 | S1, S2 e S5 |
| SLO | p99 abaixo de 100 ms e menos de 0,1% de erro |
| Hardware | i7-14700KF com Linux nativo (dual boot ou pendrive) |

Se a vaga que vocês buscam pede Java ou Python, vale trocar o Bun por uma delas já na Entrega 1. O Java dá mais trabalho que o Bun.
