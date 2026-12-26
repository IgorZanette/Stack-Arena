# Go

`net/http` com pgx, sem framework e sem ORM. As versões estão em [go.mod](go.mod) e no [Dockerfile](Dockerfile).

```bash
make api-subir STACK=go   # http://localhost:8080
make api-testar STACK=go
```

| Arquivo | Conteúdo |
|---|---|
| `main.go` | Configuração, pool e encerramento |
| `api.go` | Rotas, leitura do corpo e respostas |
| `banco.go` | SQL de referência e transação |
| `assistente.go` | Repasse do streaming do LLM (S6) |
| `modelos.go` | Formatos do JSON e validação |

## Escolhas

- **Um processo só.** O runtime distribui as requisições entre os núcleos. Desde o Go 1.25, ele também respeita o limite de CPU do container.
- **Pool fixo.** `MinConns` é igual a `MaxConns`, então as 20 conexões abrem na partida, e não durante a medição.
- **Prepared statements** são automáticos no pgx, um conjunto por conexão.
- **O bcrypt roda sem segurar conexão.** Ela volta ao pool antes da verificação da senha.
- **No máximo um hash por CPU ao mesmo tempo**, com um semáforo do tamanho do `GOMAXPROCS`. Sem ele, cada goroutine calcularia o seu, e centenas de hashes dividiriam os 2 núcleos: todos ficariam lentos juntos. As outras stacks seguem a mesma regra.
- **Streaming com `ResponseController.Flush`** depois de cada pedaço lido do LLM. O cliente HTTP guarda as conexões ociosas sem limite prático; o padrão, de 2 por destino, fecharia as outras a cada resposta.
