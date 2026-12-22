#!/usr/bin/env bash
# Testa uma stack de ponta a ponta: contrato, concorrência e consistência.
# Uso: contract-tests/testar.sh <stack>
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STACK="${1:?informe a stack, por exemplo: go}"
[[ -f "$RAIZ/impls/$STACK/Dockerfile" ]] || { echo "Stack não encontrada: $STACK" >&2; exit 2; }

compose() { docker compose -f "$RAIZ/infra/compose.yaml" --profile "$STACK" "$@"; }

# No CI, a imagem é montada do zero, e um servidor de dependências pode recusar o
# download (HTTP 429). Só a montagem se repete; os testes, nunca.
construir() {
    local espera
    if [[ "${CI:-}" == true ]]; then
        for espera in 30 90; do
            compose build "api-$STACK" && return
            echo "A montagem falhou; nova tentativa em $espera s." >&2
            sleep "$espera"
        done
    fi
    compose build "api-$STACK"
}

finalizar() {
    local codigo=$?
    [[ $codigo == 0 ]] || compose logs --tail 30 "api-$STACK"
    compose rm --stop --force "api-$STACK" > /dev/null 2>&1
    exit "$codigo"
}

construir
# Restaurar derruba as conexões do banco, então vem antes de subir a API.
bash "$RAIZ/infra/banco.sh" restaurar
trap finalizar EXIT
compose up -d --wait "api-$STACK"

echo "== Contrato"
# A primeira requisição insiste até a API responder.
compose run --rm contrato --retry 30 --retry-interval 500ms --variable api=http://api:8080 --test health.hurl > /dev/null 2>&1 || true
compose run --rm contrato

echo "== Streaming"
bash "$RAIZ/contract-tests/streaming.sh"

echo "== Concorrência"
compose run --rm concorrencia

echo "== Consistência"
bash "$RAIZ/infra/banco.sh" consistencia

echo "Stack $STACK aprovada."
