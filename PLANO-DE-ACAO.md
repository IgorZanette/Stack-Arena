# Stack-Arena: plano de ação

Quem faz o quê, e até quando. O porquê de cada decisão está em [PLANO-Stack-Arena.md](PLANO-Stack-Arena.md).

O projeto é dividido em **entregas**. Cada uma termina publicada, com resultados, site e post. A seguinte só começa depois disso.

## Entregas

| Entrega | O que entra | Igor | Marco | Prazo |
|---|---|---|---|---|
| **1. Versão reduzida** | Go, Rust, Node e Bun em S1, S2 e S5 | 70 h | 70 h | 14/12 a 31/01 |
| 2. Stacks de mercado | Python e Java | 15 h | 15 h | ~2 semanas |
| 3. Limites | S3, S4, S7 e S8 | 15 h | 15 h | ~2 semanas |
| 4. Streaming de IA | S6, com o LLM falso | 15 h | 15 h | ~2 semanas |
| 5. Zig e experimentos | Zig e comparação de frameworks no Node | 15 h | 15 h | ~2 semanas |

- **A Entrega 1 já é um projeto completo.** Se vocês pararem nela, o portfólio está pronto.
- **Ela é a mais cara** porque inclui toda a esteira de medição, que as outras reaproveitam.
- **Horas:** são estimativas, com ~10 h por semana de cada um. Corrijam ao fim de cada fase.
- **Datas:** supõem início em 14/12/2026. As semanas 2 e 3 pegam Natal e Ano-Novo. As entregas 2 a 5 não têm data fixa.

## Regras

1. **Uma entrega por vez.** Ideia nova vai para a lista no fim do documento, não para a entrega atual.
2. **Pronto** é código no repositório e revisado pelo outro.
3. **Revisão em até 2 dias**, para não travar o outro.
4. **Reunião semanal de 30 min:** o que fechou, o que travou e o que muda.
5. **Atraso:** quem passar de 50% da estimativa de uma tarefa avisa, e os dois redistribuem.

---

# Entrega 1: versão reduzida

**Resultado esperado:** site no ar respondendo qual das quatro stacks entrega mais dentro do SLO, com dados brutos e metodologia.

| Fase | Semanas | Datas | Igor | Marco |
|---|---|---|---|---|
| 1.1 Desenho | 1 | 14/12 a 20/12 | 10 h | 10 h |
| 1.2 Medição + Go | 2 e 3 | 21/12 a 03/01 | 20 h | 20 h |
| 1.3 Rust, Node e Bun | 4 e 5 | 04/01 a 17/01 | 20 h | 20 h |
| 1.4 Revisão aberta e rodadas | 6 | 18/01 a 24/01 | 10 h | 10 h |
| 1.5 Publicação | 7 | 25/01 a 31/01 | 10 h | 10 h |

O S5 mistura leitura, transações e login. Por isso, as quatro stacks já implementam esses endpoints, mesmo sem medir S3 e S4 isolados.

## Fase 1.1: Desenho (semana 1)

**Juntos**
- [ ] Reunião para fechar as decisões no fim deste documento (1 h)

**Igor**
- [ ] Escrever `spec/openapi.yaml` com `/health`, extrato, transações e login (3 h)
- [ ] Preparar o Linux nativo e mapear os núcleos P e E com `lscpu --extended` (4 h)
- [ ] Post 1: anúncio, metodologia e enquete (2 h)

**Marco**
- [ ] Criar a estrutura de pastas, a licença e o esqueleto do CI (3 h)
- [ ] Criar o schema e o seed de 100 mil contas, com restauração por `TEMPLATE` (4 h)
- [ ] Escrever as regras de equidade em `docs/` e fixar as versões das stacks (2 h)

**Passa de fase quando:** a spec estiver aprovada pelos dois e o seed restaurar do zero com um comando.

## Fase 1.2: Medição + Go (semanas 2 e 3)

**Juntos**
- [ ] Rodar o Go de ponta a ponta e conferir se os números fazem sentido (3 h)

**Igor**
- [ ] Scripts k6 de S1, S2 e S5, em modelo aberto (4 h)
- [ ] Runner: subir, restaurar, aquecer, medir, coletar e derrubar (7 h)
- [ ] Checagem de consistência: saldo igual à soma das transações e limite respeitado (2 h)
- [ ] Go: base do projeto, `/health` e extrato (4 h)

**Marco**
- [ ] Compose com `cpuset`, limites de recursos e Postgres fixo (4 h)
- [ ] Testes de contrato em Hurl, rodando no CI (4 h)
- [ ] Prometheus, Grafana, cAdvisor e postgres_exporter (4 h)
- [ ] Go: transações e login (3 h)
- [ ] Post 2: o que o v1 errou (2 h)

**Passa de fase quando:** um único comando rodar S1, S2 e S5 no Go, 5 vezes, com resultados próximos entre si e `dropped_iterations` zerado a 90% da capacidade. **Nenhuma outra stack começa antes disso.**

## Fase 1.3: Rust, Node e Bun (semanas 4 e 5)

**Juntos**
- [ ] Ensaio geral: uma rodada curta com as quatro stacks (2 h)

**Igor**
- [ ] Rust, com Axum e SQLx (8 h)
- [ ] Revisar Node e Bun (2 h)
- [ ] Fazer o runner retomar de onde parou se uma rodada falhar (2 h)
- [ ] Post convidando quem comentou no v1 a revisar o código (2 h)
- [ ] Folga para imprevistos (4 h)

**Marco**
- [ ] Node, com Fastify e `pg` (6 h)
- [ ] Bun, com Hono e `Bun.sql` (4 h)
- [ ] Revisar Rust (2 h)
- [ ] Primeira versão dos gráficos, com os dados do ensaio (3 h)
- [ ] Folga para imprevistos (3 h)

**Passa de fase quando:** as quatro stacks passarem no contrato, na consistência e na revisão, e o ensaio terminar sem intervenção manual.

**Ponto de corte:** se uma stack não estiver pronta no fim da semana 5, ela vai para a Entrega 2. O prazo não muda. O mínimo para publicar é Go e mais duas.

## Fase 1.4: Revisão aberta e rodadas (semana 6)

O repositório fica aberto a PRs durante a semana. O código congela na sexta, e as rodadas acontecem no fim de semana.

**Igor**
- [ ] Avaliar PRs e issues de Go e Rust (3 h)
- [ ] Executar as rodadas e refazer as inválidas (4 h)
- [ ] Analisar o S5 (3 h)

**Marco**
- [ ] Avaliar PRs e issues de Node e Bun (3 h)
- [ ] Validar cada rodada: CPU do k6, `dropped_iterations`, consistência e dispersão (4 h)
- [ ] Analisar S1 e S2 (3 h)

**Passa de fase quando:** cada stack tiver 5 rodadas válidas por cenário, com `metadata.json`.

## Fase 1.5: Publicação (semana 7)

**Igor**
- [ ] Relatório: metodologia, resultados e limitações (6 h)
- [ ] README principal em português e inglês (3 h)
- [ ] Conferir os números do site e do post (1 h)

**Marco**
- [ ] Gráficos finais: latência × vazão, boxplot e custo por milhão de requisições (2 h)
- [ ] Site no GitHub Pages (6 h)
- [ ] Post 3: resultado da versão reduzida (2 h)

**Termina quando:** site, relatório e dados brutos estiverem públicos. **Aqui o projeto já pode ir para o currículo.**

---

# Entregas futuras

Antes de cada uma, façam uma reunião curta: ainda vale a pena? A ordem pode mudar conforme os comentários do público.

Em toda entrega, as stacks que aparecem no mesmo gráfico são medidas de novo juntas, com as mesmas versões. Números de entregas diferentes não se misturam.

## Entrega 2: stacks de mercado

Python e Java nos mesmos cenários S1, S2 e S5.

**Igor**
- [ ] Python, com FastAPI e asyncpg (5 h)
- [ ] Revisar Java (2 h)
- [ ] Responder comentários e PRs da Entrega 1 (2 h)
- [ ] Executar as rodadas com as seis stacks (3 h)
- [ ] Atualizar o relatório (1 h)
- [ ] Post: vale trocar Python ou Java por Go? (2 h)

**Marco**
- [ ] Java, com Spring Boot, virtual threads e HikariCP (10 h)
- [ ] Revisar Python (1 h)
- [ ] Validar as rodadas (2 h)
- [ ] Atualizar gráficos e site (2 h)

## Entrega 3: limites

S3 (escrita concorrente), S4 (CPU), S7 (partida e memória) e S8 (saturação). Não exige endpoints novos.

**Igor**
- [ ] Scripts k6 de S3, S4 e S8 (5 h)
- [ ] Executar as rodadas (4 h)
- [ ] Analisar S3, S4 e S8 (4 h)
- [ ] Post: quem cai com elegância na saturação (2 h)

**Marco**
- [ ] Script do S7: partida, RAM ociosa e tamanho da imagem (2 h)
- [ ] Painel de conexões ativas e locks do banco (3 h)
- [ ] Validar as rodadas (3 h)
- [ ] Analisar o S7 (1 h)
- [ ] Atualizar gráficos e site (4 h)
- [ ] Post: partida, memória e serverless (2 h)

## Entrega 4: streaming de IA

S6: quantas conversas simultâneas cada stack segura com 1 GB. O **LLM falso** é um servidor nosso que devolve um texto pronto, aos poucos, imitando o ritmo de uma IA. Não há IA rodando; quem está sendo avaliada é a API.

**Igor**
- [ ] Incluir o streaming na spec e nos testes de contrato (2 h)
- [ ] Endpoint de streaming em Go, Rust e Python (6 h)
- [ ] Suporte ao S6 no runner (2 h)
- [ ] Executar as rodadas (3 h)
- [ ] Analisar o S6 (2 h)

**Marco**
- [ ] LLM falso, com atraso fixo entre os pedaços do texto (2 h)
- [ ] Script k6 do S6, medindo o tempo até o 1º token (4 h)
- [ ] Endpoint de streaming em Node, Bun e Java (6 h)
- [ ] Atualizar gráficos e site (1 h)
- [ ] Post: quantas conversas cabem em 1 GB? (2 h)

**Risco:** o k6 não tem suporte nativo a SSE. Testem uma extensão antes de escrever os endpoints.

## Entrega 5: Zig e experimentos

**Igor**
- [ ] Zig, com http.zig e pg.zig (9 h)
- [ ] Executar as rodadas (4 h)
- [ ] Post: Zig, onde dói (2 h)

**Marco**
- [ ] Experimento Express × Fastify × Hono no Node (6 h)
- [ ] Revisar Zig (3 h)
- [ ] Atualizar gráficos e site (3 h)
- [ ] Artigo em inglês para o dev.to ou o Medium (3 h)

**Ponto de corte:** se o driver do Postgres no Zig não funcionar em 4 h, o Zig participa só de S1, S6 e S7.

## Ideias para depois

Sem dono e sem prazo: variação do pool de conexões, .NET, Node × Bun × Deno com o mesmo app, Java nativo com GraalVM, ORM × SQL puro, Python sem GIL e custo do gateway.

---

# Decisões para a reunião da semana 1

| Decisão | Proposta |
|---|---|
| Domínio | Banco digital fictício |
| Stacks da Entrega 1 | Go, Rust, Node e Bun |
| Cenários da Entrega 1 | S1, S2 e S5 |
| SLO | p99 abaixo de 100 ms e menos de 0,1% de erro |
| Hardware | i7-14700KF com Linux nativo |
| Ritmo | 10 h por semana cada, incluindo as semanas de festas |

Se a vaga que vocês buscam pede Java ou Python, vale trocar o Bun por uma delas já na Entrega 1. O Java custa cerca de 6 h a mais que o Bun.
