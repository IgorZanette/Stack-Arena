# Decisões técnicas

O que foi decidido e por quê. Para mudar algo, editem a entrada e registrem o motivo.

## Em aberto

### Login no S5

**Problema:** o plano prevê 5% de login no mix, mas o bcrypt de custo 10 leva ~39 ms de CPU. Num teste em Go com 2 vCPUs, saíram 51 hashes por segundo. Com 5% de login, o S5 trava em 51 ÷ 0,05 ≈ **1.000 req/s em qualquer stack**. O resultado principal mediria o bcrypt, o mesmo erro do v1.

| Opção | Efeito |
|---|---|
| **A. Tirar o login do S5** (recomendada): 75% leitura e 25% transações | O S5 compara servidor, driver e concorrência. O S4 já mede o bcrypt isolado |
| B. Reduzir para 0,1% | Mantém o login, mas ele ainda limita o S5 a ~50 mil req/s e pesa no p99 |
| C. Baixar o custo do bcrypt | Não representa produção |

### Núcleos da API

O plano fala em 2 vCPUs, mas também em 2 núcleos P com os dois threads de cada um, o que dá 4 CPUs lógicas. É preciso escolher antes do compose da etapa 1.2, porque isso muda quantas threads cada runtime cria.

## Adotadas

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
