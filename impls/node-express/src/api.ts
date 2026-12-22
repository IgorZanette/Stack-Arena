import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';

import bcrypt from 'bcrypt';
import express, { type ErrorRequestHandler, type Express } from 'express';

import type { Banco } from '../../node/src/banco.ts';
import { lerContaId } from '../../node/src/conta.ts';
import { ErroDaApi } from '../../node/src/erros.ts';
import type { Servir } from '../../node/src/processos.ts';
import { lerLogin, lerNovaTransacao } from '../../node-variacoes/validacao.ts';

export const servir: Servir = async (banco, llmUrl, porta) => {
  const servidor = createServer(criarApi(banco, llmUrl));
  await new Promise<void>((pronto, falha) => {
    servidor.once('error', falha);
    servidor.listen(porta, '0.0.0.0', pronto);
  });
  return () => new Promise((fechado) => servidor.close(() => fechado()));
};

export function criarApi(banco: Banco, llmUrl: string): Express {
  const api = express();
  // Sem o cabeçalho que anuncia o framework e sem o ETag, que calcularia um hash de
  // cada resposta para um cache que o contrato não tem.
  api.disable('x-powered-by');
  api.disable('etag');

  // O Express 5 passa ao tratamento de erros as promessas rejeitadas das rotas.
  const json = express.json({ limit: '64kb' });

  api.get('/health', (_requisicao, resposta) => {
    resposta.json({ status: 'ok' });
  });

  api.get('/contas/:id/extrato', async (requisicao, resposta) => {
    resposta.json(await banco.extrato(lerContaId(requisicao.params.id)));
  });

  api.post('/contas/:id/transacoes', json, async (requisicao, resposta) => {
    const contaId = lerContaId(requisicao.params.id);
    const nova = lerNovaTransacao(requisicao.body);
    resposta.status(201).json(await banco.criarTransacao(contaId, nova));
  });

  api.post('/auth/login', json, async (requisicao, resposta) => {
    const { email, senha } = lerLogin(requisicao.body);
    // A conexão já voltou ao pool quando o bcrypt começa, nas threads do libuv.
    const credencial = await banco.credencial(email);
    if (!credencial || !(await bcrypt.compare(senha, credencial.senha_hash))) {
      throw new ErroDaApi(401, 'credenciais_invalidas');
    }
    resposta.json({ conta_id: credencial.id, nome: credencial.nome });
  });

  // O status só sai depois da resposta do LLM; daí em diante, cada pedaço segue
  // assim que chega. Se o cliente desistir, o pipeline cancela a leitura do LLM.
  api.get('/assistente/stream', async (_requisicao, resposta) => {
    const llm = await fetch(llmUrl);
    if (!llm.ok || !llm.body) throw new Error(`LLM respondeu ${llm.status}`);
    resposta.set({ 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    // Depois do status, um erro só pode cortar a conversa, que o k6 conta como falha.
    await pipeline(Readable.fromWeb(llm.body as ReadableStream<Uint8Array>), resposta).catch(() => {});
  });

  api.use(tratarErro);
  return api;
}

const tratarErro: ErrorRequestHandler = (erro, requisicao, resposta, _proximo) => {
  if (erro instanceof ErroDaApi) {
    resposta.status(erro.status).json({ erro: erro.codigo });
    return;
  }
  // JSON malformado ou corpo grande demais, que o express.json marca com o status.
  const status = typeof erro?.status === 'number' ? erro.status : 500;
  if (status < 500) {
    resposta.status(400).json({ erro: 'requisicao_invalida' });
    return;
  }
  console.error(`${requisicao.method} ${requisicao.url}:`, erro);
  resposta.status(500).json({ erro: 'erro_interno' });
};
