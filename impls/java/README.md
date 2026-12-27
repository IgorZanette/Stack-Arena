# Java

Spring Boot com threads virtuais, HikariCP e JDBC, sem ORM. As versões estão em [pom.xml](pom.xml) e no [Dockerfile](Dockerfile).

```bash
make api-subir STACK=java   # http://localhost:8080
make api-testar STACK=java
```

| Arquivo | Conteúdo |
|---|---|
| `Aplicacao.java` | Partida, pool e threads do bcrypt |
| `Api.java` | Rotas e login |
| `Entrada.java` | Leitura e validação dos corpos |
| `Banco.java` | SQL de referência e transação |
| `Assistente.java` | Repasse do streaming do LLM (S6) |
| `Modelos.java` | Formatos do JSON |
| `Erros.java`, `ErroDaApi.java` | Erros do contrato |

Os arquivos ficam em `src/main/java/arena/`.

## Escolhas

- **Spring MVC com threads virtuais.** Cada requisição roda numa thread virtual, e o JDBC, que bloqueia, não segura uma thread do sistema enquanto espera o banco. É o modelo que o Spring recomenda desde o Java 21, sem a reescrita que o WebFlux exigiria.
- **bcrypt numa thread comum por CPU.** Numa thread virtual, o hash prenderia o núcleo e deixaria as outras requisições esperando. A senha é cortada em 72 bytes, como o bcrypt faz nas outras stacks.
- **Validação sobre a árvore do JSON.** A conversão automática do Jackson aceitaria `"1"`, `true` e `1.5` no lugar de `1`.
- **HikariCP fixo em 20 conexões**, todas abertas na partida e sem prazo de validade. Por padrão, o Hikari completa o pool aos poucos e troca cada conexão a cada 30 minutos.
- **Comandos preparados no servidor desde o primeiro uso.** O pgjdbc só os prepara a partir do quinto.
- **3 idas ao banco por transação, e não 4.** Com `setAutoCommit(false)`, o pgjdbc manda o `BEGIN` junto com o `UPDATE`, sem esperar a resposta. Os drivers das outras stacks mandam o `BEGIN` sozinho. Fica como está, por ser o padrão do driver; o efeito está nas [regras de equidade](../../docs/equidade.md#diferenças-conhecidas).
- **Tomcat sem limite de requisições por conexão.** O padrão fecharia a conexão a cada 100, e o k6 mediria reconexões.
- **Heap em 60% da memória e coletor G1.** Abaixo de 2 GB, a JVM escolheria o Serial, de uma thread só.
- **Aquecimento.** O JIT compila o código quente nos primeiros segundos de carga. O aquecimento de 60 s da medição cobre isso, como cobre o do Node e o do Bun.
- **Streaming com o `HttpClient` do JDK**, lendo o corpo do LLM e escrevendo na resposta com `flush` a cada pedaço. A thread virtual fica parada na leitura sem prender um núcleo.

O compilador roda com `-Xlint:all -Werror`: qualquer aviso interrompe o build.

## Diferença para o SQL de referência

No `UPDATE` da transação, o valor aparece duas vezes e vira dois parâmetros, porque o JDBC numera cada `?` separadamente e não aceita repetir o `$2` da [especificação](../../spec/README.md). O comando executado é equivalente.
