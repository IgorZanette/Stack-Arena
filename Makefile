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
# Os experimentos rodam depois, se STACKS não for usado; EXPERIMENTOS=nenhum os
# pula, e EXPERIMENTOS=frameworks-node os inclui mesmo com STACKS.
STACKS ?=
CENARIOS ?=
PASTA ?=
EXPERIMENTOS ?=

# Plataforma da imagem, e não a da máquina que trava as dependências do Python.
PYTHON_TRAVAR = --python-version 3.15 --python-platform x86_64-manylinux_2_28 --generate-hashes --no-header -q

COMPOSE := docker compose -f infra/compose.yaml
MEDICAO := docker compose --env-file infra/nucleos.env -f infra/compose.yaml -f infra/compose.medicao.yaml
MEDIR := PYTHONUTF8=1 BASH_DO_PROJETO="$(SHELL)" $(PYTHON) runner/medir.py \
	$(if $(STACKS),--stacks $(STACKS)) $(if $(CENARIOS),--cenarios $(CENARIOS)) $(if $(PASTA),--pasta $(PASTA)) \
	$(if $(EXPERIMENTOS),--experimentos $(filter-out nenhum,$(EXPERIMENTOS)))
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

##@ Medição (filtre com STACKS=, CENARIOS= e EXPERIMENTOS=)

.PHONY: medir
medir: ## medição oficial; exige Linux nativo e continua de onde parou
	@$(MEDIR)

.PHONY: ensaio
ensaio: ## confere em ~2 min por stack se a esteira de medição funciona
	@$(MEDIR) --ensaio

.PHONY: llm-calibrar
llm-calibrar: ## mede o k6 e o LLM falso sem API, para conferir que não limitam o S6 (TAXA=10000)
	@PYTHONUTF8=1 $(PYTHON) runner/calibrar_llm.py $(or $(TAXA),5000 10000)

.PHONY: painel
painel: ## sobe o Grafana em http://localhost:3000
	$(MEDICAO) up -d --wait grafana prometheus cadvisor postgres-exporter

.PHONY: runner-testar
runner-testar: ## testes das regras da medição
	@$(PYTHON) -m unittest discover -s runner

.PHONY: codigo
codigo: ## linhas de código e dependências diretas de cada stack
	@$(PYTHON) runner/codigo.py

##@ Site

.PHONY: site
site: ## gera o site em report/site a partir de results/PASTA
	@test -n "$(PASTA)" || { echo "informe a medição: make site PASTA=2027-01-10" >&2; exit 2; }
	@$(PYTHON) report/gerar.py results/$(PASTA)

.PHONY: site-simular
site-simular: ## gera o site com resultados inventados, para desenvolver sem medir
	@$(PYTHON) report/simular.py
	@$(PYTHON) report/gerar.py report/simulado

.PHONY: arquitetura-gif
arquitetura-gif: ## gera docs/img/arquitetura.gif a partir de docs/img/fonte (precisa de Chrome ou Edge)
	$(PYTHON) docs/img/fonte/gerar_gif.py

.PHONY: paleta
paleta: ## confere se as cores das stacks se distinguem, também com daltonismo
	@PYTHONUTF8=1 $(PYTHON) report/paleta.py

.PHONY: pecas
pecas: ## gera as peças de xadrez em 3D e os ícones (Node e Edge ou Chrome)
	@PYTHONUTF8=1 $(PYTHON) report/pecas/gerar.py

.PHONY: logo
logo: ## gera a logo do topo e o ícone da aba a partir de report/logo/cavalo.png
	@PYTHONUTF8=1 $(PYTHON) report/logo/gerar.py

.PHONY: assinatura
assinatura: ## gera o movimento do cavalo que mostra a assinatura dos criadores (Node e Edge ou Chrome)
	@PYTHONUTF8=1 $(PYTHON) report/pecas/gerar.py assinatura

.PHONY: pecas-conferir
pecas-conferir: ## monta em report/site/pecas as folhas para comparar as peças: ângulos, conjunto, silhuetas e tabuleiro
	@PYTHONUTF8=1 $(PYTHON) report/pecas/conferir.py

.PHONY: marca
marca: ## gera o banner do README e a imagem de compartilhamento em docs/img (precisa de Chrome ou Edge)
	$(PYTHON) docs/img/fonte/gerar_marca.py

.PHONY: site-ver
site-ver: ## serve o site gerado em http://localhost:8000
	@$(PYTHON) -m http.server 8000 -d report/site

##@ Ambiente

.PHONY: python-travar
python-travar: ## atualiza as dependências travadas, com hashes, do Python
	cd impls/python && uv pip compile requirements.in $(PYTHON_TRAVAR) -o requirements.txt
	cd impls/python && uv pip compile requirements-dev.in $(PYTHON_TRAVAR) -o requirements-dev.txt

.PHONY: editor-preparar
editor-preparar: ## instala os tipos de Node e Bun, para o editor não acusar erros falsos
	cd impls/node && npm ci --ignore-scripts --no-audit --no-fund
	cd impls/node-express && npm ci --ignore-scripts --no-audit --no-fund
	cd impls/node-hono && npm ci --ignore-scripts --no-audit --no-fund
	cd impls/bun && npm install --no-package-lock --ignore-scripts --no-audit --no-fund

.PHONY: parar
parar: ## para os containers e mantém os dados
	$(MEDICAO) --profile "*" stop

.PHONY: limpar
limpar: ## remove os containers e apaga os dados do banco
	$(MEDICAO) --profile "*" down --volumes
