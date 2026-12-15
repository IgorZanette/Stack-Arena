# POST /auth/login
POST {{api}}/auth/login
Content-Type: application/json
{"email": "conta7@stackarena.test", "senha": "senha-arena"}
HTTP 200
[Asserts]
header "Content-Type" contains "application/json"
# Só estes dois campos: o hash da senha nunca sai da API
jsonpath "$.*" count == 2
jsonpath "$.conta_id" == 7
jsonpath "$.nome" == "Conta 7"

# Senha errada e e-mail inexistente recebem a mesma resposta
POST {{api}}/auth/login
Content-Type: application/json
{"email": "conta7@stackarena.test", "senha": "errada"}
HTTP 401
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "credenciais_invalidas"
jsonpath "$.erro" == "credenciais_invalidas"

POST {{api}}/auth/login
Content-Type: application/json
{"email": "ninguem@stackarena.test", "senha": "senha-arena"}
HTTP 401
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "credenciais_invalidas"
jsonpath "$.erro" == "credenciais_invalidas"

# 72 caracteres com 144 bytes: dentro do limite, que conta caracteres. O bcrypt
# usa só os primeiros 72 bytes, e a resposta continua sendo senha errada.
POST {{api}}/auth/login
Content-Type: application/json
{"email": "conta7@stackarena.test", "senha": "\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9"}
HTTP 401
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "credenciais_invalidas"
jsonpath "$.erro" == "credenciais_invalidas"

# Corpos fora do contrato
POST {{api}}/auth/login
Content-Type: application/json
`{`
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/auth/login
Content-Type: application/json
{"email": "conta7@stackarena.test"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/auth/login
Content-Type: application/json
{"senha": "senha-arena"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/auth/login
Content-Type: application/json
{"email": "", "senha": "senha-arena"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/auth/login
Content-Type: application/json
{"email": "conta7@stackarena.test", "senha": ""}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/auth/login
Content-Type: application/json
{"email": "conta7@stackarena.test", "senha": 123}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/auth/login
Content-Type: application/json
{"email": "conta7@stackarena.test", "senha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"

POST {{api}}/auth/login
Content-Type: application/json
`{"email": "a\\u0000b", "senha": "senha-arena"}`
HTTP 400
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "requisicao_invalida"
jsonpath "$.erro" == "requisicao_invalida"
