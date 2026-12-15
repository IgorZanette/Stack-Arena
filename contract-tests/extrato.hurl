# GET /contas/{id}/extrato
# Nenhum outro teste altera a conta 1: o extrato é exatamente o do seed.
GET {{api}}/contas/1/extrato
HTTP 200
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" count == 4
jsonpath "$.conta_id" == 1
jsonpath "$.saldo" == 60110
jsonpath "$.limite" == 200000
jsonpath "$.transacoes" count == 10
jsonpath "$.transacoes[0].*" count == 5
jsonpath "$.transacoes[0].id" == 1900001
jsonpath "$.transacoes[0].tipo" == "debito"
jsonpath "$.transacoes[0].valor" == 499
jsonpath "$.transacoes[0].descricao" == "Transacao 20"
jsonpath "$.transacoes[0].criada_em" == "2026-01-21T00:00:01.000Z"
jsonpath "$.transacoes[1].id" == 1800001
jsonpath "$.transacoes[1].tipo" == "credito"
jsonpath "$.transacoes[1].valor" == 8470
jsonpath "$.transacoes[1].descricao" == "Transacao 19"
jsonpath "$.transacoes[1].criada_em" == "2026-01-20T00:00:01.000Z"
jsonpath "$.transacoes[2].id" == 1700001
jsonpath "$.transacoes[2].tipo" == "debito"
jsonpath "$.transacoes[2].valor" == 1741
jsonpath "$.transacoes[2].descricao" == "Transacao 18"
jsonpath "$.transacoes[2].criada_em" == "2026-01-19T00:00:01.000Z"
jsonpath "$.transacoes[3].id" == 1600001
jsonpath "$.transacoes[3].tipo" == "credito"
jsonpath "$.transacoes[3].valor" == 9712
jsonpath "$.transacoes[3].descricao" == "Transacao 17"
jsonpath "$.transacoes[3].criada_em" == "2026-01-18T00:00:01.000Z"
jsonpath "$.transacoes[4].id" == 1500001
jsonpath "$.transacoes[4].tipo" == "debito"
jsonpath "$.transacoes[4].valor" == 2983
jsonpath "$.transacoes[4].descricao" == "Transacao 16"
jsonpath "$.transacoes[4].criada_em" == "2026-01-17T00:00:01.000Z"
jsonpath "$.transacoes[5].id" == 1400001
jsonpath "$.transacoes[5].tipo" == "credito"
jsonpath "$.transacoes[5].valor" == 6054
jsonpath "$.transacoes[5].descricao" == "Transacao 15"
jsonpath "$.transacoes[5].criada_em" == "2026-01-16T00:00:01.000Z"
jsonpath "$.transacoes[6].id" == 1300001
jsonpath "$.transacoes[6].tipo" == "debito"
jsonpath "$.transacoes[6].valor" == 4225
jsonpath "$.transacoes[6].descricao" == "Transacao 14"
jsonpath "$.transacoes[6].criada_em" == "2026-01-15T00:00:01.000Z"
jsonpath "$.transacoes[7].id" == 1200001
jsonpath "$.transacoes[7].tipo" == "credito"
jsonpath "$.transacoes[7].valor" == 7296
jsonpath "$.transacoes[7].descricao" == "Transacao 13"
jsonpath "$.transacoes[7].criada_em" == "2026-01-14T00:00:01.000Z"
jsonpath "$.transacoes[8].id" == 1100001
jsonpath "$.transacoes[8].tipo" == "debito"
jsonpath "$.transacoes[8].valor" == 567
jsonpath "$.transacoes[8].descricao" == "Transacao 12"
jsonpath "$.transacoes[8].criada_em" == "2026-01-13T00:00:01.000Z"
jsonpath "$.transacoes[9].id" == 1000001
jsonpath "$.transacoes[9].tipo" == "credito"
jsonpath "$.transacoes[9].valor" == 8538
jsonpath "$.transacoes[9].descricao" == "Transacao 11"
jsonpath "$.transacoes[9].criada_em" == "2026-01-12T00:00:01.000Z"

# Última conta do seed
GET {{api}}/contas/100000/extrato
HTTP 200
[Asserts]
jsonpath "$.conta_id" == 100000
jsonpath "$.transacoes" count == 10

# Contas que não existem
GET {{api}}/contas/100001/extrato
HTTP 404
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "conta_nao_encontrada"
jsonpath "$.erro" == "conta_nao_encontrada"

GET {{api}}/contas/2147483647/extrato
HTTP 404
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "conta_nao_encontrada"
jsonpath "$.erro" == "conta_nao_encontrada"

# Ids fora do contrato
GET {{api}}/contas/0/extrato
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

GET {{api}}/contas/-1/extrato
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

GET {{api}}/contas/abc/extrato
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

GET {{api}}/contas/1.5/extrato
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

GET {{api}}/contas/+5/extrato
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

GET {{api}}/contas/2147483648/extrato
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"
