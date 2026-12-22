import { ErroDaApi } from './erros.ts';

const ID_MAXIMO = 2 ** 31 - 1;

export function lerContaId(texto: string | undefined): number {
  const id = texto !== undefined && /^\d+$/.test(texto) ? Number(texto) : 0;
  if (id < 1 || id > ID_MAXIMO) throw new ErroDaApi(400, 'requisicao_invalida');
  return id;
}
