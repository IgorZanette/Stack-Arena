# Site

Gera uma página estática com os gráficos de uma medição. É um arquivo só, `report/site/index.html`, com os dados embutidos, sem dependências e pronto para o GitHub Pages.

| Comando | Para que serve |
|---|---|
| `make site PASTA=2027-01-10` | Gera o site a partir de `results/2027-01-10` |
| `make site-simular` | Gera o site com resultados inventados, para desenvolver antes da medição |
| `make site-ver` | Serve o site em http://localhost:8000 |

Com dados simulados, o site avisa no topo e em cada gráfico. `report/site/` e `report/simulado/` não vão para o Git.

`?tema=claro` ou `?tema=escuro` no endereço fixa o tema, por exemplo para tirar um print.

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `gerar.py` | Lê os resumos e as buscas da pasta de resultados e preenche o modelo |
| `modelo.html` | A página: estilos, gráficos em SVG e interação, em JavaScript sem bibliotecas |
| `simular.py` | Resultados falsos, no mesmo formato do runner |

## Como os gráficos foram pensados

- **Uma cor só nas barras.** As stacks são nomes, sem ordem natural; o nome fica ao lado de cada barra. Colorir cada uma gastaria a cor num dado que o rótulo já mostra.
- **Barra é a mediana; a linha fina vai da menor à maior repetição.** Diferenças dentro dessa faixa não são vitória. O plano previa um boxplot, mas com 3 repetições não há quartis: a caixa seria inventada.
- **Custo relativo** é a capacidade da melhor stack no S5 dividida pela de cada uma: quantas vezes mais máquinas ela precisa para a mesma carga. Não há valor em reais, que dependeria da nuvem.
- **Tipo de execução** (compilada, JIT ou interpretada) aparece na dica e na tabela, e o filtro permite comparar só as compiladas ou só as com JIT.
- **Ordenadas da melhor para a pior**, com "maior é melhor" ou "menor é melhor" no subtítulo.
- **Na curva de latência, uma stack em destaque e as outras em cinza.** Sete cores na mesma curva não se distinguem.
- **Toda informação tem outro caminho além do gráfico**: a tabela de cada gráfico, e a dica por teclado (Tab nas barras, setas na curva).
- **Modo escuro com cores próprias**, conferidas contra o fundo escuro, e não uma inversão.
- **Experimentos numa seção à parte**, no fim, com o nome do que muda em cada versão (Fastify, Express, Hono). Eles não passam pelo filtro de stacks nem entram nos outros gráficos, que comparam uma implementação por stack.
