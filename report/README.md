# Site

Gera uma página estática com os gráficos de uma medição. É um arquivo só, `report/site/index.html`, com os dados, as fontes e a animação embutidos, sem dependências e pronto para o GitHub Pages.

| Comando | Para que serve |
|---|---|
| `make site PASTA=2027-01-10` | Gera o site a partir de `results/2027-01-10` |
| `make site` | Gera o site da medição terminada mais recente em `results/` |
| `make site-simular` | Gera o site com resultados inventados, para desenvolver antes da medição |
| `make site-ver` | Serve o site em http://localhost:8000 |
| `make marca` | Gera a marca, o banner do README e a imagem de compartilhamento em `docs/img` |

Com dados simulados, o site avisa no topo e em cada gráfico. `report/site/` e `report/simulado/` não vão para o Git.

`?tema=claro` ou `?tema=escuro` no endereço fixa o tema, por exemplo para tirar um print. `?animacao=41` para a animação no segundo 41, para conferir um quadro.

## Publicação

O workflow `.github/workflows/site.yml` publica o site no GitHub Pages:

- **Push na `main`** que mexe em `results/` ou `report/`: publica a medição terminada mais recente, a que tem `fim` no `metadata.json`. Sem medição terminada, só confere que o site gera com dados simulados, sem publicar.
- **Pull request** que mexe em `report/`: só confere, nunca publica.
- **Manual**, em Actions → Site → Run workflow: publica a pasta informada, ou a mais recente.

Dados simulados nunca vão para o Pages, porque não ficam em `results/`. Para funcionar, o repositório precisa de Settings → Pages → Source em "GitHub Actions".

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `gerar.py` | Lê os resumos e as buscas da pasta de resultados e preenche o modelo |
| `modelo.html` | A página: estilos, marca, gráficos em SVG e interação, em JavaScript sem bibliotecas |
| `animacao.js` | A animação "Uma volta pela bancada", embutida na página |
| `simular.py` | Resultados falsos, no mesmo formato do runner |
| `fontes/` | IBM Plex Sans e IBM Plex Mono, e a Unbounded da palavra STACK ARENA, recortadas para o alfabeto latino, com as licenças OFL |

## A página

Segue a ordem das dúvidas de quem chega: a pergunta no topo, com a data e as sete stacks em órbita da marca; logo abaixo, a ficha da medição; quatro destaques calculados dos dados; um cartão por stack (versão, bibliotecas, modelo de execução); o placar geral; a animação; e as seções 01 Capacidade, 02 Mesma carga, 03 Sobrecarga, 04 Partida, 05 Código e 06 Experimentos. Os textos dos destaques ("5,7× a capacidade de Python") saem dos dados, sem nada escrito à mão.

O tema escuro é o padrão; o claro fica no botão e é lembrado no navegador. As superfícies são neutras: o roxo da marca fica no que é interativo ou selecionado, e as cores das linguagens, nos dados. Texto e títulos em IBM Plex Sans; números e rótulos em IBM Plex Mono. Só a palavra STACK ARENA usa a Unbounded, com degradê no ARENA.

## A data da medição

Um benchmark envelhece: daqui a um ou dois anos, os runtimes e as bibliotecas terão versões novas. Por isso a data aparece em quatro lugares, todos lidos do `metadata.json` (`inicio` e `fim`, gravados pelo runner):

- **No topo**, ao lado do título: "Medição de janeiro de 2027".
- **Na ficha**, logo abaixo da abertura: o período ("8 a 11 de janeiro de 2027"), a idade, a máquina, o sistema, os limites de cada API, a carga, o critério, as repetições e o commit.
- **Em cada gráfico**, no canto de baixo: "Stack Arena · medição de jan. de 2027", para um print não circular sem data.
- **No rodapé**, com o commit e a CPU.

Depois de 12 meses, a data do topo fica âmbar com a idade ("há 2 anos") e um aviso no início da página pede para rodar de novo antes de decidir. As datas aparecem no fuso de São Paulo. Com dados simulados, o topo diz "Prévia" e a ficha avisa que as datas também são inventadas.

## A animação

Uma volta de 115 s pela bancada, em sete passos: preparação, busca da capacidade, rodadas na mesma taxa, conferência dos saldos, sobrecarga (S8), partida (S7) e resultados. À esquerda, o caminho das requisições, a API na cor da stack, a fase (aquecendo ou medindo) com cronômetro e a CPU de cada parte, com os limites que invalidam uma medida. Embaixo, o terminal do runner. À direita, o gráfico de cada passo.

- **Os números são inventados** e o desenho diz isso. Ela explica o método; os resultados estão nos gráficos.
- **Cada quadro sai só do tempo**: `quadro(t)` devolve o SVG do segundo `t`. Por isso dá para pausar, pular de passo e tirar um print de qualquer momento.
- **Toca só quando está na tela**, e começa parada para quem pede menos movimento no sistema.
- **O texto de cada passo** também vai para leitores de tela.

## Como os gráficos foram pensados

- **Cada stack tem a cor da linguagem e sempre leva o nome ou o selo ao lado.** Sete cores não se distinguem só pela cor, principalmente para quem tem daltonismo; a cor ajuda a achar, o rótulo identifica.
- **Barra é a mediana; a linha fina vai da menor à maior repetição.** Diferenças dentro dessa faixa não são vitória: quando a faixa de uma stack encosta na da primeira, aparece "≈ 1º". Com 3 repetições não há quartis, por isso não há boxplot.
- **Gráficos lado a lado**, em duas ou três colunas, para comparar cenários e medidas sem rolar. Em telas estreitas, viram uma coluna.
- **Máquinas para 100 mil req/s** é a carga dividida pela capacidade no S5, em unidades: o custo relativo sem precisar de preço de nuvem.
- **Placar geral em mapa de calor:** quanto mais forte a cor, mais perto da melhor naquele teste; o contorno marca a melhor.
- **A cauda** mostra p50, p99 e p99,9 de cada stack na mesma taxa, em escala log.
- **A linha do tempo** mostra o p99 a cada 5 s desde a partida da API, com o aquecimento marcado: é onde aparecem o JIT e as pausas de GC.
- **Nas linhas e curvas, uma stack em destaque e as outras em cinza.** Sete cores na mesma linha não se distinguem. Clicar numa stack no cartão, no placar ou nos botões do gráfico destaca ela nas linhas e curvas.
- **Dispersões** (partida × memória, código × capacidade) marcam o canto bom e evitam rótulos sobrepostos.
- **Tipo de execução** (compilada, JIT ou interpretada) aparece no cartão da stack, na dica e na tabela.
- **Toda informação tem outro caminho além do gráfico**: a tabela de cada gráfico, e a dica por teclado (Tab nas barras, setas na curva).
- **Tema claro com cores próprias**, mais escuras para contrastar com o fundo branco, e não uma inversão.
- **Experimentos numa seção à parte**, no fim, um bloco por experimento, com o nome do que muda em cada versão (Fastify, Express, Hono; JVM, Nativo). Eles não entram nos outros gráficos, que comparam uma implementação por stack. O do banco remoto mede as próprias stacks, então segue o filtro de stacks e mostra, atrás de cada barra, a capacidade com o banco ao lado, numa barra clara.
