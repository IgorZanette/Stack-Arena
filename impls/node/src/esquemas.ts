// O Fastify compila estes esquemas na partida: os de entrada viram validação, e
// os de saída, a serialização do JSON.

const inteiro = { type: 'integer' } as const;
const texto = { type: 'string' } as const;

/** O tamanho conta caracteres Unicode. O Postgres não armazena o caractere nulo. */
const textoAte = (maxLength: number) => ({
  type: 'string',
  minLength: 1,
  maxLength,
  pattern: '^[^\\u0000]*$',
});

const objeto = (properties: Record<string, object>) => ({
  type: 'object',
  required: Object.keys(properties),
  properties,
});

export const novaTransacao = objeto({
  tipo: { enum: ['credito', 'debito'] },
  valor: { type: 'integer', minimum: 1, maximum: 100_000_000 },
  descricao: textoAte(100),
});

export const login = objeto({ email: textoAte(100), senha: textoAte(72) });

export const health = objeto({ status: texto });

export const extrato = objeto({
  conta_id: inteiro,
  saldo: inteiro,
  limite: inteiro,
  transacoes: {
    type: 'array',
    items: objeto({ id: inteiro, tipo: texto, valor: inteiro, descricao: texto, criada_em: texto }),
  },
});

export const transacaoCriada = objeto({ id: inteiro, saldo: inteiro, limite: inteiro });

export const loginOk = objeto({ conta_id: inteiro, nome: texto });
