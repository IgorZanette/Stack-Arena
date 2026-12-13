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

Para cada stack e cenário, ele:

1. Busca a capacidade: dobra a taxa até sair do SLO e depois divide o intervalo ao meio, até 5% de precisão.
2. Faz 5 rodadas a 90% da capacidade. Cada uma tem banco restaurado, API nova, 60 s de aquecimento e 60 s de medição.
3. Confere os dados do banco depois das rodadas com escrita.

São de 15 a 20 minutos por par de stack e cenário, ou cerca de 4 horas para as quatro stacks. Se for interrompido, o mesmo comando, com a mesma `PASTA`, continua de onde parou. Sem `PASTA`, o nome é a data do dia; se a medição for passar da meia-noite, escolha um nome.

Para acompanhar, `make painel` abre o Grafana em http://localhost:3000.

## Resultados

```
results/<pasta>/
├─ metadata.json               # commit, máquina, núcleos, imagens e configuração
└─ <stack>/<cenário>/
   ├─ busca.json               # todas as taxas testadas (curva latência × vazão)
   ├─ rodada-1.json ... 5
   ├─ rodada-N.descartada-M    # só se houver falha na medição
   └─ resumo.json              # mediana e dispersão
```

Uma rodada só é descartada por falha da medição, como o k6 acima de 80% de CPU. API lenta ou com erro é resultado e fica registrada.

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `regras.py` | SLO, busca da capacidade, validação e conferência dos núcleos |
| `ambiente.py` | Docker, Prometheus e dados da máquina |
| `medir.py` | Ordem das etapas e gravação dos resultados |
| `../load/carga.js` | Carga dos cenários no k6 |
