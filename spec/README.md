# Especificação

O que toda implementação precisa cumprir. O formato das requisições e respostas está em [openapi.yaml](openapi.yaml); aqui ficam as regras que o OpenAPI não expressa.

## Banco de dados

```bash
make banco-restaurar     # cria ou volta ao estado inicial
make banco-consistencia  # confere saldos e limites
```

| Item | Valor |
|---|---|
| Conexão | `postgres://arena:arena@localhost:15432/arena` (dentro do compose, `postgres:5432`) |
| Dados | 100 mil contas com 20 transações cada, idênticos em qualquer máquina |
| Login | `conta1@stackarena.test` até `conta100000@stackarena.test`, senha `senha-arena` |

## Configuração da API

| Variável | Valor padrão |
|---|---|
| `PORT` | `8080` |
| `DATABASE_URL` | obrigatória |
| `DB_POOL_SIZE` | `20`, somando todos os processos da API |

## SQL de referência

Toda stack executa estes comandos, com parâmetros e prepared statements. Nada de ORM, de juntar comandos num só ou de montar o JSON no banco. Os tipos `bigint` precisam sair como número no JSON; alguns drivers os devolvem como texto.

**Extrato.** Uma consulta só, para que saldo e transações sejam do mesmo instante. Zero linhas significa 404. Uma conta sem transações devolve uma linha com `t.id` nulo, e a resposta leva `"transacoes": []`.

```sql
SELECT c.saldo, c.limite, t.id, t.tipo, t.valor, t.descricao, t.criada_em
FROM contas c
LEFT JOIN LATERAL (
    SELECT id, tipo, valor, descricao, criada_em
    FROM transacoes
    WHERE conta_id = c.id
    ORDER BY id DESC
    LIMIT 10
) t ON true
WHERE c.id = $1
ORDER BY t.id DESC;
```

**Transação.** Em `READ COMMITTED`, o padrão do Postgres. `$2` é o valor com sinal: positivo no crédito, negativo no débito.

```sql
BEGIN;

UPDATE contas SET saldo = saldo + $2
WHERE id = $1 AND saldo + $2 >= -limite
RETURNING saldo, limite;

-- Se o UPDATE não alterou nenhuma linha: ROLLBACK e, em seguida,
--   SELECT 1 FROM contas WHERE id = $1;
-- Encontrou: 422 limite_excedido. Não encontrou: 404 conta_nao_encontrada.

INSERT INTO transacoes (conta_id, tipo, valor, descricao)
VALUES ($1, $2, $3, $4)
RETURNING id;

COMMIT;
```

O `UPDATE` vem primeiro porque trava a conta e confere o limite no mesmo passo. Ler o saldo, decidir na API e gravar depois perde atualizações sob concorrência.

**Login.** O bcrypt roda na API, nunca no banco.

```sql
SELECT id, nome, senha_hash FROM contas WHERE email = $1;
```

## Erros

O corpo é sempre `{"erro": "<código>"}`.

| Status | Código | Quando |
|---|---|---|
| 400 | `requisicao_invalida` | Id que não é inteiro positivo de 32 bits, JSON malformado, campo ausente, tipo errado ou valor fora da faixa |
| 401 | `credenciais_invalidas` | E-mail inexistente ou senha errada |
| 404 | `conta_nao_encontrada` | Conta que não existe |
| 422 | `limite_excedido` | Débito que passaria do limite |
| 500 | `erro_interno` | Falha inesperada. Conta como erro na medição |

A validação vem antes do banco: uma requisição inválida para uma conta inexistente recebe 400. Campos desconhecidos no corpo são ignorados. O tamanho de `descricao` é contado em caracteres Unicode, não em bytes. Textos com o caractere nulo (`\u0000`) recebem 400, porque o Postgres não os armazena.

### Fora do contrato

Nestes casos as stacks respondem de formas diferentes, e qualquer resposta é aceita. Nem os testes nem a carga os enviam.

| Entrada | Por que fica de fora |
|---|---|
| Número inteiro escrito com fração ou expoente, como `1.0` ou `1e2` | Pelo JSON Schema, é um inteiro; em JavaScript, depois de lido, não dá para distinguir de `1` |
| Campo repetido no mesmo objeto | O padrão do JSON não define qual vale |
| Bytes que não são UTF-8, ou `\ud800` sem o par | Algumas bibliotecas recusam, outras trocam pelo caractere de substituição |
| Corpo sem `Content-Type: application/json` | Alguns frameworks exigem o cabeçalho, outros leem o corpo assim mesmo |
| Rota inexistente ou método errado | O status, 404 ou 405, e o corpo são os do framework |
| Corpo acima de 1 MB no Zig | O http.zig responde 413 antes da API; entre 64 KB e 1 MB, vale o 400 do contrato |
