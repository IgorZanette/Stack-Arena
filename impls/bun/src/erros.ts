export type CodigoDeErro =
  | 'requisicao_invalida'
  | 'credenciais_invalidas'
  | 'conta_nao_encontrada'
  | 'limite_excedido'
  | 'erro_interno';

export type StatusDeErro = 400 | 401 | 404 | 422;

/** Um erro previsto no contrato. */
export class ErroDaApi extends Error {
  readonly status: StatusDeErro;
  readonly codigo: CodigoDeErro;

  constructor(status: StatusDeErro, codigo: CodigoDeErro) {
    super(codigo);
    this.status = status;
    this.codigo = codigo;
  }
}
