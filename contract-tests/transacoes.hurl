# POST /contas/{id}/transacoes
# Conta 2 no seed: saldo 40510, limite 300000. Só este arquivo a altera.

# Crédito
POST {{api}}/contas/2/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 1000, "descricao": "Pix recebido"}
HTTP 201
[Captures]
credito: jsonpath "$.id"
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" count == 3
jsonpath "$.id" isInteger
jsonpath "$.id" > 2000000
jsonpath "$.saldo" == 41510
jsonpath "$.limite" == 300000

# A transação aparece no topo do extrato, que continua com 10 itens
GET {{api}}/contas/2/extrato
HTTP 200
[Asserts]
jsonpath "$.saldo" == 41510
jsonpath "$.transacoes" count == 10
jsonpath "$.transacoes[0].id" == {{credito}}
jsonpath "$.transacoes[0].tipo" == "credito"
jsonpath "$.transacoes[0].valor" == 1000
jsonpath "$.transacoes[0].descricao" == "Pix recebido"
jsonpath "$.transacoes[0].criada_em" matches /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
jsonpath "$.transacoes[1].descricao" == "Transacao 20"

# Débito até o limite exato
POST {{api}}/contas/2/transacoes
Content-Type: application/json
{"tipo": "debito", "valor": 341510, "descricao": "Tudo"}
HTTP 201
[Asserts]
jsonpath "$.saldo" == -300000

# Um centavo além do limite
POST {{api}}/contas/2/transacoes
Content-Type: application/json
{"tipo": "debito", "valor": 1, "descricao": "Um centavo"}
HTTP 422
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "limite_excedido"
jsonpath "$.erro" == "limite_excedido"

# O débito recusado não deixa rastro
GET {{api}}/contas/2/extrato
HTTP 200
[Asserts]
jsonpath "$.saldo" == -300000
jsonpath "$.transacoes[0].descricao" == "Tudo"

# Faixa válida: valor máximo, 100 caracteres fora do ASCII e campo desconhecido
POST {{api}}/contas/2/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 100000000, "descricao": "😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀", "extra": true}
HTTP 201
[Asserts]
jsonpath "$.saldo" == 99700000

GET {{api}}/contas/2/extrato
HTTP 200
[Asserts]
jsonpath "$.transacoes[0].descricao" == "😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀"

# Campo desconhecido com nome especial em JavaScript também é ignorado
POST {{api}}/contas/4/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 1, "descricao": "x", "__proto__": {"a": 1}, "constructor": {"prototype": 1}}
HTTP 201

# Conta que não existe
POST {{api}}/contas/100001/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 1, "descricao": "x"}
HTTP 404
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "conta_nao_encontrada"
jsonpath "$.erro" == "conta_nao_encontrada"

POST {{api}}/contas/100001/transacoes
Content-Type: application/json
{"tipo": "debito", "valor": 1, "descricao": "x"}
HTTP 404
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "conta_nao_encontrada"
jsonpath "$.erro" == "conta_nao_encontrada"

# A validação vem antes da busca da conta
POST {{api}}/contas/100001/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 0, "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

# Ids fora do contrato
POST {{api}}/contas/0/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 1, "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/contas/abc/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 1, "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/contas/2147483648/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 1, "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

# JSON malformado
POST {{api}}/contas/3/transacoes
Content-Type: application/json
`{"tipo": "credito", "valor": 1,`
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

# Corpo vazio
POST {{api}}/contas/3/transacoes
Content-Type: application/json
``
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

# Corpo que não é objeto
POST {{api}}/contas/3/transacoes
Content-Type: application/json
[]
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

# Campos ausentes
POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"valor": 1, "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"tipo": "credito", "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 1}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

# Tipo fora da lista
POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"tipo": "pix", "valor": 1, "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"tipo": null, "valor": 1, "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

# Valor fora da faixa ou que não é inteiro
POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 0, "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": -1, "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 100000001, "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 1.5, "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": "1", "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": true, "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": null, "descricao": "x"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

# Descrição vazia, longa demais, de outro tipo ou com caractere nulo
POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 1, "descricao": ""}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 1, "descricao": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/contas/3/transacoes
Content-Type: application/json
{"tipo": "credito", "valor": 1, "descricao": 10}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/contas/3/transacoes
Content-Type: application/json
`{"tipo": "credito", "valor": 1, "descricao": "a\\u0000b"}`
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

# Nada do que foi recusado chegou à conta 3 (saldo do seed: 55210)
GET {{api}}/contas/3/extrato
HTTP 200
[Asserts]
jsonpath "$.saldo" == 55210
jsonpath "$.transacoes[0].descricao" == "Transacao 20"
