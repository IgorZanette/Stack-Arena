# Java nativo

Variação da [API em Java](../java) para o experimento JVM × nativo. É o mesmo código e o mesmo [pom.xml](../java/pom.xml), compilados antes da execução pelo GraalVM, num binário que não precisa de JVM. Fica fora da medição principal: é comparada só com a versão na JVM, no S1, no S5 e no S7. As versões estão no [Dockerfile](Dockerfile).

```bash
make api-subir STACK=java-nativo   # http://localhost:8080
make api-testar STACK=java-nativo
```

O build leva alguns minutos e usa vários GB de memória: o native-image analisa o programa inteiro antes de gerar o binário.

## Escolhas

- **Só a compilação muda.** Rotas, SQL, pool, bcrypt e threads virtuais vêm de `impls/java`. A imagem é construída a partir de `impls/`, e o [Dockerfile.dockerignore](Dockerfile.dockerignore) deixa entrar só o código da Java.
- **O perfil `native` do Spring Boot**, o caminho que o próprio Spring indica. Antes do native-image, ele gera o código das configurações que, na JVM, saem de reflexão na partida. O `native-maven-plugin` no `pom.xml` da Java só age com esse perfil; o build na JVM não muda.
- **GraalVM Community, com o mesmo JDK 25.0.5** da versão na JVM. Ele só tem o coletor Serial: o G1, usado na JVM, existe apenas no Oracle GraalVM. É uma diferença real de quem escolhe o nativo de graça.
- **Heap de até 600 MB**, os mesmos 60% de 1 GB da versão na JVM.
- **Sem JIT, sem aquecimento:** o código já é de máquina na partida, mas sem as otimizações que o JIT faz com o programa rodando. O experimento mede as duas pontas: partida e memória (S7) e o custo por requisição (S1 e S5).
- **Imagem distroless**, a mesma do Rust e da Zig.
