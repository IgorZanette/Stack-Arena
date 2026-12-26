import { Hono } from 'hono';

import type { Banco } from './banco.ts';
import { ErroDaApi } from './erros.ts';
import { lerContaId, lerLogin, lerNovaTransacao } from './validacao.ts';

export function criarApi(banco: Banco, llmUrl: string): Hono {
  const api = new Hono();

  api.onError((erro, c) => {
    if (erro instanceof ErroDaApi) return c.json({ erro: erro.codigo }, erro.status);
    console.error(`${c.req.method} ${c.req.path}:`, erro);
    return c.json({ erro: 'erro_interno' }, 500);
  });

  api.get('/health', (c) => c.json({ status: 'ok' }));

  api.get('/contas/:id/extrato', async (c) => c.json(await banco.extrato(lerContaId(c.req.param('id')))));

  api.post('/contas/:id/transacoes', async (c) => {
    const contaId = lerContaId(c.req.param('id'));
    const nova = await lerNovaTransacao(c.req.raw);
    return c.json(await banco.criarTransacao(contaId, nova), 201);
  });

  api.post('/auth/login', async (c) => {
    const { email, senha } = await lerLogin(c.req.raw);
    // A conexão já voltou ao pool quando o bcrypt começa.
    const credencial = await banco.credencial(email);
    if (!credencial || !(await conferirSenha(senha, credencial.senha_hash))) {
      throw new ErroDaApi(401, 'credenciais_invalidas');
    }
    return c.json({ conta_id: credencial.id, nome: credencial.nome });
  });

  // O status só sai depois da resposta do LLM; daí em diante, cada pedaço segue
  // assim que chega. Se o cliente desistir, a chamada ao LLM é cancelada junto.
  api.get('/assistente/stream', async (c) => {
    const llm = await fetch(llmUrl, { signal: c.req.raw.signal });
    if (!llm.ok || !llm.body) throw new Error(`LLM respondeu ${llm.status}`);
    return new Response(llm.body, {
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
    });
  });

  return api;
}

// Um hash por vez em cada processo: com os 2 processos, é no máximo um por vCPU, como
// nas outras stacks. Sem a fila, o Bun calcularia vários ao mesmo tempo nas threads
// dele, e todos ficariam lentos juntos.
let fila: Promise<unknown> = Promise.resolve();

function conferirSenha(senha: string, hash: string): Promise<boolean> {
  const conferencia = fila.then(() => Bun.password.verify(senha, hash, 'bcrypt'));
  fila = conferencia.catch(() => {});
  return conferencia;
}
