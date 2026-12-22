import { serve, type ServerType } from '@hono/node-server';
import bcrypt from 'bcrypt';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

import type { Banco } from '../../node/src/banco.ts';
import { lerContaId } from '../../node/src/conta.ts';
import { ErroDaApi } from '../../node/src/erros.ts';
import type { Servir } from '../../node/src/processos.ts';
import { lerLogin, lerNovaTransacao } from '../../node-variacoes/validacao.ts';

export const servir: Servir = async (banco, llmUrl, porta) => {
  const api = criarApi(banco, llmUrl);
  const servidor = await new Promise<ServerType>((pronto) => {
    const criado = serve({ fetch: api.fetch, port: porta, hostname: '0.0.0.0' }, () => pronto(criado));
  });
  return () => new Promise((fechado) => servidor.close(() => fechado()));
};

export function criarApi(banco: Banco, llmUrl: string): Hono {
  const api = new Hono();

  api.onError((erro, c) => {
    if (erro instanceof ErroDaApi) return c.json({ erro: erro.codigo }, erro.status as ContentfulStatusCode);
    console.error(`${c.req.method} ${c.req.path}:`, erro);
    return c.json({ erro: 'erro_interno' }, 500);
  });

  // O mesmo limite de corpo das versões com Fastify e Express.
  const limite = bodyLimit({
    maxSize: 64 * 1024,
    onError: (c) => c.json({ erro: 'requisicao_invalida' }, 400),
  });

  api.get('/health', (c) => c.json({ status: 'ok' }));

  api.get('/contas/:id/extrato', async (c) => c.json(await banco.extrato(lerContaId(c.req.param('id')))));

  api.post('/contas/:id/transacoes', limite, async (c) => {
    const contaId = lerContaId(c.req.param('id'));
    const nova = lerNovaTransacao(await lerJson(c.req.raw));
    return c.json(await banco.criarTransacao(contaId, nova), 201);
  });

  api.post('/auth/login', limite, async (c) => {
    const { email, senha } = lerLogin(await lerJson(c.req.raw));
    // A conexão já voltou ao pool quando o bcrypt começa, nas threads do libuv.
    const credencial = await banco.credencial(email);
    if (!credencial || !(await bcrypt.compare(senha, credencial.senha_hash))) {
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

async function lerJson(requisicao: Request): Promise<unknown> {
  try {
    return await requisicao.json();
  } catch {
    throw new ErroDaApi(400, 'requisicao_invalida');
  }
}
