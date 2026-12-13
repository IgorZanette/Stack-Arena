import bcrypt from 'bcrypt';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';

import type { Banco, NovaTransacao } from './banco.ts';
import { ErroDaApi } from './erros.ts';
import * as esquemas from './esquemas.ts';

const ID_MAXIMO = 2 ** 31 - 1;

interface ComConta {
  Params: { id: string };
}

export function criarApi(banco: Banco): FastifyInstance {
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

  return api;
}

function lerContaId(texto: string): number {
  const id = /^\d+$/.test(texto) ? Number(texto) : 0;
  if (id < 1 || id > ID_MAXIMO) throw new ErroDaApi(400, 'requisicao_invalida');
  return id;
}
