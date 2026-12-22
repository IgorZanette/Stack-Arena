# Node com Express

Variação da [API em Node](../node) para o experimento Express × Fastify × Hono. Fica fora da medição principal: é comparada só com as outras duas versões do Node, no S1, no S2 e no S5. As versões estão em [package.json](package.json), no `package-lock.json` e no [Dockerfile](Dockerfile).

```bash
make api-subir STACK=node-express   # http://localhost:8080
make api-testar STACK=node-express
```

| Arquivo | Conteúdo |
|---|---|
| `src/main.ts` | Início |
| `src/api.ts` | Rotas e erros do contrato, com Express |
| `../node/src/` | Processos, banco e erros, comuns às três versões |
| `../node-variacoes/validacao.ts` | Validação do corpo, comum ao Express e ao Hono |

## Escolhas

- **Só o framework muda.** Processos, pool, SQL, bcrypt e encerramento vêm de `impls/node/src`. A imagem é construída a partir de `impls/`, e o [Dockerfile.dockerignore](Dockerfile.dockerignore) deixa entrar só o código comum e o desta pasta.
- **Express 5**, que passa ao tratamento de erros as promessas rejeitadas das rotas, sem pacote extra.
- **Sem ETag e sem `X-Powered-By`.** O ETag calcularia um hash de cada resposta para um cache que o contrato não tem.
- **`express.json` com limite de 64 KB**, como o Fastify, e a validação escrita à mão de `validacao.ts`, porque o Express não tem esquemas.
- **Streaming com o `fetch` nativo e `pipeline`**, que cancela a leitura do LLM se o cliente desistir.
