export type CodigoDeErro =
  | 'requisicao_invalida'
  | 'credenciais_invalidas'
  | 'conta_nao_encontrada'
  | 'limite_excedido'
  | 'erro_interno';

/** Um erro previsto no contrato. */
export class ErroDaApi extends Error {
  readonly status: number;
  readonly codigo: CodigoDeErro;

  constructor(status: number, codigo: CodigoDeErro) {
    super(codigo);
    this.status = status;
    this.codigo = codigo;
  }
}
