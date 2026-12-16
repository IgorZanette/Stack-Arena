#!/bin/sh
# Atrasa a saída da API só para o IP do PostgreSQL e imprime o RTT médio até ele, em ms.
# Uso: atrasar.sh <ip do banco> <atraso em ms>
#
# Roda com a rede da API (docker run --network container:<api> --cap-add NET_ADMIN).
# As requisições do k6 e as respostas a ele seguem sem atraso: só a ida da API ao
# banco passa pelo netem, o que soma o atraso a cada ida e volta de cada consulta.
set -eu
banco=$1
atraso=$2

# A classe 1:3 só recebe o que o filtro manda: os pacotes para o banco.
tc qdisc replace dev eth0 root handle 1: prio
tc qdisc replace dev eth0 parent 1:3 handle 30: netem delay "${atraso}ms" limit 100000
tc filter add dev eth0 parent 1: protocol ip prio 1 u32 match ip dst "$banco/32" flowid 1:3

# 10 pings em 1 s; a linha final é "rtt min/avg/max/mdev = a/b/c/d ms".
ping -c 10 -i 0.1 -q "$banco" | sed -n 's|^rtt .* = [0-9.]*/\([0-9.]*\)/.*|\1|p'
