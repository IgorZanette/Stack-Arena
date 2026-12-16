# Metodologia e limitações

Como o Stack-Arena mede e até onde os resultados valem.

> **A medição oficial ainda não foi feita.** Ela será uma só, com as sete stacks, e cada entrega publica uma parte dela. Este documento descreve todos os cenários.

## A pergunta

Com os mesmos recursos, qual stack atende mais requisições sem perder qualidade?

"Qualidade" aqui é um SLO, o nível de serviço exigido de todas: **p99 abaixo de 100 ms e menos de 0,1% de erros**. As exceções são o login (S4), com p99 abaixo de 500 ms, e o streaming (S6), em que a conversa inteira precisa terminar em até 1,1 s. O p99 é o tempo dentro do qual 99% das requisições terminam. Requisições que o gerador de carga não consegue enviar, por falta de cliente livre, também contam como erro.

Cada stack é um conjunto de linguagem, runtime, framework e driver do banco. O resultado vale para o conjunto, não para a linguagem isolada.

## O que é medido

| Cenário | Carga | Resultados |
|---|---|---|
| S1: overhead | `GET /health`, resposta fixa | CPU por requisição e latência |
| S2: leitura | Extrato de uma conta sorteada | Capacidade, latência e CPU por requisição |
| S3: escrita concorrente | Transações em 100 contas disputadas | Capacidade, latência, espera por lock e consistência dos saldos |
| S4: CPU | Login com bcrypt de custo 10 | Logins por segundo e latência |
| S5: mix | 75% extratos e 25% transações | Capacidade, latência e CPU por requisição |
| S6: streaming de IA | Conversas de 1 s, repassadas de um LLM falso | Conversas simultâneas, tempo até o 1º token e memória |
| S7: partida | Nenhuma | Tempo até a 1ª resposta, RAM ociosa e tamanho da imagem |
| S8: saturação | O mix do S5 a 150% da capacidade da stack | Vazão útil na sobrecarga, se a API sobrevive e o tempo para voltar ao SLO |

- **Capacidade** é a maior taxa, em requisições por segundo, que a stack sustenta dentro do SLO. A do S5 é o resultado principal. No S6, como cada conversa dura 1 s, a capacidade em conversas por segundo é também o número de conversas simultâneas.
- **CPU por requisição** é o tempo de CPU da API dividido pelas requisições atendidas.
- **Latência** é publicada em p50, p90, p99, p99,9 e máximo. O SLO usa o p99; os outros mostram a cauda.
- **Linha do tempo:** nas rodadas, o p99, a vazão e os erros a cada 5 s, desde a partida da API. Mostra o aquecimento do JIT e pausas de GC, que a média de 60 s esconde.
- **Tamanho do código:** linhas da API sem testes, comentários e linhas em branco, e as dependências diretas de produção. Não é nota de qualidade: mostra quanto código cada stack pede para o mesmo contrato.

## Condições iguais

Todas as APIs cumprem o mesmo contrato, passam nos mesmos testes e executam o mesmo SQL, sem ORM. Cada uma recebe 2 CPUs, 1 GB de RAM e 20 conexões com o banco. A lista completa, com as versões, está em [equidade.md](equidade.md).

Antes de ser medida, cada stack passa por testes de contrato, de concorrência e de consistência dos dados.

## Ambiente

Tudo roda numa máquina só, um Intel i7-14700KF com Linux nativo. Cada componente fica em núcleos próprios:

| Componente | CPU |
|---|---|
| API | 2 núcleos P, um thread em cada; o outro thread fica livre |
| PostgreSQL | 2 núcleos P, 4 threads |
| k6, o gerador de carga | 3 núcleos P, 6 threads |
| LLM falso do S6 | 8 núcleos E |
| Prometheus, Grafana e coletores | 4 núcleos E |

O runner confere a divisão dos núcleos e o modo de desempenho da CPU, e se recusa a medir se algo estiver errado ou se houver código sem commit.

## Como a carga é gerada

O k6 envia requisições numa **taxa fixa**, mesmo que a API atrase. Com um número fixo de clientes esperando resposta, uma API lenta receberia menos carga, e a demora ficaria escondida.

Cada medição começa com um aquecimento, que é descartado. Ele dá tempo para as conexões abrirem e para o JIT do Node e do Bun otimizar o código.

## Etapas

**1. Busca da capacidade (S2 a S6), 3 vezes por stack.** A taxa sobe até a stack sair do SLO. Depois o intervalo é dividido ao meio até 5% de precisão. Cada taxa tem 10 s de aquecimento e 15 s de medição; a primeira, com a API recém-iniciada, tem 30 s. Uma reprovação perto do limite só vale se acontecer duas vezes; muito acima do SLO, vale na primeira. A segunda e a terceira busca partem da capacidade da anterior, em passos de 10%.

**2. Rodadas na mesma taxa, 3 vezes por stack.** Do S2 ao S6, a taxa é 70% da capacidade da stack mais lenta do grupo comparado: todas as sete, ou as quatro da Entrega 1, que têm uma taxa própria. No S1, são 10 mil req/s. Com todas sob a mesma carga, latência e CPU podem ser comparadas. Cada rodada tem banco restaurado, API reiniciada, 60 s de aquecimento e 60 s de medição.

**3. Conferência dos dados.** Depois de cada rodada do S3, do S5 e do S8, o saldo de cada conta precisa bater com a soma das transações, sem passar do limite. A stack que falhar é desclassificada no cenário.

**Saturação (S8), 3 rodadas por stack.** Depois de 60 s de aquecimento a 50% da capacidade da stack no S5, a taxa sobe para 150% por 60 s e volta a 50% por mais 60 s. A volta é medida em janelas de 5 s, e o tempo de recuperação é o fim da última janela fora do SLO. O k6 desiste de uma requisição depois de 5 s.

**Partida (S7), 3 vezes por stack.** A API é recriada sem carga. Mede-se o tempo do início do processo até a primeira resposta do `/health` e, 10 s depois, a RAM ociosa. O tamanho é o da imagem descompactada.

As stacks se alternam a cada repetição, para que o aquecimento da máquina não favoreça nenhuma.

**Experimentos, depois de tudo.** Cada um muda uma coisa só e é medido nas mesmas etapas, com taxa comum própria. Os resultados ficam à parte e não entram no gráfico das sete.

- **Express × Fastify × Hono:** o mesmo Node com três frameworks, no S1, no S2 e no S5.
- **Java na JVM × Java nativo:** o mesmo código, compilado para um binário com o GraalVM, no S1, no S5 e no S7.
- **Banco remoto:** as sete stacks no S5, com 1 ms a mais em cada pacote da API para o banco, aplicado com `tc netem` e conferido com `ping` a cada API nova.

Nos dois primeiros, a stack de base é medida de novo ao lado das variações. O do banco remoto é comparado com a medição principal.

## Quando um número não vale

- **Gerador no limite:** acima de 60% da CPU dele, o k6 começa a atrasar as próprias medidas. No S6, o LLM falso é vigiado da mesma forma. Uma rodada nessa situação é descartada e repetida. No S8, uma stack cuja capacidade no S5 já foi o limite do gerador não é medida. Na busca, a taxa é recusada, e a capacidade é publicada como limite do gerador, ou seja, um valor mínimo.
- **Banco no limite:** se o PostgreSQL passar de 80% da CPU dele no ponto em que a stack para, o número não entra na comparação. O banco recebe mais CPU, e todas são medidas de novo.
- **API lenta ou com erros:** é resultado e fica registrado, nunca descartado.

## O que é publicado

Mediana, mínimo, máximo e variação de cada medida, junto com os dados brutos. Eles incluem todas as taxas testadas, as rodadas descartadas, o commit, a máquina, as imagens usadas e as datas de início e fim. Diferenças menores que a variação entre repetições não devem ser lidas como vitória.

O resultado vale para as versões daquele mês. O site mostra a data no topo, numa ficha e em cada gráfico, e avisa quando a medição tem mais de 12 meses.

## Limitações

### Ambiente
- **Uma máquina só.** Não há latência de rede real, e os componentes dividem a memória e o cache L3, mesmo em núcleos separados. O experimento do banco remoto acrescenta 1 ms fixo até o banco, sem a variação nem a perda de pacotes de uma rede de verdade.
- **CPU de desktop.** Os 2 núcleos da API são inteiros e rápidos. Na nuvem, 2 vCPUs costumam ser os dois threads de um núcleo só. Por isso, os números absolutos não valem para um servidor na nuvem, e o custo só é comparado entre as stacks, sem valor em reais.
- **HTTP/1.1 sem TLS e sem proxy.** Em produção, os dois costumam existir e têm custo.

### Banco de dados
- **Escritas mais rápidas que em produção.** O commit não espera o disco (`synchronous_commit=off`), e a limpeza automática fica desligada durante a medição.
- **Os dados cabem na memória.** O cenário não mede leitura em disco.
- **Pouca disputa entre transações no S5.** As contas são sorteadas entre 100 mil. A disputa pela mesma conta é o assunto do S3.
- **Um tamanho de pool só.** As 20 conexões são iguais para todas, mas podem não ser o ideal de cada uma.

### Medição
- **O S1 não mostra o máximo de cada stack.** O k6 satura antes das APIs mais rápidas, então o cenário compara eficiência, não capacidade.
- **Rodadas curtas.** Um minuto não revela vazamento de memória nem queda de desempenho ao longo de horas.
- **O banco não é restaurado entre as taxas de uma mesma busca.** No S5, as últimas taxas encontram mais transações gravadas que as primeiras.
- **A CPU por requisição pode estar subestimada.** Parte do trabalho de rede do kernel pode não ser atribuída ao container da API.
- **O limite de 60% do k6 veio de testes no Windows** e ainda precisa ser confirmado no Linux.
- **A partida não inclui criar o container.** O S7 conta a partir do início do processo. O tempo que o Docker leva para criar o container depende dele, não da stack.
- **O S6 não passa de ~10 mil conversas.** Cada conversa prende um cliente do k6, e acima disso ele satura. Uma stack que chegue lá aparece com a capacidade marcada como limite do gerador, um valor mínimo.
- **O LLM falso é previsível demais.** Um LLM real varia o ritmo e o tamanho das respostas. Aqui, toda conversa dura 1 s e tem o mesmo texto.
- **A saturação depende de um timeout.** No S8, o k6 desiste depois de 5 s. Com outro limite, a vazão útil e o tempo de recuperação mudariam.

### Implementações
- **Uma por stack.** Outro framework, driver ou ajuste pode mudar o resultado. Os ajustes de cada uma estão no README dela. Só o Node tem a troca de framework medida, e só a Java a troca de compilação, nos experimentos.
- **Experiência desigual dos autores.** Ninguém domina todas as stacks no mesmo nível. A revisão cruzada reduz esse efeito, e PRs de especialistas entram na medição seguinte.
- **Resultado com data.** Uma nova versão de runtime ou biblioteca pode mudar a ordem. Se uma versão mudar, todas as stacks do gráfico são medidas de novo.

### O que os resultados não dizem
Desempenho é só um critério. Este projeto não mede produtividade, facilidade de contratação, maturidade do ecossistema nem custo de manutenção.

## Como repetir

Os comandos e o formato dos arquivos estão em [runner/README.md](../runner/README.md). Os motivos de cada escolha estão em [decisoes.md](decisoes.md).
