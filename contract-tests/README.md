# Testes de contrato

Os mesmos para todas as stacks. `make api-testar STACK=go` restaura o banco, sobe a API e roda quatro etapas:

| Etapa | O que verifica |
|---|---|
| Contrato (`*.hurl`) | Status, formato, valores e erros de cada endpoint |
| Streaming (`streaming.sh`) | Os tokens do LLM chegam aos poucos, e não todos no fim |
| Concorrência (`concorrencia.js`) | 50 clientes disputando 20 contas por 3 s, só com respostas previstas |
| Consistência (`spec/db/consistencia.sql`) | Saldo igual à soma das transações, sem passar do limite |

Contrato, concorrência e consistência são necessárias juntas. Uma versão do Go que lia o saldo e gravava depois passou nas duas primeiras sem nenhum erro; só a consistência a reprovou, nas 20 contas.

Os números da etapa de concorrência **não são resultado de benchmark**: não há isolamento de CPU, aquecimento nem repetição.

## Para incluir uma stack

1. Criar `impls/<stack>/` com um `Dockerfile` que atenda na porta de `PORT`.
2. Incluir o serviço `api-<stack>` em `infra/compose.yaml`, copiando o do Go.
3. Incluir `api-<stack>: *medicao` em `infra/compose.medicao.yaml`.
4. Incluir a stack em `STACKS`, em `runner/bancada.py`, e os arquivos dela em `runner/codigo.py`.
5. Incluir a stack em `matrix.stack`, no CI, e a peça dela em `report/pecas/pecas.mjs`.
6. Conferir com `make api-testar STACK=<stack>` e `make ensaio STACKS=<stack>`.
