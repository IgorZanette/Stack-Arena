# Decisões técnicas

O que foi decidido e por quê. Para mudar algo, editem a entrada e registrem o motivo.

## Em aberto

### Núcleos da API

O plano fala em 2 vCPUs, mas também em 2 núcleos P com os dois threads de cada um, o que dá 4 CPUs lógicas. É preciso escolher antes do compose da etapa 1.2, porque isso muda quantas threads cada runtime cria.

## Adotadas

### O S5 não tem login
O S5 é 75% leitura e 25% transações. O plano original previa 5% de login, mas o bcrypt de custo 10 leva ~39 ms de CPU: num teste em Go com 2 vCPUs, saíram 51 hashes por segundo. Com 5% de login, o S5 travaria em 51 ÷ 0,05 ≈ 1.000 req/s em qualquer stack, e o resultado principal mediria o bcrypt, o mesmo erro do v1. O S4 mede o login isolado, na Entrega 3.

Alternativas descartadas: reduzir o login para 0,1%, que ainda pesaria no p99, e baixar o custo do bcrypt, que não representa produção.

### O SQL é parte da especificação
Todas as stacks executam os mesmos comandos. Assim, a diferença medida vem do runtime e do driver, não de quem escreveu a melhor consulta.

### O banco não impede saldo além do limite
Um banco real teria um `CHECK`. Aqui ele esconderia o erro que queremos detectar: a API que não trata concorrência. A checagem de consistência encontra a falha depois da rodada. Ela foi testada com uma versão errada de propósito (ler, decidir e gravar) e acusou as 20 contas disputadas.

### Login sem token
Nenhum endpoint exige autenticação, então um token não teria uso. O cenário mede só a verificação da senha.

### Seed calculado, sem aleatoriedade
Os valores saem de uma conta sobre o número da conta e da transação. Qualquer pessoa gera exatamente o mesmo banco.

### Restauração por template
O seed fica pronto em `arena_seed`, e cada rodada usa uma cópia. Na máquina de desenvolvimento, criar tudo levou 10 s, e restaurar, 2 s.
