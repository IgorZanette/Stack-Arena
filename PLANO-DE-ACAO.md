# Stack-Arena: plano de ação

Quem faz o quê, e até quando. O porquê de cada decisão está em [PLANO-Stack-Arena.md](PLANO-Stack-Arena.md).

- **Carga:** 100 h para cada um, em 10 semanas de ~10 h. As horas são estimativas, para corrigir ao fim de cada fase.
- **Datas:** supõem início em 14/12/2026. Se o início mudar, todas andam juntas. As semanas 2 e 3 pegam Natal e Ano-Novo, e a 9 pega o Carnaval.
- **Pronto:** uma tarefa só fecha com o código no repositório e a revisão do outro.

## Visão geral

| Fase | Semanas | Datas | Igor | Marco |
|---|---|---|---|---|
| 1. Desenho | 1 | 14/12 a 20/12 | 10 h | 10 h |
| 2. Medição + Go | 2 e 3 | 21/12 a 03/01 | 20 h | 20 h |
| 3. Implementações | 4 a 6 | 04/01 a 24/01 | 30 h | 30 h |
| 4. Comunidade | 7 | 25/01 a 31/01 | 10 h | 10 h |
| 5. Rodadas | 8 | 01/02 a 07/02 | 10 h | 10 h |
| 6. Análise e publicação | 9 e 10 | 08/02 a 21/02 | 20 h | 20 h |
| **Total** | | | **100 h** | **100 h** |

| Responsabilidade | Igor | Marco |
|---|---|---|
| Stacks | Rust, Python, Zig | Node, Bun, Java |
| Go (referência) | base, `/health`, extrato, streaming | transações, login |
| Medição | k6 (S1 a S5 e S8), runner, consistência | k6 (S6), medição do S7, testes de contrato |
| Infra | Linux e mapa de núcleos | compose, Postgres, LLM falso, observabilidade, CI |
| Resultados | relatório e metodologia | gráficos e site |

## Fase 1: Desenho (semana 1)

**Juntos (1 h cada):**
- [ ] Reunião para fechar as decisões em aberto, no fim deste documento

**Igor**
- [ ] Escrever `spec/openapi.yaml` com todos os endpoints, status e formatos (4 h)
- [ ] Preparar o Linux nativo e mapear os núcleos P e E com `lscpu --extended` (3 h)
- [ ] Post 1: anúncio, metodologia e enquete (2 h)

**Marco**
- [ ] Criar a estrutura de pastas, a licença e o esqueleto do CI (3 h)
- [ ] Criar o schema e o seed de 100 mil contas, com restauração por `TEMPLATE` (4 h)
- [ ] Escrever as regras de equidade em `docs/` e fixar as versões das stacks (2 h)

**Passa de fase quando:** a spec estiver aprovada pelos dois e o seed restaurar do zero com um comando.

## Fase 2: Medição + Go (semanas 2 e 3)

**Juntos (3 h cada):**
- [ ] Rodar o Go de ponta a ponta e conferir se os números fazem sentido

**Igor**
- [ ] Scripts k6 de S1 a S5, em modelo aberto (5 h)
- [ ] Runner: subir, restaurar, aquecer, medir, coletar e derrubar (7 h)
- [ ] Go: base do projeto, `/health`, extrato e streaming (5 h)

**Marco**
- [ ] Compose com `cpuset`, limites de recursos e Postgres fixo (4 h)
- [ ] Testes de contrato em Hurl, rodando no CI (3 h)
- [ ] Prometheus, Grafana, cAdvisor e postgres_exporter (3 h)
- [ ] LLM falso com streaming e atraso fixo (2 h)
- [ ] Go: transações e login (3 h)
- [ ] Post 2: o que o v1 errou (2 h)

**Passa de fase quando:** um único comando rodar S1, S2 e S5 no Go, 5 vezes, com resultados próximos entre si e `dropped_iterations` zerado a 90% da capacidade. **Nenhuma outra stack começa antes disso.**

## Fase 3: Implementações (semanas 4 a 6)

Cada um segue a ordem da lista: as primeiras fecham o MVP (Go, Rust, Node e Bun).

**Igor**
- [ ] **MVP:** Rust, com Axum e SQLx (8 h)
- [ ] Checagem de consistência: saldo igual à soma das transações e limite respeitado (3 h)
- [ ] Python, com FastAPI e asyncpg (5 h)
- [ ] Zig, com http.zig e pg.zig (9 h)
- [ ] Revisar Node, Bun e Java (3 h)
- [ ] Post de bastidores: Zig em 2026 (2 h)

**Marco**
- [ ] **MVP:** Node, com Fastify e `pg` (6 h)
- [ ] **MVP:** Bun, com Hono e `Bun.sql` (4 h)
- [ ] Script k6 do S6, medindo o tempo até o 1º token (4 h)
- [ ] Java, com Spring Boot, virtual threads e HikariCP (10 h)
- [ ] Script do S7: partida, RAM ociosa e tamanho da imagem (2 h)
- [ ] Revisar Rust, Python e Zig (4 h)

**Passa de fase quando:** toda stack que for entrar nas rodadas passar no contrato, na consistência e na revisão do outro.

**Pontos de corte:**
- **Fim da semana 5:** se o MVP não estiver pronto, Java e Zig ficam para depois das rodadas.
- **Driver do Zig:** se não funcionar em 4 h, o Zig participa só de S1, S6 e S7.

## Fase 4: Comunidade (semana 7)

**Juntos (2 h cada):**
- [ ] Ensaio geral: uma rodada curta com todas as stacks

**Igor**
- [ ] Avaliar PRs e issues de Rust, Python e Zig (4 h)
- [ ] Script k6 do S8, a 150% da capacidade (2 h)
- [ ] Fazer o runner retomar de onde parou se uma rodada falhar (2 h)

**Marco**
- [ ] Post convidando quem comentou no v1 a revisar o código (2 h)
- [ ] Avaliar PRs e issues de Node, Bun e Java (4 h)
- [ ] Primeira versão dos gráficos, com os dados do ensaio (2 h)

**Passa de fase quando:** o ensaio terminar sem intervenção manual. A partir daí o código fica congelado.

## Fase 5: Rodadas (semana 8)

**Igor**
- [ ] Rodar os cenários em 2 ou 3 madrugadas e acompanhar a máquina (6 h)
- [ ] Refazer as rodadas inválidas e publicar os dados brutos (4 h)

**Marco**
- [ ] Validar cada rodada: CPU do k6, `dropped_iterations`, consistência e dispersão (4 h)
- [ ] Gráficos finais: latência × vazão, boxplot e custo por milhão de requisições (6 h)

**Passa de fase quando:** cada stack tiver 5 rodadas válidas por cenário, com `metadata.json`.

## Fase 6: Análise e publicação (semanas 9 e 10)

**Juntos (2 h cada):**
- [ ] Post 7: resultado final

**Igor**
- [ ] Analisar S3, S4, S5 e S8 (6 h)
- [ ] Relatório: metodologia, resultados e limitações (5 h)
- [ ] README principal em português e inglês (3 h)
- [ ] Posts 3 (overhead e banco) e 5 (streaming de IA) (4 h)

**Marco**
- [ ] Analisar S1, S2, S6 e S7 (4 h)
- [ ] Site no GitHub Pages (7 h)
- [ ] Artigo em inglês para o dev.to ou o Medium (3 h)
- [ ] Posts 4 (Node × Bun) e 6 (saturação) (4 h)

**Termina quando:** site, relatório e dados brutos estiverem públicos, e o outro tiver conferido os números de cada texto.

## Fora das 100 h

Só entram depois das rodadas principais. Sugestão de um para cada:

- **Igor:** variação do pool (5, 10, 20, 50 e sem limite)
- **Marco:** Express × Fastify × Hono no Node
- **Sem dono:** .NET, Java nativo com GraalVM, Python sem GIL e os demais bônus

## Combinados

- **Reunião semanal de 30 min:** o que fechou, o que travou e o que muda na semana seguinte. Esse tempo sai das 10 h.
- **Atraso:** quem passar de 50% da estimativa de uma tarefa avisa, e os dois redistribuem.
- **Revisão:** resposta em até 2 dias, para não travar o outro.

## Decisões para a reunião da semana 1

| Decisão | Proposta |
|---|---|
| Domínio | Banco digital fictício |
| MVP | Go, Rust, Node e Bun, em S1, S2, S5 e S6 |
| SLO | p99 abaixo de 100 ms e menos de 0,1% de erro |
| Hardware | i7-14700KF com Linux nativo |
| Ritmo | 10 h por semana cada, incluindo as semanas de festas |

O S5 mistura leitura, transações e login. Por isso, as stacks do MVP já precisam implementar os endpoints de S3 e S4, mesmo sem medir esses cenários isolados.
