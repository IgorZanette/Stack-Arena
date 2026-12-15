# Zig

http.zig com pg.zig, sem ORM. As versões estão no [build.zig.zon](build.zig.zon), fixadas por commit e hash, e no [Dockerfile](Dockerfile).

```bash
make api-subir STACK=zig   # http://localhost:8080
make api-testar STACK=zig
```

| Arquivo | Conteúdo |
|---|---|
| `src/main.zig` | Configuração, pool, servidor e encerramento |
| `src/api.zig` | Rotas, login e erros do contrato |
| `src/entrada.zig` | Leitura e validação dos corpos |
| `src/banco.zig` | SQL de referência, transação e formato das datas |
| `src/assistente.zig` | Repasse do streaming do LLM (S6) |

## Escolhas

- **Um processo só**, com uma thread de rede por CPU e 32 threads para as rotas. As rotas esperam o banco bloqueadas; com mais threads que conexões, nenhuma conexão fica ociosa por falta de quem a use.
- **bcrypt da biblioteca padrão**, com no máximo um hash por CPU ao mesmo tempo, como no Rust.
- **Validação sobre o JSON genérico.** A conversão automática do `std.json` aceitaria `"1"` no lugar de `1`.
- **Erros do contrato como erros do Zig.** As rotas devolvem `error.ContaNaoEncontrada` e afins, e um só lugar os transforma na resposta.
- **Comandos com nome** (`cache_name`), que o pg.zig prepara uma vez por conexão. As 20 conexões abrem na partida.
- **Compilação `ReleaseFast` para x86-64 genérico** (`-Dcpu=baseline`), para que o binário não dependa da CPU de quem compilou. A imagem tem glibc, que as duas bibliotecas usam.
- **Uma thread por conversa no streaming.** As rotas rodam no pool de 32 threads, que conversas de 1 s esgotariam. A rota entrega a conexão a uma thread própria, que chama o LLM, escreve o status e repassa os pedaços. No fim, a conexão é fechada, o que marca o fim do corpo; o k6 abre outra para a conversa seguinte.

## Limitações

- **O Zig é pré-1.0**, e as bibliotecas acompanham a versão em desenvolvimento. Por isso ficam fixadas por commit, e não por versão.
- **Corpos acima de 1 MB** recebem do próprio http.zig um 413 em texto, e não o 400 do contrato. Entre 64 KB e 1 MB, a resposta é a do contrato. Os testes e a carga nunca chegam perto disso.

`zig fmt --check` roda na construção da imagem e interrompe o build se o código estiver fora do formato.
