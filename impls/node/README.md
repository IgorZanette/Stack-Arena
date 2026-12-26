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
| `src/conta.ts` | Leitura do id da conta |

## Escolhas

- **Dois processos, com 10 conexões cada.** O JavaScript de um processo usa um núcleo só, então são necessários dois para ocupar os 2 vCPUs. Se um cair, a API inteira encerra: seguir com metade da capacidade distorceria a medição em silêncio.
- **Esquemas do Fastify** para validar a entrada e gerar o JSON. A conversão automática de tipos está desligada, porque aceitaria `"1"` no lugar de `1`.
- **1 thread do libuv por processo** para o bcrypt. Com os 2 processos, é no máximo um hash por vCPU ao mesmo tempo, como nas outras stacks. O padrão, de 4 por processo, faria 8 hashes dividirem os 2 núcleos.
- **Conexões abertas na partida.** O `pg` só as abre sob demanda, o que cairia dentro da medição.
- **Comandos com nome**, que o `pg` prepara uma vez por conexão.
- **TypeScript sem etapa de build.** O Node executa os arquivos direto, e o `tsc` confere os tipos na construção da imagem.
- **Streaming com o `fetch` nativo**: o corpo do LLM vai direto para a resposta do Fastify, como um stream do Node.

## Experimento de frameworks

[node-express](../node-express) e [node-hono](../node-hono) são esta mesma API com outro framework. Elas importam daqui `processos.ts`, `banco.ts`, `conta.ts` e `erros.ts`, e dividem a validação de `../node-variacoes/validacao.ts`. Uma mudança nesses arquivos vale para todas.
