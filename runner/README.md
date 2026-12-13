# Medição

## No dia a dia

| Comando | Para que serve | Tempo |
|---|---|---|
| `make runner-testar` | Regras e fluxo da medição, sem Docker | menos de 1 s |
| `make api-testar STACK=go` | Contrato, concorrência e consistência | ~15 s |
| `make ensaio STACKS=go` | A esteira inteira com carga baixa, sem gravar nada | ~1 min |

Nenhum deles mede desempenho.

## Medição oficial

Só no fim da entrega, no Linux nativo e com tudo em commit:

```bash
sudo cpupower frequency-set -g performance
make medir
```

`make medir` se recusa a começar se o sistema não for Linux nativo, se o mapa de [infra/nucleos.env](../infra/nucleos.env) estiver errado, se o governador de CPU não for `performance` ou se houver alterações sem commit.

Para cada cenário, ele:

1. Busca a capacidade de cada stack 3 vezes: aumenta a taxa até sair do SLO e depois divide o intervalo ao meio, até 5% de precisão.
2. Faz 5 rodadas de cada stack na mesma taxa, 70% da capacidade da mais lenta. Cada uma tem banco restaurado, API nova, 60 s de aquecimento e 60 s de medição.
3. Confere os dados do banco depois das rodadas com escrita.

As stacks se alternam a cada repetição. O S1 pula a busca e usa a taxa fixa de 10 mil req/s. Os motivos estão em [docs/decisoes.md](../docs/decisoes.md).

Stacks que aparecem no mesmo gráfico precisam ser medidas juntas. Para a Entrega 1:

```bash
make medir STACKS="go rust node bun"
```

São cerca de 5 horas para as quatro stacks. Se for interrompido, o mesmo comando, com a mesma `PASTA`, continua de onde parou. Sem `PASTA`, o nome é a data do dia; se a medição for passar da meia-noite, escolha um nome.

Para acompanhar, `make painel` abre o Grafana em http://localhost:3000.

## Resultados

```
results/<pasta>/
├─ metadata.json               # commit, máquina, núcleos, imagens e configuração
├─ taxa-<cenário>.json         # taxa comum das rodadas e de onde ela saiu
└─ <stack>/<cenário>/
   ├─ busca-1.json ... 3       # todas as taxas testadas (curva latência × vazão)
   ├─ rodada-1.json ... 5
   ├─ rodada-N.descartada-M    # só se houver falha na medição
   └─ resumo.json              # mediana e dispersão
```

Uma rodada só é descartada por falha da medição, como o k6 acima de 60% de CPU. API lenta ou com erro é resultado e fica registrada.

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `regras.py` | SLO, busca da capacidade, validação e conferência dos núcleos |
| `ambiente.py` | Docker, Prometheus e dados da máquina |
| `medir.py` | Ordem das etapas e gravação dos resultados |
| `../load/carga.js` | Carga dos cenários no k6 |
