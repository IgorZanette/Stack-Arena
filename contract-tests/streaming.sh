#!/usr/bin/env bash
# Confere que a API repassa os tokens à medida que chegam do LLM, sem juntar a
# resposta. O LLM falso espalha 20 tokens por ~1 s; uma API que espera o fim
# entrega todos de uma vez.
set -euo pipefail
export LC_ALL=C

URL="${1:-http://127.0.0.1:8080/assistente/stream}"
ESPALHAMENTO_MINIMO_MS=500

eventos=0 primeiro="" ultimo=""
while IFS= read -r linha; do
    [[ $linha == data:* ]] || continue
    agora=${EPOCHREALTIME/./}
    primeiro=${primeiro:-$agora}
    ultimo=$agora
    eventos=$((eventos + 1))
done < <(curl -sfN --max-time 10 "$URL")

espalhamento=$(((ultimo - primeiro) / 1000))
echo "$eventos eventos em $espalhamento ms"
if ((eventos != 21)); then
    echo "esperava 21 eventos" >&2
    exit 1
fi
if ((espalhamento < ESPALHAMENTO_MINIMO_MS)); then
    echo "os eventos chegaram juntos: a API está juntando a resposta do LLM" >&2
    exit 1
fi
