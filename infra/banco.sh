#!/usr/bin/env bash
# Prepara e confere o banco do benchmark. Só precisa de Docker.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

uso() {
    cat <<FIM
Uso: infra/banco.sh <comando>

  restaurar     volta o banco "arena" ao estado do seed (cria tudo na 1ª vez)
  recriar       refaz o seed do zero; use depois de mudar spec/db/
  consistencia  confere saldos e limites; sai com erro se houver divergência
FIM
}

# MEDICAO=1 mantém o Postgres com os núcleos e limites da medição.
ARQUIVOS=(-f "$RAIZ/infra/compose.yaml")
if [[ "${MEDICAO:-}" == 1 ]]; then
    ARQUIVOS+=(-f "$RAIZ/infra/compose.medicao.yaml" --env-file "$RAIZ/infra/nucleos.env")
fi
compose() { docker compose "${ARQUIVOS[@]}" "$@"; }

# Executa no banco indicado o SQL recebido pela entrada padrão.
sql() {
    local banco="$1"; shift
    compose exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -U arena -d "$banco" "$@"
}

criar_seed() {
    echo "Criando o seed (100 mil contas, 2 milhões de transações)..."
    # Só ganha o nome final depois de pronto: um seed interrompido nunca é usado.
    echo "DROP DATABASE IF EXISTS arena_seed_parcial WITH (FORCE);" | sql postgres
    echo "CREATE DATABASE arena_seed_parcial;" | sql postgres
    sql arena_seed_parcial < "$RAIZ/spec/db/schema.sql"
    sql arena_seed_parcial < "$RAIZ/spec/db/seed.sql"
    echo "DROP DATABASE IF EXISTS arena_seed WITH (FORCE);" | sql postgres
    echo "ALTER DATABASE arena_seed_parcial RENAME TO arena_seed;" | sql postgres
}

restaurar() {
    local existe
    existe="$(echo "SELECT 1 FROM pg_database WHERE datname = 'arena_seed';" | sql postgres -At)"
    [[ "$existe" == 1 ]] || criar_seed
    echo "DROP DATABASE IF EXISTS arena WITH (FORCE);" | sql postgres
    echo "CREATE DATABASE arena TEMPLATE arena_seed STRATEGY file_copy;" | sql postgres
    echo "Banco \"arena\" restaurado."
}

consistencia() {
    local resultado
    resultado="$(sql arena -At -F ' ' < "$RAIZ/spec/db/consistencia.sql")"
    echo "saldo_divergente limite_violado: $resultado"
    [[ "$resultado" == "0 0" ]]
}

case "${1:-}" in
    restaurar)    compose up -d --wait postgres; restaurar ;;
    recriar)      compose up -d --wait postgres; criar_seed; restaurar ;;
    consistencia) consistencia ;;
    *)            uso; exit 2 ;;
esac
