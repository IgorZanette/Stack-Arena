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

### O gerador também é vigiado
Se o k6 passar de 80% da CPU dele na busca, a capacidade sai marcada como limite do gerador, não da API. Nas rodadas, o mesmo motivo descarta a medida.
