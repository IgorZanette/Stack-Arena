FROM maven:3.10.2-eclipse-temurin-25-noble AS build
WORKDIR /src
COPY pom.xml ./
# Baixa as dependências, para reaproveitar a camada quando o código mudar.
RUN mvn -B -q dependency:go-offline
COPY src src
RUN mvn -B -q -o package -DskipTests

FROM eclipse-temurin:25.0.5.1_2-jre-noble
WORKDIR /app
COPY --from=build /src/target/api.jar api.jar
RUN useradd --system api
USER api
EXPOSE 8080
# 60% da memória do contêiner para o heap; o resto fica para a própria JVM, que
# também ocupa memória fora dele. Com menos de 2 GB, a JVM escolheria o coletor
# Serial, de uma thread só.
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=60", "-XX:+UseG1GC", "-jar", "api.jar"]
