# Auxiliar do experimento banco-remoto. Roda na rede da API em teste, aplica o atraso
# até o banco, mede o RTT e sai. Ver atrasar.sh.
FROM alpine:3.25.0
RUN apk add --no-cache iproute2-tc iputils-ping
COPY atrasar.sh /atrasar.sh
ENTRYPOINT ["sh", "/atrasar.sh"]
