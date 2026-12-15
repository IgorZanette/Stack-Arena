# GET /assistente/stream
# O corpo é o do LLM falso, sem alteração: 20 eventos de token e o [DONE] no fim.
# Se os eventos chegam aos poucos, quem confere é o streaming.sh.
GET {{api}}/assistente/stream
HTTP 200
[Asserts]
header "Content-Type" contains "text/event-stream"
body startsWith "data: {\"token\":\"Seu \"}\n\ndata: {\"token\":\"saldo \"}\n\n"
body matches /^(data: \{"token":"[^"]+"\}\n\n){20}data: \[DONE\]\n\n$/
