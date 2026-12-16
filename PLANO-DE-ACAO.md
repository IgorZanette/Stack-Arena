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
| 5. Zig e experimentos | Zig; frameworks no Node, Java nativo e banco remoto |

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
  - [x] Workflow `.github/workflows/site.yml`: publica a medição terminada mais recente a cada push em `results/`
  - [ ] Ativar o Pages no repositório: Settings → Pages → Source em "GitHub Actions" (Igor, dono do repositório)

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
- [x] Experimento Java na JVM × Java nativo: `impls/java-nativo`, o mesmo código compilado com o GraalVM, no S1, no S5 e no S7
- [x] Experimento banco remoto: as sete stacks no S5 com 1 ms até o Postgres, por `tc netem` (`infra/rede`), com o RTT conferido a cada API nova
- [ ] Post: Zig, onde dói

**Marco**
- [x] Revisar Zig, pela comparação com as outras stacks
- [x] Experimento Express × Fastify × Hono no Node: `impls/node-express` e `impls/node-hono`, medidos no fim, no S1, no S2 e no S5 (`EXPERIMENTOS`, em `runner/medir.py`)
- [ ] Atualizar gráficos e site
- [ ] Artigo em inglês para o dev.to ou o Medium

O pg.zig funcionou: o Zig passa nos mesmos testes de contrato e participa de todos os cenários.

## Roteiro no Linux

Tudo o que dava para fazer no Windows está pronto: as sete stacks, as variações do Node e a Java nativa, todos os cenários, o site e os testes rápidos. Falta o que só o Linux nativo responde. A ordem importa: cada passo pode mudar a configuração dos seguintes.

1. **Máquina:** instalar Docker, `make`, Python 3 e Git; conferir com `lscpu --extended` se o mapa de [infra/nucleos.env](infra/nucleos.env) bate (CPUs 0 a 15 são os núcleos P em pares de irmãos; 16 a 27, os E). Conferir também o módulo do `tc netem`, usado pelo experimento do banco remoto: `sudo modprobe sch_netem`. Itens 1.1 e 1.4.
2. **Ambiente:** `sudo cpupower frequency-set -g performance`, processos do sistema fora dos núcleos da API e `make verificar` (spec, runner e contrato das stacks).
3. **Gerador:** `make llm-calibrar` e a conferência do limite de 60% do k6 com um segundo k6 em paralelo (1.4). O p99 do LLM direto deve ficar perto de 1 s.
4. **Teto do k6:** `make ensaio STACKS="go rust" CENARIOS=S2` e uma busca curta do S2 com Rust e Go. Se o k6 chegar ao limite antes delas, a ordem entre as mais rápidas sai indefinida ("≥ valor"). Nesse caso, decidir antes da medição: mais núcleos para o k6 ou aceitar e explicar.
5. **Validação com o Go** (1.4): buscas e rodadas próximas entre si e a fila do S2 com CPU sobrando, que apareceu no Windows.
6. **Ensaio completo:** `make ensaio`, com as sete stacks e os três experimentos (cerca de 25 min). O build da Java nativa leva uns 3 minutos e pede alguns GB de memória.
7. **Congelar o código**, commitar e rodar `make medir` (cerca de 21h30, pode ser em várias noites com a mesma `PASTA=`).

**O que vigiar nos resultados** (da revisão de justiça dos testes, em 15/12/2026):

- **k6 no teto:** é o risco mais provável. O S2 e o S5 das stacks mais rápidas podem sair marcados como limite do gerador.
- **Postgres com 2 núcleos:** no S3 e no S5, ele pode limitar antes das stacks rápidas. O runner marca, e a regra é dar mais CPU e medir todas de novo.
- **Mesma máquina:** o cpuset separa os núcleos, mas API, k6 e Postgres dividem cache L3 e memória. Vale citar no relatório.
- **S6:** no Windows, o Go a 5 mil conversas ficou com p99 de 1230 ms, acima do SLO de 1,1 s, e o Rust com 1051 ms. Só o Linux diz se isso se repete.
- **Experimento de frameworks:** o Fastify valida e gera o JSON pelos esquemas; Express e Hono, não. O post precisa dizer que compara cada framework do jeito que ele vem.
- **Java nativa:** o GraalVM Community só tem o coletor Serial. Se a capacidade ficar bem abaixo da JVM, o post precisa dizer isso.
- **Banco remoto:** o RTT medido fica no resumo de cada stack e deve ficar perto de 1,1 ms. Com o banco longe, a diferença entre as stacks pode encolher: isso é resultado, não falha.
- **3 repetições:** só diferenças maiores que a faixa entre elas contam.

## Medição única

O código das stacks fica congelado durante a medição. Ela roda uma vez, no Linux nativo, quando todos os cenários estiverem prontos. Mede as sete stacks em todos os cenários e, no fim, os três experimentos. Todas as entregas publicam a partir dela. A estimativa é de 21h30: 16 h das sete stacks e 5h30 dos experimentos, que podem ser divididas em várias noites.

**Igor**
- [ ] Executar `make medir` e refazer as rodadas inválidas
- [ ] Analisar S5, S3, S4 e S8

**Marco**
- [ ] Conferir se alguma capacidade saiu como "limite do banco". Se sair, dar mais CPU ao Postgres e medir todas de novo
- [ ] Validar cada rodada: CPU do k6, `dropped_iterations`, consistência e dispersão
- [ ] Analisar S1, S2, S6 e S7

## Site, apresentação e divulgação

O Stack Arena vai para o portfólio e para uma série de posts no LinkedIn. Quem abre o site precisa entender em poucos segundos do que se trata, achar a resposta para a própria dúvida e confiar no número. Revisão de 15/12/2026.

### Diagnóstico da versão anterior

- A página não tinha identidade: sem marca, com cara de relatório genérico, e não dizia logo no topo o que estava sendo comparado.
- Gráficos em quatro colunas ficavam estreitos demais, com rótulos sobrepostos.
- A animação passava rápido, sem explicar o que cada parte fazia.
- Faltavam respostas para perguntas comuns: aquecimento do JIT, latência de cauda, quanto código cada stack pede.

### O que foi feito

- **Marca:** um patch de missão com uma pilha de três camadas em órbita, nas cores do avatar do Igor (roxo lavanda e ciano). Está no site e em `docs/img`: `marca.png`, `banner.png` (topo do README), `capa.png` (compartilhamento), as duas últimas também em inglês. `make marca` gera tudo a partir de `docs/img/fonte/marca.html`.
- **Visual:** tema escuro por padrão, com tema claro no botão. Fontes IBM Plex Sans (texto e títulos) e IBM Plex Mono (números e rótulos); a palavra STACK ARENA fica em Unbounded, com degradê no ARENA. Todas embutidas no HTML, com licença OFL em `report/fontes`. Cada stack tem a cor da própria linguagem e sempre aparece com o nome ou o selo ao lado: sete cores não se distinguem só pela cor, principalmente para quem tem daltonismo.
- **Estrutura do site**, na ordem em que as dúvidas aparecem: a pergunta no topo, com a data da medição e as sete stacks em órbita da marca; logo abaixo, a ficha da medição; quatro destaques calculados dos dados; um cartão por competidor (versão, bibliotecas, modelo de execução); o placar geral em mapa de calor; a animação da bancada; e as seções 01 Capacidade, 02 Mesma carga, 03 Sobrecarga, 04 Partida, 05 Código e 06 Experimentos. No fim, as regras e "o que estes números não dizem".
- **Gráficos:** barras horizontais ordenadas, com a faixa das 3 repetições e a marca "≈ 1º" quando a faixa encosta na da líder; gráficos lado a lado, em duas ou três colunas; "máquinas para 100 mil req/s" em unidades; a cauda (p50, p99, p99,9) em escala log; linhas com uma stack em destaque e as outras em cinza; dispersões com o canto bom marcado. Todo gráfico tem a tabela com os números, dica ao passar o mouse e o selo "simulado" enquanto os dados forem inventados.
- **Animação:** 7 passos em 115 s, com o terminal do runner, a fase (aquecendo, medindo) com cronômetro, a API na cor da stack e um painel por passo: a busca binária estreitando o intervalo, as rodadas alternadas, a conferência dos saldos, a fila da sobrecarga e a partida.
- **Compartilhamento:** o site tem as etiquetas Open Graph apontando para `docs/img/capa.png`, para o link sair com imagem no LinkedIn.

### Revisão para um visual mais profissional

A primeira versão chamava atenção, mas parecia pouco séria para um benchmark: fundo de estrelas, títulos em Unbounded, texto com degradê e brilho.

- **Fontes:** IBM Plex Sans e IBM Plex Mono no site, no banner, na capa e no GIF. Só a palavra STACK ARENA continua em Unbounded, com o degradê de ciano para roxo: ela é a marca.
- **Superfícies neutras:** sem estrelas, degradês e brilhos; cantos de 12 px nos cartões e 8 px nos botões. O roxo da marca fica no que é interativo ou selecionado, e as cores das linguagens, nos dados.
- **A data da medição em destaque**, porque o resultado envelhece: runtimes e bibliotecas ganham versões novas todo ano. O topo mostra o mês da medição; a ficha logo abaixo da abertura diz o período, a máquina, o sistema, os limites de cada API, a carga, o critério, as repetições e o commit; o rodapé repete. Cada gráfico leva no canto "Stack Arena · medição de jan. de 2027", para um print não circular sem data. Depois de 12 meses, a data fica âmbar com a idade ("há 2 anos") e um aviso pede para rodar de novo antes de decidir.
- **O runner grava o fim** da medição no `metadata.json`, além do início: com várias noites, o site mostra o período.

### O que as pessoas querem saber, e onde o site responde

| Pergunta | Onde |
|---|---|
| Qual aguenta mais? | Destaques, placar e 01 Capacidade |
| Quanto custa rodar? | CPU por requisição e máquinas para 100 mil req/s |
| Quanta memória? | Memória no pico (02) e memória parada (04) |
| Serve para serverless? | 04 Partida: tempo até a 1ª resposta × memória, e o tamanho da imagem |
| Java e Node não precisam aquecer? | Linha do tempo (02): o p99 a cada 5 s desde a partida |
| E os piores casos? | A cauda (02): p99,9 e máximo |
| O que acontece quando passa do limite? | 03 Sobrecarga: quanto entrega a 150% e o tempo para voltar |
| Vale o código a mais? | 05 Código: linhas × capacidade e dependências |
| O framework pesa mais que a linguagem? | 06 Experimentos: Express × Fastify × Hono |
| O Java nativo resolve a partida e a memória? | 06 Experimentos: JVM × nativo |
| E com o banco em outra máquina? | 06 Experimentos: banco a 1 ms, com a fração da capacidade que sobra |
| Foi justo? | Regras, empates marcados, dados brutos e limitações |

É atrativo: comparação de linguagens gera discussão, e cada stack tem torcida. O risco é a crítica de "benchmark de brinquedo". O que protege é o que já existe: mesmo contrato para todas, código aberto, dados brutos, empates marcados e as limitações escritas. Nos posts, "nestas condições" vale mais que "X é melhor".

### Métricas novas, na mesma medição

Entram sem aumentar o tempo da medição oficial:

- **Linha do tempo:** nas rodadas, o k6 marca cada requisição com a janela de 5 s em que ela saiu, e o resumo guarda vazão, erros, p50 e p99 de cada janela. Mostra o JIT aquecendo e pausas de GC.
- **Cauda:** p90, p99,9 e máximo, que o k6 já calculava, agora no resumo.
- **Tamanho do código:** linhas sem testes, comentários e linhas em branco, e as dependências diretas de produção, guardados no `metadata.json` da medição. `make codigo` mostra a tabela.
- **No site, a partir do que já é medido:** máquinas para 100 mil req/s e a fração da própria capacidade entregue na sobrecarga.

### Testes que ficaram de fora

Cada um acrescenta horas à medição única. As estimativas usam cerca de 17 min por stack e cenário, como no experimento de frameworks. Os dois primeiros entraram como experimentos e levaram a medição de 18h30 para 21h30.

| Teste | Pergunta que responde | Custo | Recomendação |
|---|---|---|---|
| Latência de rede até o banco (`tc netem`, 1 ms só no caminho API → Postgres) | E com o banco em outra máquina, como em produção? | ~2 h (S5, 7 stacks) e um container auxiliar com `tc` na rede da API | **Feito:** experimento `banco-remoto` |
| Java nativo (GraalVM) | O Java resolve a partida e a memória? | ~1 h (S1, S5 e S7) e o build nativo do Spring | **Feito:** experimento `java-nativo` |
| Limite de memória (256 MB) | Quem cai com pouca RAM? | ~1 h (só rodadas na taxa comum do S5) | Bom post; opcional |
| 1 e 4 vCPUs | Com mais núcleos, a ordem muda? | ~4 h (S5) e um novo mapa de núcleos: 4 núcleos para a API tiram núcleos do Postgres | Depois, numa segunda medição |
| Node × Bun × Deno com o mesmo app | O runtime pesa mais que o framework? | ~1 h e uma stack nova | Depois |
| Custo em dinheiro por milhão de requisições | Quanto isso custa na nuvem? | Nenhum: conta com o CPU por requisição e um preço de referência datado | No site, com a fonte do preço |
| Energia por requisição | Qual gasta menos energia? | Pouco, mas o RAPL mede o processador inteiro, não o container | Não fazer: o número não seria só da API |

### Série no LinkedIn

Um número forte por post, sempre com a condição ("2 vCPUs, mesmo contrato") e o empate quando houver. Imagem ou documento nativo no post, link do site no primeiro comentário, e resposta aos comentários na primeira hora.

1. **Antes dos resultados:** "Escrevemos a mesma API sete vezes". GIF da bancada e uma enquete: qual você acha que aguenta mais?
2. **Entrega 1:** carrossel (PDF, 1080 × 1350) com a pergunta, as regras, o placar, a surpresa, máquinas para 100 mil req/s e as limitações.
3. **Python e Java × Go:** o custo de cada escolha, em máquinas.
4. **Sobrecarga:** quem cai com elegância.
5. **Partida e memória:** serverless e autoscaling, com o Java nativo ao lado da JVM.
6. **Streaming de IA:** quantas conversas cabem em 1 GB.
7. **Zig e o experimento de frameworks:** o framework pesa mais que a linguagem?
8. **Banco em outra máquina:** com 1 ms de rede, a diferença entre as stacks continua?
9. **Bastidores:** o que o v1 errou e como o v2 corrigiu.

### A fazer

- [ ] Depois da medição: `make site PASTA=...` e conferir os textos automáticos dos destaques com os dados reais
- [ ] Publicar o site no GitHub Pages e conferir a imagem do link no LinkedIn
- [ ] No GitHub, em Settings → Social preview, subir `docs/img/capa.png`
- [x] Regerar `docs/img/arquitetura.gif` com a marca nova
- [ ] Gerar o carrossel de cada entrega a partir dos resultados
- [x] Decidir quais testes de fora entram: latência até o banco e Java nativo viraram experimentos; os outros ficam para depois

## Ideias para depois

Variação do pool de conexões, .NET, ORM × SQL puro, Python sem GIL e custo do gateway. O banco remoto com outros atrasos, como 0,3 ms e 3 ms, mostraria a curva em vez de um ponto. Os testes com custo estimado estão em [Testes que ficaram de fora](#testes-que-ficaram-de-fora).
