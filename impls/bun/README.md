# Bun

Hono com `Bun.sql`, o cliente Postgres que vem no próprio Bun. Em TypeScript e sem ORM. As versões estão em [package.json](package.json), no `bun.lock` e no [Dockerfile](Dockerfile).

```bash
make api-subir STACK=bun   # http://localhost:8080
make api-testar STACK=bun
```

| Arquivo | Conteúdo |
|---|---|
| `src/main.ts` | Configuração, processos e encerramento |
| `src/api.ts` | Rotas e erros do contrato |
| `src/validacao.ts` | Leitura e validação da entrada |
| `src/banco.ts` | Pool, SQL de referência e transação |

## Escolhas

- **Dois processos, com 10 conexões cada**, pelo mesmo motivo do Node: o JavaScript de um processo usa um núcleo só. Se um cair, a API inteira encerra.
- **Os dois escutam a mesma porta**, com `reusePort`, e o Linux distribui as conexões. No Node, quem distribui é o processo principal. A divisão do Linux não é exata: com 64 conexões, um processo usou 56% da CPU e o outro, 44%.
- **`idleTimeout` desligado.** Por padrão, o Bun fecha conexões HTTP paradas há 10 s, o que nenhuma das outras stacks faz.
- **Conexões abertas na partida.** O `Bun.sql` só as abre sob demanda, o que cairia dentro da medição.
- **Um hash de bcrypt por vez em cada processo**, numa fila. Com os 2 processos, é no máximo um por vCPU, como nas outras stacks; sem ela, o Bun calcularia vários ao mesmo tempo, e todos ficariam lentos juntos.
- **Só uma dependência**, o Hono. Banco, bcrypt e servidor HTTP são do próprio Bun.
- **TypeScript sem etapa de build.** O Bun executa os arquivos direto, e o `tsc` confere os tipos na construção da imagem.
- **Streaming com o `fetch` nativo**, devolvendo o corpo do LLM na `Response`. O limite de chamadas simultâneas do `fetch`, de 256, sobe para 65.535: no S6, cada conversa é uma.

## Diferença para o SQL de referência

No `UPDATE` da transação, o valor aparece duas vezes e vira dois parâmetros, porque o `Bun.sql` numera cada `${}` separadamente. O comando executado é equivalente.
