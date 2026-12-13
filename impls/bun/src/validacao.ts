import type { NovaTransacao } from './banco.ts';
import { ErroDaApi } from './erros.ts';

const ID_MAXIMO = 2 ** 31 - 1;
const VALOR_MAXIMO = 100_000_000;

const invalida = () => new ErroDaApi(400, 'requisicao_invalida');

export function lerContaId(texto: string): number {
  const id = /^\d+$/.test(texto) ? Number(texto) : 0;
  if (id < 1 || id > ID_MAXIMO) throw invalida();
  return id;
}

export async function lerNovaTransacao(requisicao: Request): Promise<NovaTransacao> {
  const { tipo, valor, descricao } = await lerObjeto(requisicao);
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

export async function lerLogin(requisicao: Request): Promise<{ email: string; senha: string }> {
  const { email, senha } = await lerObjeto(requisicao);
  if (!textoValido(email, 100) || !textoValido(senha, 72)) throw invalida();
  return { email, senha };
}

async function lerObjeto(requisicao: Request): Promise<Record<string, unknown>> {
  let corpo: unknown;
  try {
    corpo = await requisicao.json();
  } catch {
    throw invalida();
  }
  if (typeof corpo !== 'object' || corpo === null || Array.isArray(corpo)) throw invalida();
  return corpo as Record<string, unknown>;
}

/** Conta caracteres Unicode. O Postgres não armazena o caractere nulo. */
function textoValido(texto: unknown, maximo: number): texto is string {
  if (typeof texto !== 'string' || texto === '' || texto.includes('\0')) return false;
  // `length` nunca é menor que o número de caracteres: só conta se passar.
  return texto.length <= maximo || [...texto].length <= maximo;
}
