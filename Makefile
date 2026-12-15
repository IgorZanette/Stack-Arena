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

PYTHON := $(if $(filter Windows_NT,$(OS)),python,python3)

.DEFAULT_GOAL := ajuda

# Stack usada pelos comandos da seção APIs: make api-testar STACK=rust
STACK ?= go

# Filtros da seção Medição: make medir STACKS="go rust" CENARIOS=S5 PASTA=nome
STACKS ?=
CENARIOS ?=
PASTA ?=

# Plataforma da imagem, e não a da máquina que trava as dependências do Python.
PYTHON_TRAVAR = --python-version 3.15 --python-platform x86_64-manylinux_2_28 --generate-hashes --no-header -q

COMPOSE := docker compose -f infra/compose.yaml
MEDICAO := docker compose --env-file infra/nucleos.env -f infra/compose.yaml -f infra/compose.medicao.yaml
MEDIR := PYTHONUTF8=1 BASH_DO_PROJETO="$(SHELL)" $(PYTHON) runner/medir.py \
	$(if $(STACKS),--stacks $(STACKS)) $(if $(CENARIOS),--cenarios $(CENARIOS)) $(if $(PASTA),--pasta $(PASTA))
REDOCLY := npx -y @redocly/cli@2.91.0

##@ Geral

.PHONY: ajuda
ajuda: ## mostra esta lista
	@LC_ALL=C awk 'BEGIN {FS = ":.*## "} /^##@ / {printf "\n%s\n", substr($$0, 5)} /^[a-z-]+:.*## / {printf "  make %-20s %s\n", $$1, $$2}' Makefile

.PHONY: verificar
verificar: spec-validar runner-testar api-testar ## roda tudo o que o CI roda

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

##@ Medição (filtre com STACKS= e CENARIOS=)

.PHONY: medir
medir: ## medição oficial; exige Linux nativo e continua de onde parou
	@$(MEDIR)

.PHONY: ensaio
ensaio: ## confere em ~1 min se a esteira de medição funciona
	@$(MEDIR) --ensaio

.PHONY: painel
painel: ## sobe o Grafana em http://localhost:3000
	$(MEDICAO) up -d --wait grafana prometheus cadvisor postgres-exporter

.PHONY: runner-testar
runner-testar: ## testes das regras da medição
	@$(PYTHON) -m unittest discover -s runner

##@ Ambiente

.PHONY: python-travar
python-travar: ## atualiza as dependências travadas, com hashes, do Python
	cd impls/python && uv pip compile requirements.in $(PYTHON_TRAVAR) -o requirements.txt
	cd impls/python && uv pip compile requirements-dev.in $(PYTHON_TRAVAR) -o requirements-dev.txt

.PHONY: editor-preparar
editor-preparar: ## instala os tipos de Node e Bun, para o editor não acusar erros falsos
	cd impls/node && npm ci --ignore-scripts --no-audit --no-fund
	cd impls/bun && npm install --no-package-lock --ignore-scripts --no-audit --no-fund

.PHONY: parar
parar: ## para os containers e mantém os dados
	$(MEDICAO) --profile "*" stop

.PHONY: limpar
limpar: ## remove os containers e apaga os dados do banco
	$(MEDICAO) --profile "*" down --volumes
