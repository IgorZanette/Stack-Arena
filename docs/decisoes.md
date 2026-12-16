# Decisões técnicas

O que foi decidido e por quê. Para mudar algo, editem a entrada e registrem o motivo.

## API

### A API usa 2 CPUs lógicas, em núcleos P diferentes
O segundo thread de cada um desses núcleos fica livre. Assim, os 2 vCPUs valem 2 núcleos de verdade, e a medição não varia conforme o que roda no thread vizinho. O mapa está em `infra/nucleos.env`.

### O S5 não tem login
O S5 é 75% leitura e 25% transações. O plano original previa 5% de login, mas o bcrypt de custo 10 leva ~39 ms de CPU: num teste em Go com 2 vCPUs, saíram 51 hashes por segundo. Com 5% de login, o S5 travaria em 51 ÷ 0,05 ≈ 1.000 req/s em qualquer stack, e o resultado principal mediria o bcrypt, o mesmo erro do v1. O S4 mede o login isolado.

Alternativas descartadas: reduzir o login para 0,1%, que ainda pesaria no p99, e baixar o custo do bcrypt, que não representa produção.

### O SQL é parte da especificação
Todas as stacks executam os mesmos comandos. Assim, a diferença medida vem do runtime e do driver, não de quem escreveu a melhor consulta.

### Login sem token
Nenhum endpoint exige autenticação, então um token não teria uso. O cenário mede só a verificação da senha.

### O S6 repassa os bytes sem interpretar
A API devolve o corpo do LLM como chegou, pedaço por pedaço. O S6 quer medir conexões longas e espera de I/O; ler e reescrever JSON já é medido no S2 e no S5, e mudaria o trabalho conforme o jeito de cada stack fazer o parse.

### O status do S6 sai depois do LLM
A API só responde depois que o LLM responde, e o LLM falso só manda os cabeçalhos junto com o primeiro evento. Assim, o tempo até o primeiro byte, que o k6 mede, é o tempo até o primeiro token, e uma API não parece mais rápida por mandar os cabeçalhos antes de chamar o LLM. Também é o que permite responder 500 se o LLM falhar.

### O SLO do S6 é a conversa inteira
Uma conversa ideal dura 1 s, o ritmo do LLM falso. O S6 aceita p99 de até 1,1 s, os mesmos 100 ms de folga do SLO dos outros cenários. O tempo até o primeiro token é publicado, mas não reprova: num chat, o que o usuário sente é o texto parar no meio.

Uma conversa que termina sem o `[DONE]` conta como erro, mesmo com status 200.

### O LLM falso manda 20 eventos em 1 s
A primeira versão mandava 50, um a cada 20 ms. Num teste, o k6 sozinho contra o LLM gastou 57% da CPU dele a 5 mil conversas, e o S6 não passaria disso. Com 20 eventos, um a cada 50 ms, a conversa continua durando 1 s, e muitos provedores já mandam vários tokens por evento. No mesmo teste, o k6 passou a sustentar 5 mil conversas com 33% da CPU e chegou ao limite de 60% perto de 10 mil.

### O LLM falso faz parte do gerador
Ele fica em 8 núcleos E, e não no núcleo P livre: a 5 mil conversas, já passava de um núcleo P inteiro e atrasava os tokens. Como o k6, ele é vigiado: acima de 60% da CPU dele, a taxa é recusada e a capacidade sai marcada como limite do gerador. `make llm-calibrar` mede os dois sozinhos, sem API, e deve rodar no Linux antes da medição oficial.

### Na Zig, cada conversa tem uma thread
As rotas do http.zig rodam num pool de 32 threads. Na primeira versão, a rota esperava o LLM nesse pool, e a Zig não passou de ~640 conversas por segundo. Agora a rota entrega a conexão a uma thread própria e volta na hora. É o modelo do http.zig para streaming, com o custo de uma thread por conversa, e o S6 mede justamente esse custo.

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
Numa busca só, o resultado principal sairia sem dispersão. As repetições partem da capacidade já achada, em passos de 10%: perto do limite, bastam 3 ou 4 taxas.

### Só o primeiro degrau da busca aquece longo
A API sobe uma vez por busca e atende todas as taxas dela. O primeiro degrau tem 30 s de aquecimento, que cobrem o JIT ainda frio. Nos seguintes, a API já está quente, e 10 s de rampa bastam para o k6 abrir as conexões: a 15 mil req/s, a rampa de 10 s não perdeu requisições e deu o mesmo p99 que a de 20 s.

### Reprovação longe do SLO não se repete
Uma reprovação perto do limite é repetida, porque pode ser um soluço da máquina. Com o p99 três vezes acima do SLO, 1% ou mais de falhas ou o k6 saturado, a resposta seria a mesma, e repetir só gastaria tempo. Numa busca real com o Rust, a primeira busca caiu de cerca de 15 para 9 taxas testadas.

### Três rodadas na taxa comum
Na mesma taxa, cada rodada mede 60 s de carga constante, e a variação entre elas é pequena. Três já dão mediana, mínimo e máximo. A dispersão do resultado principal vem das três buscas da capacidade.

### Uma medição só para todas as entregas
A medição oficial roda uma vez, com as sete stacks e todos os cenários. As entregas publicam partes desses mesmos dados, e números de medições diferentes nunca se misturam. Em troca, a primeira publicação espera todos os cenários estarem prontos.

### As rodadas usam a mesma taxa para todas as stacks
O desenho anterior media cada stack a 90% da própria capacidade. A vazão saía quase igual em todas as rodadas, e o p99 não podia ser comparado, porque cada stack atendia uma carga diferente. Agora a taxa é 70% da capacidade da stack mais lenta, e dá para comparar latência, memória e CPU por requisição.

### Cada grupo de stacks tem a própria taxa comum
Com as sete stacks na mesma medição, a taxa comum sairia do Python, e as stacks rápidas seriam comparadas quase ociosas. Por isso, além da taxa de todas, as quatro da Entrega 1 têm uma taxa própria, de 70% da mais lenta entre elas. Cada stack faz 3 rodadas em cada taxa dos grupos de que participa, o que soma cerca de uma hora à medição. Se as duas taxas coincidirem, as rodadas valem para os dois grupos.

### As stacks se alternam
A cada repetição, outra stack começa. Medir uma stack inteira de cada vez misturaria o resultado com o aquecimento da máquina.

### O S1 não busca a capacidade
O k6 satura antes das APIs mais rápidas. Num diagnóstico com o Rust a 45 mil req/s, ele registrou p99 de 43 ms, enquanto um segundo k6, ao mesmo tempo e na mesma API, registrou 0,3 ms. Por isso o S1 roda a 10 mil req/s, em que o k6 tem folga, e compara a CPU gasta por requisição.

### O S3 disputa 100 contas
O S5 sorteia entre 100 mil contas, e duas transações quase nunca caem na mesma. O S3 sorteia entre as 100 primeiras, para que várias transações esperem o mesmo lock da linha. Assim, ele mede como cada stack se comporta com conexões presas esperando o banco, e a conferência dos saldos depois das rodadas mostra se alguma transação se perdeu.

### O S4 tem SLO próprio
Um login com bcrypt de custo 10 gasta ~39 ms de CPU. Com o SLO de 100 ms, uma fila de três logins já reprovaria a taxa, e a capacidade mediria a variação do escalonador, não o paralelismo. No S4, o p99 aceito é de 500 ms; o limite de erros continua 0,1%. A busca começa em 20 logins/s e não desce abaixo de 1.

### O S8 parte da capacidade de cada stack no S5
A pergunta do S8 é o que cada stack faz quando recebe mais do que aguenta, então a sobrecarga é relativa: 150% da capacidade da própria stack no S5, por 60 s. Depois, a taxa cai para 50% dessa capacidade, e 60 s de recuperação são medidos em janelas de 5 s. O tempo de recuperação é o fim da última janela fora do SLO; se a última também estiver fora, a stack não voltou.

O k6 desiste de uma requisição depois de 5 s, como faria um cliente real. Sem esse limite, uma API que enfileira tudo prenderia todos os clientes do k6.

Na saturação, a API cair, errar ou ficar lenta é resultado. Só o gerador acima de 60% de CPU descarta a rodada. Uma stack cuja capacidade no S5 já tenha sido o limite do gerador fica fora do S8, porque o k6 saturaria antes dela.

### A espera por lock vem de uma consulta própria
As métricas padrão do postgres_exporter contam conexões e locks, mas não dizem se uma conexão ativa está trabalhando ou esperando a linha de outra transação. A consulta em `infra/observabilidade/postgres-consultas.yaml` conta as sessões ativas por tipo de espera, e as rodadas gravam a média das que esperam lock. O recurso do exporter que roda consultas próprias está marcado como obsoleto; se for removido, a consulta passa para outro coletor.

### A partida é medida de fora do container
O S7 conta do início do processo, segundo o Docker (`State.StartedAt`), até a primeira resposta do `/health`. A sondagem começa antes do `docker compose up`, porque o próprio comando demora mais que a partida das stacks mais rápidas. O tempo inclui abrir as 20 conexões com o banco, que toda API faz antes de responder.

A RAM ociosa é a média do working set em 5 s, depois de 10 s sem carga. O tamanho é o da imagem descompactada. Cada stack parte 3 vezes.

### O gerador e o banco também são vigiados
Acima de 60% da CPU dele, o k6 já atrasa as próprias medidas. Na busca, essa taxa é recusada, e a capacidade sai marcada como limite do gerador. Nas rodadas, o mesmo motivo descarta a medida. A capacidade também sai marcada se o Postgres passar de 80% da CPU dele. O limite de 60% veio de testes no Windows e precisa ser conferido no Linux.

Se o banco for o limite, o número não vai para a comparação: o Postgres recebe mais CPU, e todas as stacks são medidas de novo.

### Compiladas e JIT ficam no mesmo gráfico
A pergunta do projeto é qual stack escolher, e quem escolhe compara Go com Node. Separar em rankings esconderia a resposta. Os gráficos identificam o tipo de execução, para também dar para comparar só as compiladas entre si. O aquecimento de 60 s evita medir o JIT ainda frio; o custo da partida é assunto do S7.

### Requisição perdida conta como erro
Antes, uma única perda reprovava a taxa, uma regra mais dura que o SLO publicado. Agora as perdas entram no limite de 0,1% de erros. O k6 também tem mais clientes simultâneos nas taxas baixas, para uma pausa curta da API não virar perda. Aumentar esse número em todas as taxas piorou a medida: a 30 mil req/s, o p99 do Rust foi de 30 para 153 ms.

### O custo é relativo
Na nuvem, 2 vCPUs costumam ser os dois threads de um núcleo físico. Aqui são dois núcleos inteiros. Um valor em reais sairia otimista, então só se publica a comparação entre as stacks.

## Experimentos

### Um experimento muda uma coisa só
O ranking principal tem uma implementação por stack. As variações ficam nos experimentos, que comparam a stack de base com versões dela em que só uma peça muda. Elas são medidas depois da medição principal, na mesma bancada e com as mesmas regras, mas só entre si: têm taxa comum própria e não entram no gráfico das sete.

A stack de base é medida de novo junto com as variações. Reaproveitar os números da medição principal compararia medidas feitas em horas diferentes, sem a alternância que protege as outras comparações. Custa cerca de 50 minutos a mais.

### Express × Fastify × Hono no Node
Isola o framework. As três versões dividem o mesmo Node, o `pg`, o bcrypt, o SQL, o pool, os dois processos e o encerramento: o código comum fica em `impls/node/src` e as variações importam dele. Mudam as rotas, a leitura do corpo e a escrita da resposta.

São medidos o S1, que é o custo do framework sem banco, e o S2 e o S5, que mostram quanto esse custo pesa numa API com banco. O S3 e o S4 seriam dominados pelo banco e pelo bcrypt, e o S6 e o S8 dobrariam o tempo do experimento.

### Cada framework do jeito dele
O Fastify valida a entrada e gera o JSON com os esquemas dele, compilados na partida. O Express e o Hono não têm esse recurso sem bibliotecas extras, então usam a mesma validação escrita à mão (`impls/node/src/validacao.ts`) e o `JSON.stringify`. A diferença faz parte do que se mede: é o que cada framework oferece.

No Express, o ETag e o cabeçalho `X-Powered-By` estão desligados. O ETag calcularia um hash de cada resposta para um cache que o contrato não tem, e nenhuma outra stack faz isso. O limite de corpo é de 64 KB nos três.

### O Hono do Node é o mesmo do Bun
A versão com Hono usa o Hono 5.0.2, a mesma da stack Bun, com o adaptador `@hono/node-server`. Assim, a comparação entre os dois também mostra o efeito do runtime, que é outro experimento planejado.

### Java na JVM × Java nativo
Mede o que a compilação antecipada troca. O mesmo código e o mesmo `pom.xml` viram um binário com o perfil `native` do Spring Boot e o GraalVM Community. Sem JVM, a partida e a memória parada devem cair muito. Sem JIT, o código não é otimizado com o programa rodando, e a vazão pode cair. Por isso, o S7 de um lado, e o S1 e o S5 do outro. O S2 pouco diria além do S5, e o S8 dobraria o tempo do experimento.

A versão Community só tem o coletor Serial, enquanto a JVM usa o G1. O Oracle GraalVM tem o G1 e a otimização guiada por perfil, mas não tem licença livre. O resultado vale para a versão que qualquer um pode usar. O heap tem o mesmo teto nas duas: 600 MB, ou 60% do 1 GB do container.

### O banco a 1 ms de distância
Na medição principal, a API fala com o banco pela rede do Docker, na mesma máquina: uma ida e volta leva dezenas de microssegundos. Em produção, o banco fica em outra máquina, e cada ida e volta leva de décimos de milissegundo a pouco mais de 1 ms, conforme a distância. Com o pool de 20, a conexão fica presa enquanto a transação espera a rede, e a capacidade passa a depender também disso.

O atraso entra com `tc netem` na interface de rede da API, só nos pacotes para o IP do Postgres: o k6 continua falando com a API sem atraso. Como só a ida atrasa, a ida e volta fica perto de 1 ms (1,08 ms no teste). Ela é medida com `ping` a cada API nova, e a medição para se ficar abaixo de 0,9 ms. O atraso é fixo, sem a variação nem a perda de pacotes de uma rede de verdade.

Só o S5 é medido: é o mix realista, com leituras e transações. Entram todas as stacks, sem os grupos. A comparação é com a capacidade da medição principal, feita horas antes. Isso contraria a regra dos outros experimentos, mas o efeito esperado é muito maior que a variação entre horas, e medir tudo de novo sem atraso custaria mais 2 h. Por isso, o site compara a fração da capacidade que sobra, não diferenças pequenas em req/s.

