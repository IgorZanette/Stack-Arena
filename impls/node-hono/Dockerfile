# Construída a partir de impls/, para usar o código comum com a versão com Fastify.
# O node-hono/Dockerfile.dockerignore deixa passar só o que a imagem usa.
FROM node:26.15.0-slim AS build
WORKDIR /app
COPY node-hono/package.json node-hono/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY node/src/processos.ts node/src/banco.ts node/src/erros.ts node/src/conta.ts node/src/
COPY node-variacoes node-variacoes
COPY node-hono/tsconfig.json node-hono/
COPY node-hono/src node-hono/src
# O Node executa o TypeScript direto, ignorando os tipos. Quem os confere é o tsc.
RUN npx tsc -p node-hono && npm prune --omit=dev --no-audit --no-fund

FROM node:26.15.0-slim
WORKDIR /app
# Como na versão com Fastify: uma thread de bcrypt por processo, um hash por vCPU.
ENV NODE_ENV=production UV_THREADPOOL_SIZE=1
COPY --from=build /app/node_modules node_modules
COPY node-hono/package.json ./
COPY --from=build /app/node node
COPY --from=build /app/node-variacoes node-variacoes
COPY --from=build /app/node-hono/src node-hono/src
USER node
EXPOSE 8080
CMD ["node", "node-hono/src/main.ts"]
