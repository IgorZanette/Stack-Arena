#!/usr/bin/env bash
# Testa uma stack de ponta a ponta: contrato, concorrência e consistência.
# Uso: contract-tests/testar.sh <stack>
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STACK="${1:?informe a stack, por exemplo: go}"
[[ -f "$RAIZ/impls/$STACK/Dockerfile" ]] || { echo "Stack não encontrada: $STACK" >&2; exit 2; }

compose() { docker compose -f "$RAIZ/infra/compose.yaml" --profile "$STACK" "$@"; }

finalizar() {
    local codigo=$?
    [[ $codigo == 0 ]] || compose logs --tail 30 "api-$STACK"
    compose rm --stop --force "api-$STACK" > /dev/null 2>&1
    exit "$codigo"
}

compose build "api-$STACK"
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
