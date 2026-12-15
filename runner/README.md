# Medição

## No dia a dia

| Comando | Para que serve | Tempo |
|---|---|---|
| `make runner-testar` | Regras e fluxo da medição, sem Docker | menos de 1 s |
| `make api-testar STACK=go` | Contrato, concorrência e consistência | ~15 s |
| `make ensaio STACKS=go` | A esteira inteira com carga baixa, sem gravar nada | ~2 min por stack |
| `make llm-calibrar TAXA=10000` | k6 e LLM falso sozinhos, para conferir que não limitam o S6 | ~1 min por taxa |

Nenhum deles mede desempenho.

## Medição oficial

Só no fim, no Linux nativo e com tudo em commit:

```bash
sudo cpupower frequency-set -g performance
make llm-calibrar   # o p99 deve ficar perto de 1 s, sem CPU acima de 60%
make medir
```

`make medir` se recusa a começar se o sistema não for Linux nativo, se o mapa de [infra/nucleos.env](../infra/nucleos.env) estiver errado, se o governador de CPU não for `performance` ou se houver alterações sem commit.

Para cada cenário de capacidade (S2 a S6), ele:

1. Busca a capacidade de cada stack 3 vezes: aumenta a taxa até sair do SLO e depois divide o intervalo ao meio, até 5% de precisão.
2. Faz 3 rodadas de cada stack na taxa comum de cada grupo: 70% da capacidade da mais lenta do grupo. Os grupos são todas as stacks e as quatro da Entrega 1 (`GRUPOS`, em `medir.py`), para que as rápidas não sejam comparadas só na taxa do Python. Cada rodada tem banco restaurado, API nova, 60 s de aquecimento e 60 s de medição.
3. Confere os dados do banco depois das rodadas com escrita.

As stacks se alternam a cada repetição. O S1 pula a busca e usa a taxa fixa de 10 mil req/s. O S4 aceita p99 de até 500 ms, e o S6, conversas de até 1,1 s.

Os outros dois são diferentes:

- **S8:** 3 rodadas por stack, a partir da capacidade dela no S5. Aquece a 50% dessa capacidade, passa para 150% por 60 s e volta a 50%, medindo a recuperação em janelas de 5 s. Precisa do S5 medido antes, na mesma `PASTA`.
- **S7:** 3 partidas por stack, sem carga: tempo até a 1ª resposta, RAM ociosa depois de 10 s e tamanho da imagem.

Depois de todos os cenários vêm os **experimentos** (`EXPERIMENTOS`, em `medir.py`): a stack de base e variações dela, medidas nos mesmos passos, com taxa comum só delas. O primeiro, `frameworks-node`, compara Fastify (`node`), Express (`node-express`) e Hono (`node-hono`) no S1, no S2 e no S5. As variações nunca entram na medição principal.

| Comando | O que mede |
|---|---|
| `make medir` | Tudo, e os experimentos no fim |
| `make medir STACKS=go` | Só o Go, sem experimentos |
| `make medir EXPERIMENTOS=nenhum` | Tudo, sem experimentos |
| `make medir STACKS=node EXPERIMENTOS=frameworks-node` | O Node e o experimento dele |

Os motivos estão em [docs/decisoes.md](../docs/decisoes.md).

A medição é uma só, com todas as stacks, e serve a todas as entregas: `make medir` inclui toda stack que tenha Dockerfile, menos as variações dos experimentos. Com as sete e todos os cenários, são cerca de 16 horas: perto de 2 horas por stack, mais umas 2h30 das rodadas do grupo da Entrega 1. O experimento de frameworks soma umas 2h30, perto de 50 minutos por versão do Node, e leva o total a cerca de 18h30. Se for interrompido, o mesmo comando, com a mesma `PASTA`, continua de onde parou. Sem `PASTA`, o nome é a data do dia; se a medição for passar da meia-noite, escolha um nome.

Para acompanhar, `make painel` abre o Grafana em http://localhost:3000.

## Resultados

```
results/<pasta>/
├─ metadata.json               # commit, máquina, núcleos, imagens e configuração
├─ taxa-<cenário>.json         # capacidades, grupos e a taxa comum de cada um
├─ <stack>/<cenário>/
│  ├─ busca-1.json ... 3       # todas as taxas testadas (curva latência × vazão)
│  ├─ rodadas-<taxa>/          # uma pasta por taxa comum; grupos com a mesma taxa a dividem
│  │  ├─ rodada-1.json ... 3
│  │  └─ rodada-N.descartada-M # só se houver falha na medição
│  ├─ rodada-1.json ... 3      # S8: sobrecarga e janelas da recuperação
│  ├─ partida-1.json ... 3     # S7
│  └─ resumo.json              # mediana e dispersão, por grupo
└─ experimentos/<nome>/        # o mesmo formato, só com as stacks do experimento
```

Uma rodada só é descartada por falha da medição, como o k6 acima de 60% de CPU. API lenta ou com erro é resultado e fica registrada.

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `regras.py` | SLO, busca da capacidade, validação e conferência dos núcleos |
| `ambiente.py` | Docker, Prometheus e dados da máquina |
| `medir.py` | Ordem das etapas e gravação dos resultados |
| `../load/carga.js` | Carga dos cenários no k6 |
