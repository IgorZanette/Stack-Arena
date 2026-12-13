# Metodologia e limitações

Como o Stack-Arena mede e até onde os resultados valem.

> **A medição oficial ainda não foi feita.** Este documento descreve a Entrega 1: Go, Rust, Node.js e Bun nos cenários S1, S2 e S5.

## A pergunta

Com os mesmos recursos, qual stack atende mais requisições sem perder qualidade?

"Qualidade" aqui é um SLO, o nível de serviço exigido de todas: **p99 abaixo de 100 ms e menos de 0,1% de erros**. O p99 é o tempo dentro do qual 99% das requisições terminam. Requisições que o gerador de carga não consegue enviar, por falta de cliente livre, também contam como erro.

Cada stack é um conjunto de linguagem, runtime, framework e driver do banco. O resultado vale para o conjunto, não para a linguagem isolada.

## O que é medido

| Cenário | Carga | Resultados |
|---|---|---|
| S1: overhead | `GET /health`, resposta fixa | CPU por requisição e latência |
| S2: leitura | Extrato de uma conta sorteada | Capacidade, latência e CPU por requisição |
| S5: mix | 75% extratos e 25% transações | Capacidade, latência e CPU por requisição |

- **Capacidade** é a maior taxa, em requisições por segundo, que a stack sustenta dentro do SLO. A do S5 é o resultado principal.
- **CPU por requisição** é o tempo de CPU da API dividido pelas requisições atendidas.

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
| Prometheus, Grafana e coletores | Núcleos E |

O runner confere a divisão dos núcleos e o modo de desempenho da CPU, e se recusa a medir se algo estiver errado ou se houver código sem commit.

## Como a carga é gerada

O k6 envia requisições numa **taxa fixa**, mesmo que a API atrase. Com um número fixo de clientes esperando resposta, uma API lenta receberia menos carga, e a demora ficaria escondida.

Cada medição começa com um aquecimento, que é descartado. Ele dá tempo para as conexões abrirem e para o JIT do Node e do Bun otimizar o código.

## Etapas

**1. Busca da capacidade (S2 e S5), 3 vezes por stack.** A taxa sobe até a stack sair do SLO. Depois o intervalo é dividido ao meio até 5% de precisão. Cada taxa tem 20 s de aquecimento e 15 s de medição, e uma reprovação só vale se acontecer duas vezes.

**2. Rodadas na mesma taxa, 5 vezes por stack.** No S2 e no S5, a taxa é 70% da capacidade da stack mais lenta. No S1, são 10 mil req/s. Com todas sob a mesma carga, latência e CPU podem ser comparadas. Cada rodada tem banco restaurado, API reiniciada, 60 s de aquecimento e 60 s de medição.

**3. Conferência dos dados.** Depois de cada rodada do S5, o saldo de cada conta precisa bater com a soma das transações, sem passar do limite. A stack que falhar é desclassificada no cenário.

As stacks se alternam a cada repetição, para que o aquecimento da máquina não favoreça nenhuma.

## Quando um número não vale

- **Gerador no limite:** acima de 60% da CPU dele, o k6 começa a atrasar as próprias medidas. Uma rodada nessa situação é descartada e repetida. Na busca, a taxa é recusada, e a capacidade é publicada como limite do gerador, ou seja, um valor mínimo.
- **Banco no limite:** se o PostgreSQL passar de 80% da CPU dele no ponto em que a stack para, o número não entra na comparação. O banco recebe mais CPU, e todas são medidas de novo.
- **API lenta ou com erros:** é resultado e fica registrado, nunca descartado.

## O que é publicado

Mediana, mínimo, máximo e variação de cada medida, junto com os dados brutos. Eles incluem todas as taxas testadas, as rodadas descartadas, o commit, a máquina e as imagens usadas. Diferenças menores que a variação entre repetições não devem ser lidas como vitória.

## Limitações

### Ambiente
- **Uma máquina só.** Não há latência de rede real, e os componentes dividem a memória e o cache L3, mesmo em núcleos separados.
- **CPU de desktop.** Os 2 núcleos da API são inteiros e rápidos. Na nuvem, 2 vCPUs costumam ser os dois threads de um núcleo só. Por isso, os números absolutos não valem para um servidor na nuvem, e o custo só é comparado entre as stacks, sem valor em reais.
- **HTTP/1.1 sem TLS e sem proxy.** Em produção, os dois costumam existir e têm custo.

### Banco de dados
- **Escritas mais rápidas que em produção.** O commit não espera o disco (`synchronous_commit=off`), e a limpeza automática fica desligada durante a medição.
- **Os dados cabem na memória.** O cenário não mede leitura em disco.
- **Pouca disputa entre transações.** As contas são sorteadas entre 100 mil. A disputa pela mesma conta será medida no S3, na Entrega 3.
- **Um tamanho de pool só.** As 20 conexões são iguais para todas, mas podem não ser o ideal de cada uma.

### Medição
- **O S1 não mostra o máximo de cada stack.** O k6 satura antes das APIs mais rápidas, então o cenário compara eficiência, não capacidade.
- **Rodadas curtas.** Um minuto não revela vazamento de memória nem queda de desempenho ao longo de horas.
- **O banco não é restaurado entre as taxas de uma mesma busca.** No S5, as últimas taxas encontram mais transações gravadas que as primeiras.
- **A CPU por requisição pode estar subestimada.** Parte do trabalho de rede do kernel pode não ser atribuída ao container da API.
- **O limite de 60% do k6 veio de testes no Windows** e ainda precisa ser confirmado no Linux.

### Implementações
- **Uma por stack.** Outro framework, driver ou ajuste pode mudar o resultado. Os ajustes de cada uma estão no README dela.
- **Experiência desigual dos autores.** Ninguém domina todas as stacks no mesmo nível. A revisão cruzada reduz esse efeito, e PRs de especialistas entram na medição seguinte.
- **Resultado com data.** Uma nova versão de runtime ou biblioteca pode mudar a ordem. Se uma versão mudar, todas as stacks do gráfico são medidas de novo.

### O que os resultados não dizem
Desempenho é só um critério. Este projeto não mede produtividade, facilidade de contratação, maturidade do ecossistema nem custo de manutenção.

## Como repetir

Os comandos e o formato dos arquivos estão em [runner/README.md](../runner/README.md). Os motivos de cada escolha estão em [decisoes.md](decisoes.md).
