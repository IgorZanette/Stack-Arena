# Stack-Arena: plano de ação

O que falta fazer e quem tende a pegar cada parte. O porquê de cada decisão está em [PLANO-Stack-Arena.md](PLANO-Stack-Arena.md).

O projeto é feito em dupla, no tempo livre: sem prazos, sem horas e sem reuniões. Cada um avança quando puder.

## Entregas

| Entrega | O que entra |
|---|---|
| **1. Versão reduzida** | Go, Rust, Node e Bun em S1, S2 e S5 |
| 2. Stacks de mercado | Python e Java |
| 3. Limites | S3, S4, S7 e S8 |
| 4. Streaming de IA | S6, com o LLM falso |
| 5. Zig e experimentos | Zig e comparação de frameworks no Node |

- **A Entrega 1 já é um projeto completo.** Se vocês pararem nela, o portfólio está pronto.
- **Ela é a maior** porque inclui toda a esteira de medição, que as outras reaproveitam.

## Como trabalhamos

1. **Pegue qualquer tarefa livre.** Os nomes abaixo são uma sugestão de divisão. Para pegar uma tarefa do outro, basta avisar.
2. **Ninguém espera ninguém.** Se algo de que você precisa não está pronto, faça uma versão simples ou pegue outra tarefa.
3. **Decisões ficam no repositório.** Quem está implementando decide e registra. Se o outro discordar, conversam por mensagem, issue ou PR.
4. **Revisão não trava.** O código pode entrar antes de o outro revisar. Só precisa estar revisado antes das rodadas finais.
5. **Uma entrega por vez.** Ideia nova vai para a lista no fim do documento.
6. **Todo comando fica no `Makefile`.** Quem cria um script já inclui o alvo, e o CI usa os mesmos comandos.
7. **Ordem sugerida para o Marco:** gráficos e site, que fecham a Entrega 1. As revisões das sete APIs já foram feitas; o que sobra da Entrega 1 depende do Linux nativo.
8. **Post só do que está pronto.** Nada de anunciar o que ainda vai ser feito.

---

# Entrega 1: versão reduzida

**Resultado esperado:** site no ar respondendo qual das quatro stacks entrega mais dentro do SLO, com dados brutos e metodologia.

As etapas indicam uma ordem natural, não uma fila. Só duas dependências são reais:

- **As APIs dependem da spec e do schema.** Por isso, comecem por eles.
- **As rodadas finais dependem do Linux nativo e da medição validada com o Go.** As outras stacks podem ser escritas antes disso.

O S5 mistura 75% de leitura e 25% de transações. O login só é medido no S4, na Entrega 3, mas as quatro stacks já o implementam para cumprir o contrato completo.

## 1.1 Base

**Igor**
- [x] Escrever `spec/openapi.yaml` com `/health`, extrato, transações e login
- [ ] Preparar o Linux nativo e mapear os núcleos P e E com `lscpu --extended`

**Marco**
- [x] Criar a estrutura de pastas, a licença e o esqueleto do CI (cada pasta nasce com o primeiro arquivo)
- [x] Criar o schema e o seed de 100 mil contas, com restauração por `TEMPLATE`
- [x] Escrever as regras de equidade em `docs/` e fixar as versões das stacks

**Pronto quando:** a spec cobrir os quatro endpoints e o seed restaurar do zero com um comando.

## 1.2 Medição

Durante o desenvolvimento, só testes rápidos. A medição de verdade roda no fim, no Linux. Os comandos estão em [runner/README.md](runner/README.md).

**Igor**
- [x] Scripts k6 de S1, S2 e S5, em modelo aberto
- [x] Runner: subir, restaurar, aquecer, medir, coletar e derrubar
- [x] Fazer o runner retomar de onde parou se uma rodada falhar
- [x] Checagem de consistência: saldo igual à soma das transações e limite respeitado

**Marco**
- [x] Compose com `cpuset`, limites de recursos e Postgres fixo
- [x] Testes de contrato em Hurl, rodando no CI
- [x] Prometheus, Grafana, cAdvisor e postgres_exporter

**Pronto quando:** `make ensaio` passar com o Go em S1, S2 e S5.

## 1.3 APIs

**Igor**
- [x] Go: base do projeto, `/health` e extrato
- [x] Rust, com Axum e SQLx
- [x] Revisar Node e Bun
- [x] Revisar Rust
- [x] Comparar as sete stacks em casos de borda fora dos testes. O id com sinal (`+5`) e a senha com mais de 72 bytes viraram testes de contrato; o resto ficou registrado como fora do contrato na spec

**Marco**
- [x] Go: transações e login
- [x] Node, com Fastify e `pg`
- [x] Bun, com Hono e `Bun.sql`

**Pronto quando:** as quatro stacks passarem no contrato, na consistência e na revisão.

**Ponto de corte:** se uma stack travar, ela vai para a Entrega 2. O mínimo para publicar é Go e mais duas.

## 1.4 Preparar a medição

**Igor**
- [x] `make ensaio` com as quatro stacks
- [x] Corrigir a medição: capacidade com 3 repetições, mesma taxa para todas e S1 em taxa fixa
- [x] Encurtar a medição: 3 rodadas, reprovação longe do SLO sem repetir e aquecimento longo só no primeiro degrau da busca
- [ ] No Linux, fixar a frequência da CPU e manter os processos do sistema fora dos núcleos da API
- [ ] Conferir no Linux o limite de 60% de CPU do k6, com um segundo k6 medindo em paralelo
- [ ] Descobrir por que o Go forma fila no S2 com CPU sobrando (24 mil req/s, no Windows)
- [ ] Validar a medição só com o Go: buscas e rodadas próximas entre si

**Pronto quando:** a medição estiver validada com o Go no Linux. A medição oficial é uma só, para todas as entregas: veja [Medição única](#medição-única).

## 1.5 Publicação

**Igor**
- [x] Metodologia e limitações, em [docs/metodologia.md](docs/metodologia.md)
- [ ] Relatório com os resultados
- [x] README principal em português e inglês (`README.en.md`)
- [ ] Conferir os números do site e do post

**Marco**
- [x] Gráficos: latência × vazão, capacidade e p99 com a dispersão, CPU por requisição e custo relativo, com o tipo de execução. Gerador em `report/`, testado com dados simulados (`make site-simular`)
- [ ] Site no GitHub Pages: publicar `report/site` depois da medição oficial

**Com tudo no ar**
- [ ] Post: resultado da versão reduzida (Marco)
- [ ] Post: o que o v1 errou e como o v2 corrigiu (Igor)

**Termina quando:** site, relatório e dados brutos estiverem públicos. **Aqui o projeto já pode ir para o currículo.**

---

# Entregas futuras

A ordem pode mudar conforme a vontade de vocês e os comentários do público.

Todas as entregas usam os dados da [medição única](#medição-única). Os posts saem depois dos resultados no ar.

## Entrega 2: stacks de mercado

Python e Java nos mesmos cenários S1, S2 e S5.

**Igor**
- [x] Python, com FastAPI e asyncpg
- [x] Java, com Spring Boot, virtual threads e HikariCP
- [ ] Responder comentários e PRs da Entrega 1
- [ ] Atualizar o relatório
- [ ] Post: vale trocar Python ou Java por Go?

**Marco**
- [x] Revisar Python e Java, pela comparação com as outras stacks. Uma segunda leitura do Marco ainda é bem-vinda
- [ ] Atualizar gráficos e site

## Entrega 3: limites

S3 (escrita concorrente), S4 (CPU), S7 (partida e memória) e S8 (saturação). Não exige endpoints novos.

**Igor**
- [x] Scripts k6 de S3, S4 e S8, com suporte no runner
- [ ] Analisar S3, S4 e S8
- [ ] Post: quem cai com elegância na saturação

**Marco**
- [x] Script do S7: partida, RAM ociosa e tamanho da imagem
- [x] Painel de conexões ativas e locks do banco, com a espera por lock
- [ ] Analisar o S7
- [ ] Atualizar gráficos e site
- [ ] Post: partida, memória e serverless

## Entrega 4: streaming de IA

S6: quantas conversas simultâneas cada stack segura com 1 GB. O **LLM falso** é um servidor nosso que devolve um texto pronto, aos poucos, imitando o ritmo de uma IA. Não há IA rodando; quem está sendo avaliada é a API.

**Igor**
- [x] Incluir o streaming na spec e nos testes de contrato
- [x] Endpoint de streaming em Go, Rust e Python
- [x] Suporte ao S6 no runner
- [ ] Analisar o S6

**Marco**
- [x] LLM falso, com atraso fixo entre os pedaços do texto
- [x] Script k6 do S6, medindo o tempo até o 1º token
- [x] Endpoint de streaming em Node, Bun e Java
- [ ] Atualizar gráficos e site
- [ ] Post: quantas conversas cabem em 1 GB?

O endpoint também foi feito na Zig. O k6 não precisou de extensão para SSE: ele lê a conversa inteira, o tempo até o primeiro byte é o do primeiro token, e uma conversa sem o `[DONE]` conta como erro. Antes da medição oficial, `make llm-calibrar` confere no Linux que o k6 e o LLM não limitam o S6.

## Entrega 5: Zig e experimentos

**Igor**
- [x] Zig, com http.zig e pg.zig
- [ ] Post: Zig, onde dói

**Marco**
- [x] Revisar Zig, pela comparação com as outras stacks
- [x] Experimento Express × Fastify × Hono no Node: `impls/node-express` e `impls/node-hono`, medidos no fim, no S1, no S2 e no S5 (`EXPERIMENTOS`, em `runner/medir.py`)
- [ ] Atualizar gráficos e site
- [ ] Artigo em inglês para o dev.to ou o Medium

O pg.zig funcionou: o Zig passa nos mesmos testes de contrato e participa de todos os cenários.

## Roteiro no Linux

Tudo o que dava para fazer no Windows está pronto: as sete stacks, as duas variações do Node, todos os cenários, o site e os testes rápidos. Falta o que só o Linux nativo responde. A ordem importa: cada passo pode mudar a configuração dos seguintes.

1. **Máquina:** instalar Docker, `make`, Python 3 e Git; conferir com `lscpu --extended` se o mapa de [infra/nucleos.env](infra/nucleos.env) bate (CPUs 0 a 15 são os núcleos P em pares de irmãos; 16 a 27, os E). Itens 1.1 e 1.4.
2. **Ambiente:** `sudo cpupower frequency-set -g performance`, processos do sistema fora dos núcleos da API e `make verificar` (spec, runner e contrato das stacks).
3. **Gerador:** `make llm-calibrar` e a conferência do limite de 60% do k6 com um segundo k6 em paralelo (1.4). O p99 do LLM direto deve ficar perto de 1 s.
4. **Teto do k6:** `make ensaio STACKS="go rust" CENARIOS=S2` e uma busca curta do S2 com Rust e Go. Se o k6 chegar ao limite antes delas, a ordem entre as mais rápidas sai indefinida ("≥ valor"). Nesse caso, decidir antes da medição: mais núcleos para o k6 ou aceitar e explicar.
5. **Validação com o Go** (1.4): buscas e rodadas próximas entre si e a fila do S2 com CPU sobrando, que apareceu no Windows.
6. **Ensaio completo:** `make ensaio`, com as sete stacks e o experimento (cerca de 20 min).
7. **Congelar o código**, commitar e rodar `make medir` (cerca de 18h30, pode ser em várias noites com a mesma `PASTA=`).

**O que vigiar nos resultados** (da revisão de justiça dos testes, em 15/12/2026):

- **k6 no teto:** é o risco mais provável. O S2 e o S5 das stacks mais rápidas podem sair marcados como limite do gerador.
- **Postgres com 2 núcleos:** no S3 e no S5, ele pode limitar antes das stacks rápidas. O runner marca, e a regra é dar mais CPU e medir todas de novo.
- **Mesma máquina:** o cpuset separa os núcleos, mas API, k6 e Postgres dividem cache L3 e memória. Vale citar no relatório.
- **S6:** no Windows, o Go a 5 mil conversas ficou com p99 de 1230 ms, acima do SLO de 1,1 s, e o Rust com 1051 ms. Só o Linux diz se isso se repete.
- **Experimento de frameworks:** o Fastify valida e gera o JSON pelos esquemas; Express e Hono, não. O post precisa dizer que compara cada framework do jeito que ele vem.
- **3 repetições:** só diferenças maiores que a faixa entre elas contam.

## Medição única

O código das stacks fica congelado durante a medição. Ela roda uma vez, no Linux nativo, quando todos os cenários estiverem prontos. Mede as sete stacks em todos os cenários e, no fim, o experimento de frameworks do Node. Todas as entregas publicam a partir dela. A estimativa é de 18h30: 16 h das sete stacks e 2h30 do experimento, que podem ser divididas em várias noites.

**Igor**
- [ ] Executar `make medir` e refazer as rodadas inválidas
- [ ] Analisar S5, S3, S4 e S8

**Marco**
- [ ] Conferir se alguma capacidade saiu como "limite do banco". Se sair, dar mais CPU ao Postgres e medir todas de novo
- [ ] Validar cada rodada: CPU do k6, `dropped_iterations`, consistência e dispersão
- [ ] Analisar S1, S2, S6 e S7

## Ideias para depois

Variação do pool de conexões, .NET, Node × Bun × Deno com o mesmo app, Java nativo com GraalVM, ORM × SQL puro, Python sem GIL e custo do gateway.

**Latência de rede até o banco.** Aqui o Postgres está na mesma máquina, sem rede no caminho. Em produção, cada consulta leva de 0,5 a 1 ms de rede, e aí o pool de 20 conexões e o modelo de concorrência de cada stack pesam muito mais. Um experimento com `tc netem` acrescentando latência entre a API e o Postgres deixaria o resultado mais perto da produção. É a lacuna de relevância mais importante que a revisão de 15/12/2026 encontrou.
