# Decisões técnicas

O que foi decidido e por quê. Para mudar algo, editem a entrada e registrem o motivo.

## API

### A API usa 2 CPUs lógicas, em núcleos P diferentes
O segundo thread de cada um desses núcleos fica livre. Assim, os 2 vCPUs valem 2 núcleos de verdade, e a medição não varia conforme o que roda no thread vizinho. O mapa está em `infra/nucleos.env`.

### O S5 não tem login
O S5 é 75% leitura e 25% transações. O plano original previa 5% de login, mas o bcrypt de custo 10 leva ~39 ms de CPU: num teste em Go com 2 vCPUs, saíram 51 hashes por segundo. Com 5% de login, o S5 travaria em 51 ÷ 0,05 ≈ 1.000 req/s em qualquer stack, e o resultado principal mediria o bcrypt, o mesmo erro do v1. O S4 mede o login isolado, na Entrega 3.

Alternativas descartadas: reduzir o login para 0,1%, que ainda pesaria no p99, e baixar o custo do bcrypt, que não representa produção.

### O SQL é parte da especificação
Todas as stacks executam os mesmos comandos. Assim, a diferença medida vem do runtime e do driver, não de quem escreveu a melhor consulta.

### Login sem token
Nenhum endpoint exige autenticação, então um token não teria uso. O cenário mede só a verificação da senha.

## Banco de dados

### O banco não impede saldo além do limite
Um banco real teria um `CHECK`. Aqui ele esconderia o erro que queremos detectar: a API que não trata concorrência. A checagem de consistência encontra a falha depois da rodada. Ela foi testada com uma versão errada de propósito (ler, decidir e gravar) e acusou as 20 contas disputadas.

### Seed calculado, sem aleatoriedade
Os valores saem de uma conta sobre o número da conta e da transação. Qualquer pessoa gera exatamente o mesmo banco.

### Restauração por template
O seed fica pronto em `arena_seed`, e cada rodada usa uma cópia. Na máquina de desenvolvimento, criar tudo levou 10 s, e restaurar, 2 s.

### O commit não espera o disco
O Postgres da medição roda com `synchronous_commit=off`, sem autovacuum e sem checkpoint no meio da rodada. Vale igual para todas as stacks e tira do resultado o ruído do disco, que não é o que se compara. Em troca, as escritas ficam mais rápidas que num banco de produção, o que entra nas limitações.

## Medição

### Testes rápidos no desenvolvimento, medição só no fim
Durante o desenvolvimento, basta saber se tudo funciona. A medição completa leva horas, depende do Linux nativo e roda uma vez, com a entrega pronta. `make medir` se recusa a rodar fora dessas condições, para que um número de teste nunca seja publicado.

### O aquecimento fica no mesmo processo do k6
Num teste de 15 mil req/s sem aquecimento, todas as requisições perdidas (cerca de 1.300) estavam no primeiro segundo, quando centenas de conexões abrem juntas. Com uma rampa antes da medição, no mesmo processo, as perdas foram a zero. Só a fase de medição entra no resultado.

### A capacidade é buscada em degraus
O plano previa uma rampa contínua. Em degraus de taxa fixa, cada ponto tem o próprio p99, e os mesmos dados formam a curva de latência por vazão.

### A capacidade é buscada três vezes
Numa busca só, o resultado principal sairia sem dispersão. As repetições partem da capacidade já achada, em passos de 20%, para gastar menos tempo.

### As rodadas usam a mesma taxa para todas as stacks
O desenho anterior media cada stack a 90% da própria capacidade. A vazão saía quase igual nas 5 rodadas, e o p99 não podia ser comparado, porque cada stack atendia uma carga diferente. Agora a taxa é 70% da capacidade da stack mais lenta, e dá para comparar latência, memória e CPU por requisição.

### As stacks se alternam
A cada repetição, outra stack começa. Medir uma stack inteira de cada vez misturaria o resultado com o aquecimento da máquina.

### O S1 não busca a capacidade
O k6 satura antes das APIs mais rápidas. Num diagnóstico com o Rust a 45 mil req/s, ele registrou p99 de 43 ms, enquanto um segundo k6, ao mesmo tempo e na mesma API, registrou 0,3 ms. Por isso o S1 roda a 10 mil req/s, em que o k6 tem folga, e compara a CPU gasta por requisição.

### O gerador e o banco também são vigiados
Acima de 60% da CPU dele, o k6 já atrasa as próprias medidas. Na busca, essa taxa é recusada, e a capacidade sai marcada como limite do gerador. Nas rodadas, o mesmo motivo descarta a medida. A capacidade também sai marcada se o Postgres passar de 80% da CPU dele. O limite de 60% veio de testes no Windows e precisa ser conferido no Linux.

Se o banco for o limite, o número não vai para a comparação: o Postgres recebe mais CPU, e todas as stacks são medidas de novo.

### Compiladas e JIT ficam no mesmo gráfico
A pergunta do projeto é qual stack escolher, e quem escolhe compara Go com Node. Separar em rankings esconderia a resposta. Os gráficos identificam o tipo de execução, para também dar para comparar só as compiladas entre si. O aquecimento de 60 s evita medir o JIT ainda frio; o custo da partida é assunto do S7.

### Requisição perdida conta como erro
Antes, uma única perda reprovava a taxa, uma regra mais dura que o SLO publicado. Agora as perdas entram no limite de 0,1% de erros. O k6 também tem mais clientes simultâneos nas taxas baixas, para uma pausa curta da API não virar perda. Aumentar esse número em todas as taxas piorou a medida: a 30 mil req/s, o p99 do Rust foi de 30 para 153 ms.

### O custo é relativo
Na nuvem, 2 vCPUs costumam ser os dois threads de um núcleo físico. Aqui são dois núcleos inteiros. Um valor em reais sairia otimista, então só se publica a comparação entre as stacks.
