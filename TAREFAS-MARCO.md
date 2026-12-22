# Tarefas do Marco

O que dá para fazer sem a máquina da medição. A medição oficial fica com o Igor, no i7-14700KF dele, seguindo o [plano de ação](PLANO-DE-ACAO.md).

**O que manda na ordem:** a medição leva cerca de 23 h e roda com o código congelado. Tudo que muda uma API, o runner ou a carga precisa entrar antes. Site, textos e posts podem vir depois.

## Antes da medição

### 1. Terminar a publicação no GitHub Pages
A branch `feat/site-github-pages` continua boa. Testada junto com a `main` atual, gera o site novo sem mudança no código.

- [ ] Atualizar a branch com a `main`. O único conflito é no `PLANO-DE-ACAO.md`, que foi reescrito: fica a versão da `main`
- [ ] Incluir `runner/bancada.py` nos `paths` do workflow: o site lê dali os nomes das stacks e dos cenários
- [ ] Abrir o pull request. Será a primeira execução do workflow; a parte que publica só roda depois do merge, com o Pages ativado e uma medição em `results/`

### 2. Revisar as sete APIs com olhos de fora
É a tarefa que mais protege o resultado: a crítica mais comum a um benchmark é "essa stack foi mal escrita". Comparar cada `impls/<stack>/` com as [regras de equidade](docs/equidade.md) e com o SQL da [especificação](spec/README.md).

- [ ] Alguma stack faz trabalho a mais, ou a menos, que as outras na mesma rota?
- [ ] O que está no README de cada uma é o que se usaria em produção?
- [ ] Há ajuste importante numa stack que faltou em outra? Olhar pool, comandos preparados, threads do bcrypt e limites do cliente HTTP
- [ ] Bun divide mal as conexões entre os dois processos (56% e 44% da CPU, num teste com 64 conexões). O Python usa o mesmo recurso do Linux: acontece com ele também?

Cada achado vira uma issue ou um pull request, com `make api-testar STACK=<stack>` passando.

### 3. Investigar o Go
Dois sinais apareceram nos testes no Windows e ainda não têm explicação:

- [ ] **S2:** forma fila perto de 24 mil req/s, com CPU sobrando
- [ ] **S6:** com 5 mil conversas, o p99 foi de 1230 ms, contra 1051 ms do Rust. O limite é 1,1 s

Dá para investigar em qualquer máquina, com `pprof` e `go tool trace`. Os números de lá não valem como resultado, mas a causa vale. Se for do código, corrigir; se for do runtime, explicar no README do Go.

### 4. Seguir o README do zero
- [ ] Num clone limpo, só com o que o [README](README.md) pede: `make api-testar`, `make ensaio STACKS=go` e `make site-simular`
- [ ] Corrigir no README o que faltou ou confundiu

### 5. Testar o site
Até agora ele só foi conferido no Edge, em tamanhos de tela simulados. Gerar com `make site-simular` e abrir com `make site-ver`.

- [ ] Firefox, Safari e um celular de verdade
- [ ] Só com o teclado, e com um leitor de tela
- [ ] Com dados faltando: apagar pastas de `report/simulado/`, gerar de novo com `python report/gerar.py report/simulado` e olhar de Explorar a Final
- [ ] Mostrar a três pessoas que não conhecem o projeto e anotar onde elas travam

### 6. Registrar os palpites
- [ ] Cada autor escreve, antes da medição, a ordem que espera em cada cenário e o motivo. O commit prova a data. Depois, a análise compara palpite e resultado, inclusive os erros

## Depois da medição

### 7. Conferir os resultados por conta própria
- [ ] Recalcular capacidade, medianas e faixas a partir dos JSON de `results/`, sem usar o código do runner, e comparar com o site
- [ ] Ler as rodadas descartadas e as marcadas por limite do k6 ou do Postgres. O motivo convence?

### 8. Escrever a análise de cada cenário
- [ ] O que aconteceu, por que, e o que não dá para concluir. O roteiro do que vigiar está no [plano de ação](PLANO-DE-ACAO.md#o-que-vigiar-nos-resultados). O Igor revisa

### 9. Posts
- [ ] O primeiro, "Escrevemos a mesma API sete vezes", com a enquete, não depende de resultado: dá para escrever já
- [ ] Dividir com o Igor os outros sete da [lista](PLANO-DE-ACAO.md#posts)

## Ideias que valem a pena

Nenhuma é obrigatória. As primeiras são as que mais acrescentam.

| Ideia | Por que é interessante | Quando |
|---|---|---|
| **Node × Bun × Deno com o mesmo app** | Hoje, Node e Bun diferem no runtime, no framework e no driver. A mesma API em Hono nos três mostraria quanto é só o runtime. O ponto de partida é `impls/node-hono` | Antes da medição, e aumenta o tempo dela: decidir com o Igor |
| **Site e metodologia em inglês** | O README já tem versão em inglês; o site e os documentos, não. Abre o projeto para muito mais gente | A qualquer momento |
| **Medir em outros processadores** | O runner só aceita Intel com núcleos P e E, então quem tem AMD não consegue repetir a medição. Aceitar outros mapas de núcleos torna o "reproduzível" mais verdadeiro. Cada máquina fica com a própria pasta de resultados, sem misturar | Depois da medição, para não mexer no runner agora |
| **Guia de contribuição** | A metodologia convida especialistas a mandar PRs, mas não há `CONTRIBUTING.md` nem modelo de issue | Antes de divulgar |
| **.NET como oitava stack** | É a ausência que mais gente deve notar. Os passos estão nos [testes de contrato](contract-tests/README.md#para-incluir-uma-stack) | Numa segunda edição: a regra é medir todas juntas |

## Fica com o Igor

- Todo o roteiro no Linux e a medição
- Ativar o Pages em Settings → Pages → Source: "GitHub Actions"
- Subir a [capa](docs/img/capa.png) em Settings → Social preview
- Revisar os pull requests e avisar quando o código for congelado

## Combinados

- Uma branch e um pull request por tarefa, com o CI passando
- Comando novo entra no `Makefile`
- Teste rápido não vira número publicado
- Commits sem linha de coautoria da IA: o uso está declarado no README
