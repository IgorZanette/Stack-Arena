import pg from 'pg';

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

// O SQL é o de referência, em spec/README.md. Com `name`, o pg prepara o comando
// uma vez por conexão e depois só envia os parâmetros.
const EXTRATO = {
  name: 'extrato',
  text: `
    SELECT c.saldo, c.limite, t.id, t.tipo, t.valor, t.descricao, t.criada_em
    FROM contas c
    LEFT JOIN LATERAL (
      SELECT id, tipo, valor, descricao, criada_em
      FROM transacoes
      WHERE conta_id = c.id
      ORDER BY id DESC
      LIMIT 10
    ) t ON true
    WHERE c.id = $1
    ORDER BY t.id DESC`,
};

const MOVER_SALDO = {
  name: 'mover-saldo',
  text: `
    UPDATE contas SET saldo = saldo + $2
    WHERE id = $1 AND saldo + $2 >= -limite
    RETURNING saldo, limite`,
};

const INSERIR_TRANSACAO = {
  name: 'inserir-transacao',
  text: `
    INSERT INTO transacoes (conta_id, tipo, valor, descricao)
    VALUES ($1, $2, $3, $4)
    RETURNING id`,
};

const CONTA_EXISTE = { name: 'conta-existe', text: 'SELECT 1 FROM contas WHERE id = $1' };

const CREDENCIAL = {
  name: 'credencial',
  text: 'SELECT id, nome, senha_hash FROM contas WHERE email = $1',
};

// O pg devolve bigint como texto, porque ele pode não caber num number. Aqui cabe:
// os valores ficam muito abaixo de 2^53.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

/** Uma conta sem transações devolve uma única linha, com os campos de `t` nulos. */
type LinhaDoExtrato = { saldo: number; limite: number } & (
  | { id: null }
  | { id: number; tipo: Tipo; valor: number; descricao: string; criada_em: Date }
);

/**
 * O pg só abre conexões sob demanda. Aqui todas abrem na partida e não expiram:
 * todas as stacks medem com o mesmo número de conexões já abertas.
 */
export async function abrirPool(connectionString: string, conexoes: number): Promise<pg.Pool> {
  const pool = new pg.Pool({ connectionString, max: conexoes, idleTimeoutMillis: 0 });
  // Sem isto, uma conexão ociosa que cai derruba o processo.
  pool.on('error', (erro) => console.error('conexão ociosa perdida:', erro.message));

  const abertas = await Promise.all(Array.from({ length: conexoes }, () => pool.connect()));
  for (const conexao of abertas) conexao.release();
  return pool;
}

export class Banco {
  readonly #pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.#pool = pool;
  }

  async extrato(contaId: number): Promise<Extrato> {
    const { rows } = await this.#pool.query<LinhaDoExtrato>({ ...EXTRATO, values: [contaId] });
    const [primeira] = rows;
    if (!primeira) throw new ErroDaApi(404, 'conta_nao_encontrada');

    const transacoes: Transacao[] = [];
    for (const linha of rows) {
      if (linha.id === null) continue;
      transacoes.push({
        id: linha.id,
        tipo: linha.tipo,
        valor: linha.valor,
        descricao: linha.descricao,
        criada_em: linha.criada_em.toISOString(),
      });
    }
    return { conta_id: contaId, saldo: primeira.saldo, limite: primeira.limite, transacoes };
  }

  async criarTransacao(contaId: number, nova: NovaTransacao): Promise<TransacaoCriada> {
    const criada = await this.#emTransacao(async (conexao) => {
      const comSinal = nova.tipo === 'debito' ? -nova.valor : nova.valor;
      const movido = await conexao.query<{ saldo: number; limite: number }>({
        ...MOVER_SALDO,
        values: [contaId, comSinal],
      });
      const [conta] = movido.rows;
      if (!conta) return null;

      const inserida = await conexao.query<{ id: number }>({
        ...INSERIR_TRANSACAO,
        values: [contaId, nova.tipo, nova.valor, nova.descricao],
      });
      return { id: inserida.rows[0]!.id, saldo: conta.saldo, limite: conta.limite };
    });
    if (criada) return criada;

    // O UPDATE não alterou nenhuma linha: falta descobrir o motivo.
    const existe = await this.#pool.query({ ...CONTA_EXISTE, values: [contaId] });
    if (existe.rowCount === 0) throw new ErroDaApi(404, 'conta_nao_encontrada');
    throw new ErroDaApi(422, 'limite_excedido');
  }

  async credencial(email: string): Promise<Credencial | undefined> {
    const { rows } = await this.#pool.query<Credencial>({ ...CREDENCIAL, values: [email] });
    return rows[0];
  }

  /** Confirma se `trabalho` devolver um valor; desfaz se devolver null ou falhar. */
  async #emTransacao<T>(trabalho: (conexao: pg.PoolClient) => Promise<T | null>): Promise<T | null> {
    const conexao = await this.#pool.connect();
    let falha: unknown;
    try {
      await conexao.query('BEGIN');
      const resultado = await trabalho(conexao);
      await conexao.query(resultado === null ? 'ROLLBACK' : 'COMMIT');
      return resultado;
    } catch (erro) {
      falha = erro;
      throw erro;
    } finally {
      // Depois de uma falha, a conexão é fechada, e o banco desfaz a transação.
      conexao.release(falha !== undefined);
    }
  }
}
