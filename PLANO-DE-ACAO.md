# Plano de ação

O que falta fazer. Os motivos das escolhas técnicas estão em [docs/decisoes.md](docs/decisoes.md). O que pode andar em paralelo, sem a máquina da medição, está em [TAREFAS-MARCO.md](TAREFAS-MARCO.md).

## Roteiro no Linux

As sete stacks, os oito cenários, os três experimentos e os testes estão prontos. Falta o que só o Linux nativo responde. A ordem importa: cada passo pode mudar a configuração dos seguintes.

1. **Máquina.** Instalar Docker, `make`, Python 3 e Git. Conferir com `lscpu --extended` se o mapa de [infra/nucleos.env](infra/nucleos.env) bate: CPUs 0 a 15 são os núcleos P, em pares de irmãos; 16 a 27, os E. Rodar `sudo modprobe sch_netem`, usado pelo experimento do banco remoto.
2. **Ambiente.** `sudo cpupower frequency-set -g performance`, processos do sistema fora dos núcleos da API e `make verificar`.
3. **Gerador.** `make llm-calibrar`: o p99 do LLM direto deve ficar perto de 1 s. Conferir o limite de 60% de CPU do k6 com um segundo k6 medindo em paralelo.
4. **Teto do k6.** `make ensaio STACKS="go rust" CENARIOS=S2` e uma busca curta do S2 com os dois. Se o k6 chegar ao limite antes deles, a ordem entre as mais rápidas sai indefinida ("≥ valor"). Nesse caso, decidir antes de medir: mais núcleos para o k6, ou aceitar e explicar.
5. **Validação com o Go.** Buscas e rodadas precisam sair próximas entre si. Descobrir por que o Go forma fila no S2 com CPU sobrando: apareceu no Windows, a 24 mil req/s.
6. **Ensaio completo.** `make ensaio`, com tudo: cerca de 25 min. O build da Java nativa leva uns 3 min e pede alguns GB de memória.
7. **Medição.** Congelar o código, commitar e rodar `make medir PASTA=<nome>`: cerca de 23 h, que podem ser várias noites com a mesma `PASTA`.

### O que vigiar nos resultados

- **k6 no teto** é o risco mais provável, no S2 e no S5 das stacks mais rápidas.
- **Postgres com 2 núcleos** pode limitar antes das stacks no S3 e no S5. O runner marca; a regra é dar mais CPU a ele e medir todas de novo.
- **S6.** No Windows, a 5 mil conversas, o Go ficou com p99 de 1230 ms, acima do SLO de 1,1 s, e o Rust com 1051 ms.
- **Frameworks no Node.** O Fastify valida e gera o JSON por esquemas; Express e Hono, não. O texto precisa dizer que cada um foi comparado do jeito que vem.
- **Java nativa.** O GraalVM Community só tem o coletor Serial. Se a capacidade cair muito, essa é a explicação a dar.
- **Banco remoto.** O RTT medido deve ficar perto de 1,1 ms. Se a diferença entre as stacks encolher, isso é resultado, não falha.
- **3 repetições.** Só vale diferença maior que a faixa entre elas.

## Depois da medição

- [ ] Refazer as rodadas inválidas e conferir CPU do k6, requisições perdidas, consistência e dispersão
- [ ] `make site PASTA=<nome>` e conferir os textos automáticos com os números reais
- [ ] Subir `report/VERSAO` para 1.0.0, conferir que a medição substituiu a prévia no GitHub Pages e ver a imagem do link no LinkedIn
- [ ] Tirar "prévia" do selo e do aviso no topo do `README.md`, do `README.en.md` e do README do perfil
- [ ] Subir a capa em Settings → Social preview, no GitHub
- [ ] Escrever a análise de cada cenário

## Posts

Um número por post, sempre com a condição ("2 vCPUs, mesmo contrato") e o empate, quando houver. Só se anuncia o que está pronto.

1. Antes dos resultados: "Escrevemos a mesma API sete vezes", com uma enquete
2. O mix realista: qual aguenta mais, e as limitações
3. Vale trocar Python ou Java por Go?
4. Sobrecarga: quem cai com elegância
5. Partida e memória: serverless, com a Java nativa ao lado da JVM
6. Quantas conversas de IA cabem em 1 GB
7. Zig, e se o framework pesa mais que a linguagem
8. O banco em outra máquina: a diferença continua?

## Ideias para depois

Limite de 256 MB de memória, 1 e 4 vCPUs, Node × Bun × Deno com o mesmo app, variação do pool, banco remoto a 0,3 e 3 ms, ORM × SQL puro, Python sem GIL e .NET.
