import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';

import bcrypt from 'bcrypt';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';

import type { Banco, NovaTransacao } from './banco.ts';
import { ErroDaApi } from './erros.ts';
import * as esquemas from './esquemas.ts';
import type { Servir } from './processos.ts';

const ID_MAXIMO = 2 ** 31 - 1;

export const servir: Servir = async (banco, llmUrl, porta) => {
  const api = criarApi(banco, llmUrl);
  await api.listen({ host: '0.0.0.0', port: porta });
  return () => api.close();
};

interface ComConta {
  Params: { id: string };
}

export function criarApi(banco: Banco, llmUrl: string): FastifyInstance {
  const api = Fastify({
    logger: false,
    bodyLimit: 64 * 1024,
    // Campos desconhecidos são ignorados, e por padrão o Fastify recusaria estes dois.
    // É seguro: o corpo nunca é copiado para outro objeto.
    onProtoPoisoning: 'ignore',
    onConstructorPoisoning: 'ignore',
    // Por padrão, o Fastify aceitaria "1" no lugar de 1.
    ajv: { customOptions: { coerceTypes: false } },
  });

  api.setErrorHandler((erro: FastifyError | ErroDaApi, requisicao, resposta) => {
    if (erro instanceof ErroDaApi) {
      return resposta.code(erro.status).send({ erro: erro.codigo });
    }
    // Validação, JSON malformado, corpo vazio ou grande demais.
    if (erro.statusCode !== undefined && erro.statusCode < 500) {
      return resposta.code(400).send({ erro: 'requisicao_invalida' });
    }
    console.error(`${requisicao.method} ${requisicao.url}:`, erro);
    return resposta.code(500).send({ erro: 'erro_interno' });
  });

  api.get('/health', { schema: { response: { 200: esquemas.health } } }, async () => ({ status: 'ok' }));

  api.get<ComConta>(
    '/contas/:id/extrato',
    { schema: { response: { 200: esquemas.extrato } } },
    async (requisicao) => banco.extrato(lerContaId(requisicao.params.id)),
  );

  api.post<ComConta & { Body: NovaTransacao }>(
    '/contas/:id/transacoes',
    { schema: { body: esquemas.novaTransacao, response: { 201: esquemas.transacaoCriada } } },
    async (requisicao, resposta) => {
      const criada = await banco.criarTransacao(lerContaId(requisicao.params.id), requisicao.body);
      return resposta.code(201).send(criada);
    },
  );

  api.post<{ Body: { email: string; senha: string } }>(
    '/auth/login',
    { schema: { body: esquemas.login, response: { 200: esquemas.loginOk } } },
    async (requisicao) => {
      const { email, senha } = requisicao.body;
      // A conexão já voltou ao pool quando o bcrypt começa, nas threads do libuv.
      const credencial = await banco.credencial(email);
      if (!credencial || !(await bcrypt.compare(senha, credencial.senha_hash))) {
        throw new ErroDaApi(401, 'credenciais_invalidas');
      }
      return { conta_id: credencial.id, nome: credencial.nome };
    },
  );

  // O fetch nativo reaproveita as conexões com o LLM, sem limite por destino. O
  // status só sai depois da resposta dele; daí em diante, cada pedaço segue assim
  // que chega.
  api.get('/assistente/stream', async (requisicao, resposta) => {
    const llm = await fetch(llmUrl);
    if (!llm.ok || !llm.body) throw new Error(`LLM respondeu ${llm.status}`);
    const corpo = Readable.fromWeb(llm.body as ReadableStream<Uint8Array>);
    requisicao.raw.on('close', () => corpo.destroy());
    return resposta.header('content-type', 'text/event-stream').header('cache-control', 'no-cache').send(corpo);
  });

  return api;
}

function lerContaId(texto: string): number {
  const id = /^\d+$/.test(texto) ? Number(texto) : 0;
  if (id < 1 || id > ID_MAXIMO) throw new ErroDaApi(400, 'requisicao_invalida');
  return id;
}
