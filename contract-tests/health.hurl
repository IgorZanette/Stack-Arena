# GET /health
# Em todos os arquivos, "$.*" == valor garante que o corpo tem só aquele campo.
GET {{api}}/health
HTTP 200
[Asserts]
header "Content-Type" contains "application/json"
jsonpath "$.*" == "ok"
jsonpath "$.status" == "ok"
