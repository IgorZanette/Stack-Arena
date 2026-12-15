# Node

Fastify com `pg`, em TypeScript e sem ORM. As versões estão em [package.json](package.json), no `package-lock.json` e no [Dockerfile](Dockerfile).

```bash
make api-subir STACK=node   # http://localhost:8080
make api-testar STACK=node
```

| Arquivo | Conteúdo |
|---|---|
| `src/main.ts` | Início |
| `src/processos.ts` | Configuração, processos e encerramento |
| `src/api.ts` | Rotas e erros do contrato |
| `src/esquemas.ts` | Validação da entrada e serialização da saída |
| `src/banco.ts` | Pool, SQL de referência e transação |
| `src/validacao.ts` | Validação escrita à mão, usada só pelas variações do experimento |

## Escolhas

- **Dois processos, com 10 conexões cada.** O JavaScript de um processo usa um núcleo só, então são necessários dois para ocupar os 2 vCPUs. Se um cair, a API inteira encerra: seguir com metade da capacidade distorceria a medição em silêncio.
- **Esquemas do Fastify** para validar a entrada e gerar o JSON. A conversão automática de tipos está desligada, porque aceitaria `"1"` no lugar de `1`.
- **Conexões abertas na partida.** O `pg` só as abre sob demanda, o que cairia dentro da medição.
- **Comandos com nome**, que o `pg` prepara uma vez por conexão.
- **TypeScript sem etapa de build.** O Node executa os arquivos direto, e o `tsc` confere os tipos na construção da imagem.
- **Streaming com o `fetch` nativo**: o corpo do LLM vai direto para a resposta do Fastify, como um stream do Node.

## Experimento de frameworks

[node-express](../node-express) e [node-hono](../node-hono) são esta mesma API com outro framework. Elas importam daqui `processos.ts`, `banco.ts`, `erros.ts` e `validacao.ts`; uma mudança nesses arquivos vale para as três. Ficam fora da medição principal e são comparadas só entre si e com esta, no fim da medição.

## O que mudou em relação ao v1

No v1, o Node parecia lento porque todo o bcrypt passava pelas 4 threads padrão do libuv. Aqui são 2 threads por processo, uma por vCPU, e o login só é medido no S4, separado do resto. O Express deu lugar ao Fastify, como pediram nos comentários.
