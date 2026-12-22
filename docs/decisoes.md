# Decisões técnicas

As escolhas em vigor e o motivo de cada uma. Quem mudar uma escolha muda a entrada.

## API

**2 CPUs lógicas em núcleos P diferentes.** O segundo thread de cada núcleo fica livre. Assim, 2 vCPUs valem 2 núcleos de verdade, e a medida não varia com o que roda no thread vizinho. O mapa está em `infra/nucleos.env`.

**O SQL faz parte da especificação.** Todas executam os mesmos comandos. A diferença medida vem do runtime e do driver, não de quem escreveu a melhor consulta.

**O S5 não tem login.** O bcrypt de custo 10 leva ~39 ms de CPU. Com 5% de login, qualquer stack travaria perto de 1.000 req/s, e o resultado principal mediria o bcrypt. O S4 mede o login isolado.

**Login sem token.** Nenhum endpoint exige autenticação, então o token não teria uso.

**O S6 repassa os bytes sem interpretar.** O cenário mede conexões longas e espera de I/O. O custo do JSON já aparece no S2 e no S5.

**O status do S6 sai depois do LLM.** O LLM falso manda os cabeçalhos junto com o primeiro evento, e a API só responde depois disso. Assim, o tempo até o primeiro byte é o do primeiro token, e ainda dá para responder 500 se o LLM falhar.

**Na Zig, cada conversa do S6 tem uma thread.** As rotas do http.zig rodam num pool de 32 threads, que conversas de 1 s esgotariam. O S6 mede justamente o custo desse modelo.

## Banco de dados

**O banco não impede saldo além do limite.** Um `CHECK` esconderia o erro que queremos detectar: a API que não trata concorrência. A checagem de consistência o encontra depois da rodada. Uma versão errada de propósito foi acusada nas 20 contas disputadas.

**Seed calculado, sem aleatoriedade.** Qualquer pessoa gera exatamente o mesmo banco.

**Restauração por template.** O seed fica pronto em `arena_seed`, e cada rodada usa uma cópia, em cerca de 2 s.

**O commit não espera o disco.** O Postgres roda com `synchronous_commit=off`, sem autovacuum e sem checkpoint no meio da rodada. Isso tira o ruído do disco, igual para todas, e deixa as escritas mais rápidas que em produção.

## Medição

**Uma medição só.** Sete stacks, todos os cenários e os experimentos são medidos juntos, com o código congelado. Números de medições diferentes nunca se misturam. `make medir` recusa rodar fora do Linux nativo ou com alterações sem commit, para que um teste nunca seja publicado como resultado.

**A capacidade é buscada em degraus, três vezes.** Cada taxa fixa tem o próprio p99, e os mesmos dados formam a curva de latência. As repetições partem da capacidade já achada e dão a dispersão do resultado principal.

**Só o primeiro degrau aquece longo.** São 30 s para o JIT ainda frio. Depois a API já está quente, e 10 s bastam para o k6 abrir as conexões.

**O aquecimento fica no mesmo processo do k6.** Sem ele, centenas de conexões abrem juntas no primeiro segundo e se perdem requisições. Só a fase de medição entra no resultado.

**Reprovação longe do SLO não se repete.** Perto do limite, ela pode ser um soluço da máquina, e a taxa é testada de novo. Com p99 três vezes acima do SLO, 1% de falhas ou o k6 saturado, a resposta seria a mesma.

**As rodadas usam a mesma taxa para todas.** Só sob a mesma carga dá para comparar latência, memória e CPU por requisição. A taxa é 70% da capacidade da stack mais lenta.

**Há uma segunda taxa, sem a mais lenta.** Na taxa de todas, as stacks rápidas trabalham quase ociosas. Por isso, com mais de duas stacks, o runner refaz as rodadas a 70% da segunda mais lenta de cada cenário.

**As stacks se alternam.** A cada repetição, outra começa. Medir uma stack inteira por vez misturaria o resultado com o aquecimento da máquina.

**Requisição perdida conta como erro**, dentro do limite de 0,1%. O k6 tem mais clientes nas taxas baixas, para uma pausa curta da API não virar perda. Aumentá-los em todas as taxas piora a própria medida.

**Gerador e banco são vigiados.** Acima de 60% da CPU dele, o k6 atrasa as próprias medidas: a taxa é recusada e a capacidade sai como limite do gerador. Com o Postgres acima de 80%, o número não entra na comparação: ele recebe mais CPU, e todas são medidas de novo.

**Compiladas, JIT e interpretada no mesmo gráfico.** Quem escolhe uma stack compara Go com Node. O tipo de execução aparece junto do nome.

**O custo é relativo.** Na nuvem, 2 vCPUs costumam ser os dois threads de um núcleo. Aqui são dois núcleos inteiros, e um valor em reais sairia otimista.

### Por cenário

**S1 em taxa fixa.** O k6 satura antes das APIs mais rápidas. A 10 mil req/s ele tem folga, e a comparação é pela CPU gasta por requisição.

**S3 com 100 contas.** No S5, duas transações quase nunca caem na mesma conta. Com 100, várias esperam o mesmo lock, e a conferência dos saldos mostra se alguma se perdeu. A espera vem de uma consulta própria, em `infra/observabilidade/postgres-consultas.yaml`, porque o postgres_exporter não separa quem trabalha de quem espera.

**S4 com p99 de 500 ms.** Com 100 ms, uma fila de três logins já reprovaria a taxa, e o cenário mediria o escalonador.

**S6 com p99 de 1,1 s para a conversa inteira.** A conversa ideal dura 1 s, e a folga é a mesma de 100 ms. O tempo até o primeiro token é publicado, mas não reprova: num chat, o que incomoda é o texto parar no meio. Conversa sem `[DONE]` conta como erro.

**LLM falso com 20 eventos em 1 s, em núcleos E.** Com 50 eventos, o próprio k6 limitaria o cenário perto de 5 mil conversas; com 20, chega perto de 10 mil. O LLM é vigiado como o k6.

**S7 medido de fora do container.** Vai do início do processo, segundo o Docker, até a primeira resposta do `/health`, incluindo abrir as 20 conexões. A RAM ociosa é a média de 5 s, depois de 10 s sem carga.

**S8 relativo à própria stack.** A pergunta é o que cada uma faz com mais do que aguenta: 150% da capacidade dela no S5 por 60 s, e 50% na recuperação. O k6 desiste depois de 5 s, como um cliente real. Cair, errar ou ficar lenta é resultado.

## Experimentos

**Cada um muda uma coisa só.** As variações são medidas no fim, na mesma bancada, e comparadas só entre si. A stack de base é medida de novo ao lado delas, para não comparar horas diferentes.

**Express × Fastify × Hono.** As três versões dividem Node, `pg`, bcrypt, SQL, pool e processos. O S1 mostra o custo do framework sem banco; o S2 e o S5, quanto ele pesa com banco.

**Cada framework do jeito dele.** O Fastify valida e gera o JSON pelos próprios esquemas. Express e Hono usam uma validação escrita à mão (`impls/node-variacoes/validacao.ts`) e `JSON.stringify`. A diferença faz parte do que se mede. O ETag do Express fica desligado: nenhuma outra stack calcula hash da resposta.

**JVM × Java nativa.** O mesmo código vira binário com o GraalVM Community. Partida e memória (S7) devem melhorar; sem JIT, a vazão (S1 e S5) pode cair. A versão Community só tem o coletor Serial, mas é a que qualquer um pode usar.

**Banco a 1 ms.** Na medição principal, o banco está na mesma máquina. Em produção, costuma estar em outra, e a conexão fica presa enquanto a transação espera a rede. O atraso entra com `tc netem`, só no caminho da API para o Postgres, e é conferido com `ping` a cada API nova. Aqui a base não é medida de novo: o efeito esperado é muito maior que a variação entre horas.
