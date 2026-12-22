# Node com Hono

Variação da [API em Node](../node) para o experimento Express × Fastify × Hono. Fica fora da medição principal: é comparada só com as outras duas versões do Node, no S1, no S2 e no S5. As versões estão em [package.json](package.json), no `package-lock.json` e no [Dockerfile](Dockerfile).

```bash
make api-subir STACK=node-hono   # http://localhost:8080
make api-testar STACK=node-hono
```

| Arquivo | Conteúdo |
|---|---|
| `src/main.ts` | Início |
| `src/api.ts` | Rotas e erros do contrato, com Hono |
| `../node/src/` | Processos, banco e erros, comuns às três versões |
| `../node-variacoes/validacao.ts` | Validação do corpo, comum ao Express e ao Hono |

## Escolhas

- **Só o framework muda.** Processos, pool, SQL, bcrypt e encerramento vêm de `impls/node/src`. A imagem é construída a partir de `impls/`, e o [Dockerfile.dockerignore](Dockerfile.dockerignore) deixa entrar só o código comum e o desta pasta.
- **O mesmo Hono da stack Bun**, 5.0.2, com o adaptador `@hono/node-server`. As rotas são quase as mesmas da [versão em Bun](../bun/src/api.ts).
- **Limite de corpo de 64 KB**, com o `bodyLimit` do Hono, como nas outras duas versões, e a validação escrita à mão de `validacao.ts`.
- **Streaming com o `fetch` nativo**, devolvendo o corpo do LLM como `Response`. O sinal da requisição cancela a chamada ao LLM se o cliente desistir.
