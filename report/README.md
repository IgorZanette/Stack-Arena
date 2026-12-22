# Site

Gera uma página estática com os resultados de uma medição: `report/site/index.html`, com dados, fontes, imagens e scripts embutidos, sem dependências e pronta para o GitHub Pages. Só o movimento do cavalo, na abertura, vai num arquivo à parte, que a página pede quando alguém chega ao botão.

| Comando | Para que serve |
|---|---|
| `make site PASTA=2027-01-10` | Gera o site a partir de `results/2027-01-10` |
| `make site` | Gera o site da medição terminada mais recente em `results/` |
| `make site-simular` | Gera o site com resultados inventados, para desenvolver antes da medição |
| `make site-ver` | Serve o site em http://localhost:8000 |
| `make paleta` | Confere se as cores das stacks se distinguem, também com daltonismo |
| `make pecas` | Refaz as fotos e os ícones das peças de xadrez |
| `make pecas-conferir` | Monta as folhas para comparar as peças |
| `make assinatura` | Refaz o movimento do cavalo que mostra a assinatura dos criadores |
| `make logo` | Refaz a logo do topo e o ícone da aba |
| `make marca` | Refaz o banner do README e a imagem de compartilhamento, em `docs/img` |

`report/site/` e `report/simulado/` não vão para o Git.

## Publicação

O workflow `.github/workflows/site.yml` publica o site no GitHub Pages:

- **Push na `main`** que mexe em `results/`, `report/` ou `runner/bancada.py`: publica a medição terminada mais recente, a que tem `fim` no `metadata.json`. Enquanto não houver uma, publica a prévia, com números inventados.
- **Pull request**: só confere que o site gera, nunca publica.
- **Manual**, em Actions → Site → Run workflow: publica a pasta informada, ou a mais recente.

A prévia mostra "Simulação" no topo o tempo todo, e a primeira medição oficial a substitui sozinha. O repositório precisa de Settings → Pages → Source em "GitHub Actions".

## Arquivos

| Caminho | Conteúdo |
|---|---|
| `gerar.py` | Lê a pasta de resultados e junta tudo num HTML |
| `VERSAO` | A versão mostrada no topo |
| `simular.py` | Resultados falsos, no mesmo formato do runner |
| `pagina/` | A página: `index.html`, `estilo.css` e um script por seção, em JavaScript sem bibliotecas |
| `paleta.py` | Os limites de cor e a conferência deles |
| `pecas/` | As peças em 3D (three.js, só na geração) e as imagens que saem delas |
| `logo/` | A logo original e os tamanhos usados no site |
| `fontes/` | Cinzel, Inter e JetBrains Mono, recortadas para o alfabeto latino, com as licenças OFL |

`gerar.py` junta os scripts na ordem de `SCRIPTS`. Eles dividem o mesmo escopo: nomes de funções e de classes não podem se repetir.

## A página

| Seção | O que responde |
|---|---|
| Abertura | O que é, quando foi medido e a capacidade de cada stack no mix realista |
| Arena e Confronto | Duas stacks frente a frente, num dos oito cenários |
| Explorar | As sete stacks em qualquer cenário e medida, com a cauda da latência |
| Limites | O que cada uma ainda entrega com 150% da própria capacidade (S8) |
| Custo | Máquinas para 100 mil req/s, partida, memória, imagem e código |
| Experimentos | Frameworks do Node, Java nativo e banco remoto, fora dos outros gráficos |
| Final | A medida principal de cada cenário, para todas, e os dados brutos |
| Método | A animação da bancada, a ficha da medição, as regras e as ressalvas |

O par e o cenário escolhidos ficam no endereço (`?a=rust&b=go&cenario=S5`), para compartilhar um confronto.

## Versão

`VERSAO` guarda a versão do projeto, no formato do [SemVer](https://semver.org/lang/pt-BR/). Ela aparece ao lado do nome, no topo. Enquanto começar com zero, a abertura mostra "Em desenvolvimento". A `1.0.0` é a da primeira medição oficial, e a etiqueta some sozinha.

## Regras dos gráficos

- **A peça é identidade, não colocação.** Go é o rei, Rust a rainha, Zig o cavalo, Java a torre, Node.js o bispo, Bun e Python os peões.
- **A cor é da stack**, a mesma na página inteira: ouro no Go, rubi no Rust, aço no Zig, cobre no Java, jade no Node.js, marfim no Bun e ametista no Python. O nome ou a peça está sempre ao lado.
- **A força da cor é destaque ou desempenho.** Nas barras e torres, a cor é cheia nas duas do confronto e apagada nas outras. No Tabuleiro final, quanto mais forte a casa, mais perto da melhor.
- **O lado é posição.** O A fica à esquerda e o B à direita, sempre com o rótulo.
- **O bordô e o dourado da marca ficam na interface**: escolha, foco e avisos. O rubi do Rust e o ouro do Go são tons mais claros, só deles.
- **Apontar compara.** Com o mouse ou o teclado numa stack, ela acende em todos os gráficos da seção. Em Explorar, a coluna da direita mostra a diferença para ela; sem apontar, a referência é o lado A.
- **A barra é a mediana; o traço claro vai da menor à maior repetição.** Se a faixa de uma stack encosta na da primeira, aparece "≈ 1º": é empate.
- **As frases saem dos dados**, sem número escrito à mão. Sem dado, a seção ou a barra diz o que faltou.
- **Simulação e medição oficial não se confundem.** Com dados inventados, o topo diz "Simulação" o tempo todo e a abertura diz que a medição está pendente.
- **A medição tem data**, no topo e na ficha. Depois de 12 meses, um aviso pede para rodar de novo.
- **A animação da bancada usa números inventados**, e o desenho diz isso. Cada quadro sai só do tempo (`quadro(t)`), por isso dá para pausar e pular de passo.
