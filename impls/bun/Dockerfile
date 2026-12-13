FROM oven/bun:1.4.5-slim AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY tsconfig.json ./
COPY src src
# O Bun executa o TypeScript direto, ignorando os tipos. Quem os confere é o tsc.
RUN bun --bun run check
RUN rm -r node_modules && bun install --frozen-lockfile --production

FROM oven/bun:1.4.5-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules node_modules
COPY package.json ./
COPY src src
USER bun
EXPOSE 8080
ENTRYPOINT ["bun", "src/main.ts"]
