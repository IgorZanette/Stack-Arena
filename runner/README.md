# Medição

## No dia a dia

| Comando | Para que serve | Tempo |
|---|---|---|
| `make runner-testar` | Regras e fluxo da medição, sem Docker | menos de 1 s |
| `make api-testar STACK=go` | Contrato, concorrência e consistência | ~15 s |
| `make ensaio STACKS=go` | A bancada inteira com carga baixa, sem gravar nada | ~2 min por stack |
| `make llm-calibrar TAXA=10000` | k6 e LLM falso sozinhos, para conferir que não limitam o S6 | ~1 min por taxa |
| `make codigo` | Linhas de código e dependências diretas | menos de 1 s |

Nenhum deles mede desempenho.

## Medição oficial

Só em Linux nativo, com tudo em commit e depois do [roteiro](../PLANO-DE-ACAO.md#roteiro-no-linux):

```bash
sudo cpupower frequency-set -g performance
make medir PASTA=minha-medicao
```

| Comando | O que mede | Tempo |
|---|---|---|
| `make medir` | Tudo, com os experimentos no fim | ~23 h |
| `make medir EXPERIMENTOS=nenhum` | Só as sete stacks | ~17 h |
| `make medir STACKS=go` | Só o Go, sem experimentos | ~2 h |
| `make medir STACKS=node EXPERIMENTOS=frameworks-node` | O Node e o experimento dele | |

O comando se recusa a começar fora do Linux nativo, com alterações sem commit, com o governador de CPU errado ou com [infra/nucleos.env](../infra/nucleos.env) diferente da máquina. Se for interrompido, o mesmo comando com a mesma `PASTA` continua de onde parou. Sem `PASTA`, o nome é a data do dia. `make painel` abre o Grafana em http://localhost:3000.

As etapas estão na [metodologia](../docs/metodologia.md), e os motivos, nas [decisões](../docs/decisoes.md). O S8 precisa do S5 medido antes, na mesma `PASTA`.

## Resultados

```
results/<pasta>/
├─ metadata.json               # datas, commit, máquina, núcleos, imagens, configuração e tamanho do código
├─ taxa-<cenário>.json         # capacidades e a taxa comum de cada grupo
├─ <stack>/<cenário>/
│  ├─ busca-1.json ... 3       # todas as taxas testadas (curva latência × vazão)
│  ├─ rodadas-<taxa>/          # uma pasta por taxa comum
│  │  ├─ rodada-1.json ... 3
│  │  └─ rodada-N.descartada-M # só se houver falha na medição
│  ├─ rodada-1.json ... 3      # S8: sobrecarga e janelas da recuperação
│  ├─ partida-1.json ... 3     # S7
│  └─ resumo.json              # mediana e dispersão, por grupo
└─ experimentos/<nome>/        # o mesmo formato, só com as stacks do experimento
```

Os grupos são `todas` e `sem-a-mais-lenta`. Uma rodada só é descartada por falha da medição, como o k6 acima de 60% de CPU. API lenta ou com erro é resultado e fica registrada.

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `bancada.py` | Stacks, cenários, experimentos, SLO e tempos: o que se muda para mudar a medição |
| `medir.py` | Comando e ordem das etapas |
| `medicao.py` | Uma stack num cenário: busca, rodada, partida e saturação |
| `regras.py` | Busca da capacidade, SLO, grupos, validação e resumos |
| `ambiente.py` | Docker, Prometheus e dados da máquina |
| `tabelas.py` | Resultados no terminal |
| `codigo.py` | Linhas de código e dependências |
| `../load/carga.js` | Carga dos cenários no k6 |
