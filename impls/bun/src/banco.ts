import { SQL } from 'bun';

import { ErroDaApi } from './erros.ts';

export type Tipo = 'credito' | 'debito';

export interface Transacao {
  id: number;
  tipo: Tipo;
  valor: number;
  descricao: string;
  criada_em: string;
}

export interface Extrato {
  conta_id: number;
  saldo: number;
  limite: number;
  transacoes: Transacao[];
}

export interface NovaTransacao {
  tipo: Tipo;
  valor: number;
  descricao: string;
}

export interface TransacaoCriada {
  id: number;
  saldo: number;
  limite: number;
}

export interface Credencial {
  id: number;
  nome: string;
  senha_hash: string;
}

// O Bun.sql devolve bigint como texto, porque ele pode não caber num number. Aqui
// cabe: os valores ficam muito abaixo de 2^53, e as consultas abaixo os convertem.
type Bigint = string;

/** Uma conta sem transações devolve uma única linha, com os campos de `t` nulos. */
type LinhaDoExtrato = { saldo: Bigint; limite: Bigint } & (
  | { id: null }
  | { id: Bigint; tipo: Tipo; valor: Bigint; descricao: string; criada_em: Date }
);

/** Desfaz a transação quando o UPDATE não altera nenhuma linha. */
class ContaNaoAlterada extends Error {}

/**
 * O Bun.sql só abre conexões sob demanda. Aqui todas abrem na partida e não
 * expiram: todas as stacks medem com o mesmo número de conexões já abertas.
 */
export async function abrirPool(url: string, conexoes: number): Promise<SQL> {
  const sql = new SQL({ url, max: conexoes });
  const abertas = await Promise.all(Array.from({ length: conexoes }, () => sql.reserve()));
  for (const conexao of abertas) conexao.release();
  return sql;
}

// O SQL é o de referência, em spec/README.md. O Bun.sql transforma cada `${}` em
// parâmetro e prepara o comando uma vez por conexão.
export class Banco {
  readonly #sql: SQL;

  constructor(sql: SQL) {
    this.#sql = sql;
  }

  async extrato(contaId: number): Promise<Extrato> {
    const linhas = await this.#sql<LinhaDoExtrato[]>`
      SELECT c.saldo, c.limite, t.id, t.tipo, t.valor, t.descricao, t.criada_em
      FROM contas c
      LEFT JOIN LATERAL (
        SELECT id, tipo, valor, descricao, criada_em
        FROM transacoes
        WHERE conta_id = c.id
        ORDER BY id DESC
        LIMIT 10
      ) t ON true
      WHERE c.id = ${contaId}
      ORDER BY t.id DESC`;
    const [primeira] = linhas;
    if (!primeira) throw new ErroDaApi(404, 'conta_nao_encontrada');

    const transacoes: Transacao[] = [];
    for (const linha of linhas) {
      if (linha.id === null) continue;
      transacoes.push({
        id: Number(linha.id),
        tipo: linha.tipo,
        valor: Number(linha.valor),
        descricao: linha.descricao,
        criada_em: linha.criada_em.toISOString(),
      });
    }
    return {
      conta_id: contaId,
      saldo: Number(primeira.saldo),
      limite: Number(primeira.limite),
      transacoes,
    };
  }

  async criarTransacao(contaId: number, nova: NovaTransacao): Promise<TransacaoCriada> {
    const comSinal = nova.tipo === 'debito' ? -nova.valor : nova.valor;
    try {
      return await this.#sql.begin(async (tx) => {
        const [conta] = await tx<{ saldo: Bigint; limite: Bigint }[]>`
          UPDATE contas SET saldo = saldo + ${comSinal}
          WHERE id = ${contaId} AND saldo + ${comSinal} >= -limite
          RETURNING saldo, limite`;
        if (!conta) throw new ContaNaoAlterada();

        const [inserida] = await tx<{ id: Bigint }[]>`
          INSERT INTO transacoes (conta_id, tipo, valor, descricao)
          VALUES (${contaId}, ${nova.tipo}, ${nova.valor}, ${nova.descricao})
          RETURNING id`;
        return { id: Number(inserida!.id), saldo: Number(conta.saldo), limite: Number(conta.limite) };
      });
    } catch (erro) {
      if (erro instanceof ContaNaoAlterada) throw await this.#motivoDaRecusa(contaId);
      throw erro;
    }
  }

  async #motivoDaRecusa(contaId: number): Promise<ErroDaApi> {
    const existe = await this.#sql`SELECT 1 FROM contas WHERE id = ${contaId}`;
    return existe.length > 0
      ? new ErroDaApi(422, 'limite_excedido')
      : new ErroDaApi(404, 'conta_nao_encontrada');
  }

  async credencial(email: string): Promise<Credencial | undefined> {
    const [credencial] = await this.#sql<Credencial[]>`
      SELECT id, nome, senha_hash FROM contas WHERE email = ${email}`;
    return credencial;
  }
}
