# A API da impls/java compilada antes da execução, com o GraalVM: um binário nativo,
# sem JVM e sem JIT. Construída a partir de impls/, com o código e o pom.xml da Java;
# o Dockerfile.dockerignore deixa passar só isso.
FROM maven:3.10.2-eclipse-temurin-25-noble AS maven

# O mesmo JDK 25.0.5 da versão na JVM, com o native-image.
FROM ghcr.io/graalvm/native-image-community:25i6-25.0.5.1-ol10 AS build
COPY --from=maven /usr/share/maven /usr/share/maven
ENV PATH=/usr/share/maven/bin:$PATH
WORKDIR /src
COPY java/pom.xml ./
# Baixa as dependências, para reaproveitar a camada quando o código mudar.
RUN mvn -B -q -Pnative dependency:go-offline
COPY java/src src
# O perfil native do Spring Boot gera, antes de compilar, o código que a reflexão e os
# proxies fariam na partida. O native-image precisa saber de tudo de antemão.
RUN mvn -B -q -Pnative -DskipTests native:compile

FROM gcr.io/distroless/cc-debian13:nonroot
COPY --from=build /src/target/api /app/api
EXPOSE 8080
# Heap de até 600 MB, os mesmos 60% de 1 GB da versão na JVM. O GraalVM Community só
# tem o coletor Serial; o G1 é do Oracle GraalVM.
ENTRYPOINT ["/app/api", "-Xmx600m"]
