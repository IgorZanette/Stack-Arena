# Stack-Arena: todos os comandos do projeto. Rode "make" para ver a lista.
#
# Para incluir um comando: ponha na seção certa, com "## descrição" na mesma
# linha do alvo. A ajuda é gerada daqui. Lógica com mais de duas linhas vai para
# um script; o Makefile só chama.

# No Windows, "bash" costuma ser o do WSL. Usa o que vem com o Git, pelo caminho
# curto (C:/PROGRA~1/...), porque o make não aceita espaços em SHELL.
ifeq ($(OS),Windows_NT)
  SHELL := $(shell git -c "alias.raiz=!cygpath -dm /" raiz)/bin/bash.exe
else
  SHELL := bash
endif

.DEFAULT_GOAL := ajuda

# Stack usada pelos comandos da seção APIs: make api-testar STACK=rust
STACK ?= go

COMPOSE := docker compose -f infra/compose.yaml
REDOCLY := npx -y @redocly/cli@2.91.0

##@ Geral

.PHONY: ajuda
ajuda: ## mostra esta lista
	@LC_ALL=C awk 'BEGIN {FS = ":.*## "} /^##@ / {printf "\n%s\n", substr($$0, 5)} /^[a-z-]+:.*## / {printf "  make %-20s %s\n", $$1, $$2}' Makefile

.PHONY: verificar
verificar: spec-validar api-testar ## roda tudo o que o CI roda

##@ Especificação

.PHONY: spec-validar
spec-validar: ## valida o OpenAPI
	$(REDOCLY) lint spec/openapi.yaml

##@ Banco de dados

.PHONY: banco-restaurar
banco-restaurar: ## volta o banco ao seed (cria tudo na 1ª vez)
	@$(SHELL) infra/banco.sh restaurar

.PHONY: banco-recriar
banco-recriar: ## refaz o seed; use depois de mudar spec/db/
	@$(SHELL) infra/banco.sh recriar

.PHONY: banco-consistencia
banco-consistencia: ## confere saldos e limites
	@$(SHELL) infra/banco.sh consistencia

.PHONY: banco-psql
banco-psql: ## abre o psql no banco "arena"
	@$(COMPOSE) exec postgres psql -U arena arena

##@ APIs (STACK=go por padrão)

.PHONY: api-subir
api-subir: ## constrói e sobe a API em http://localhost:8080
	$(COMPOSE) up -d --build api-$(STACK)

.PHONY: api-logs
api-logs: ## acompanha os logs da API
	$(COMPOSE) logs -f api-$(STACK)

.PHONY: api-testar
api-testar: ## contrato, concorrência e consistência, com o banco restaurado
	@$(SHELL) contract-tests/testar.sh $(STACK)

##@ Ambiente

.PHONY: parar
parar: ## para os containers e mantém os dados
	$(COMPOSE) --profile "*" stop

.PHONY: limpar
limpar: ## remove os containers e apaga os dados do banco
	$(COMPOSE) --profile "*" down --volumes
