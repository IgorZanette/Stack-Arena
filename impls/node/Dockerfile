FROM node:26.15.0-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY src src
# O Node executa o TypeScript direto, ignorando os tipos. Quem os confere é o tsc.
RUN npm run check && npm prune --omit=dev --no-audit --no-fund

FROM node:26.15.0-slim
WORKDIR /app
# Uma thread de bcrypt por vCPU em cada processo. O padrão, 4, foi o que limitou o
# Node no v1; aqui são 2 processos para 2 vCPUs, e mais threads só disputariam CPU.
ENV NODE_ENV=production UV_THREADPOOL_SIZE=2
COPY --from=build /app/node_modules node_modules
COPY package.json ./
COPY src src
USER node
EXPOSE 8080
CMD ["node", "src/main.ts"]
