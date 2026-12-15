// Validação da entrada nas versões com Express e Hono, que não têm esquemas
// próprios. A versão com Fastify usa os esquemas dele, em esquemas.ts.
import type { NovaTransacao } from './banco.ts';
import { ErroDaApi } from './erros.ts';

const ID_MAXIMO = 2 ** 31 - 1;
const VALOR_MAXIMO = 100_000_000;

const invalida = () => new ErroDaApi(400, 'requisicao_invalida');

export function lerContaId(texto: string | undefined): number {
  const id = texto !== undefined && /^\d+$/.test(texto) ? Number(texto) : 0;
  if (id < 1 || id > ID_MAXIMO) throw invalida();
  return id;
}

export function lerNovaTransacao(corpo: unknown): NovaTransacao {
  const { tipo, valor, descricao } = objeto(corpo);
  if (
    (tipo !== 'credito' && tipo !== 'debito') ||
    !Number.isInteger(valor) ||
    (valor as number) < 1 ||
    (valor as number) > VALOR_MAXIMO ||
    !textoValido(descricao, 100)
  ) {
    throw invalida();
  }
  return { tipo, valor: valor as number, descricao };
}

export function lerLogin(corpo: unknown): { email: string; senha: string } {
  const { email, senha } = objeto(corpo);
  if (!textoValido(email, 100) || !textoValido(senha, 72)) throw invalida();
  return { email, senha };
}

function objeto(corpo: unknown): Record<string, unknown> {
  if (typeof corpo !== 'object' || corpo === null || Array.isArray(corpo)) throw invalida();
  return corpo as Record<string, unknown>;
}

/** Conta caracteres Unicode. O Postgres não armazena o caractere nulo. */
function textoValido(texto: unknown, maximo: number): texto is string {
  if (typeof texto !== 'string' || texto === '' || texto.includes('\0')) return false;
  // `length` nunca é menor que o número de caracteres: só conta se passar.
  return texto.length <= maximo || [...texto].length <= maximo;
}
