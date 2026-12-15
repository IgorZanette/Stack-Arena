FROM debian:trixie-slim AS build
RUN apt-get update -q && apt-get install -yq --no-install-recommends ca-certificates curl git xz-utils
# O Zig não tem imagem oficial: vem do site, com o hash conferido.
ARG ZIG=0.17.1
ARG ZIG_SHA256=3581863e3cbcfd0fce0efc682ce7e9e93da96668a977791d356a26d2a7e9b17a
RUN curl -fsSL -o /tmp/zig.tar.xz https://ziglang.org/download/$ZIG/zig-x86_64-linux-$ZIG.tar.xz \
    && echo "$ZIG_SHA256  /tmp/zig.tar.xz" | sha256sum -c \
    && mkdir /zig && tar -xJf /tmp/zig.tar.xz -C /zig --strip-components=1 && rm /tmp/zig.tar.xz
ENV PATH=/zig:$PATH
WORKDIR /src
COPY build.zig build.zig.zon ./
# Baixa as dependências, com o hash do build.zig.zon, para reaproveitar a camada.
RUN zig build --fetch
COPY src src
RUN zig fmt --check build.zig src
# baseline: o binário roda em qualquer x86-64, e não só na CPU de quem compilou.
RUN zig build -Doptimize=ReleaseFast -Dcpu=baseline

# Com glibc, que o http.zig e o pg.zig usam.
FROM gcr.io/distroless/cc-debian13:nonroot
COPY --from=build /src/zig-out/bin/api /api
EXPOSE 8080
ENTRYPOINT ["/api"]
