# Python

FastAPI com asyncpg, sem ORM. As versões estão em [requirements.in](requirements.in), no `requirements.txt`, com hashes, e no [Dockerfile](Dockerfile).

```bash
make api-subir STACK=python   # http://localhost:8080
make api-testar STACK=python
make python-travar            # atualiza o requirements.txt depois de mudar o requirements.in
```

| Arquivo | Conteúdo |
|---|---|
| `app/main.py` | Configuração, processos e encerramento |
| `app/api.py` | Rotas, limite do corpo e erros do contrato |
| `app/modelos.py` | Validação da entrada |
| `app/erros.py` | Erro previsto no contrato |
| `app/banco.py` | Pool, SQL de referência e transação |

## Escolhas

- **Dois processos, com 10 conexões cada.** O Python de um processo usa um núcleo só. Cada processo abre o próprio socket na porta, com `SO_REUSEPORT`, e o kernel divide as conexões entre eles. Se um cair, a API inteira encerra: seguir com metade da capacidade distorceria a medição em silêncio.
- **uvicorn com uvloop e httptools**, as versões em C do loop de eventos e do parser HTTP.
- **Pydantic em modo estrito.** No modo padrão, ele aceitaria `"1"`, `true` e `1.0` no lugar de `1`.
- **Respostas montadas à mão**, como dicionários. O `response_model` do FastAPI validaria de novo uma saída que já sai certa do banco.
- **bcrypt numa thread por processo.** Ele libera o GIL, então o loop segue atendendo durante o hash. A senha é cortada em 72 bytes, como o bcrypt faz nas outras stacks: a versão 5 da biblioteca recusaria senhas maiores.
- **Conexões abertas na partida.** O asyncpg prepara cada comando uma vez por conexão e guarda o resultado.
- **Limite de 64 KB conferido antes do FastAPI**, que trocaria o erro do contrato pelo dele.
- **Python sem tipagem em tempo de execução, mas conferido.** O `ruff` e o `mypy --strict` rodam na construção da imagem, e qualquer aviso interrompe o build.
- **Streaming com aiohttp** e `StreamingResponse`. O limite padrão de 100 conexões do aiohttp foi removido: no S6, cada conversa usa uma.
