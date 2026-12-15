package arena;

/** Erro previsto no contrato, que vira {"erro": codigo}. */
public class ErroDaApi extends RuntimeException {
  private static final long serialVersionUID = 1L;

  final int status;
  final String codigo;

  ErroDaApi(int status, String codigo) {
    super(codigo, null, false, false);
    this.status = status;
    this.codigo = codigo;
  }

  static ErroDaApi invalida() {
    return new ErroDaApi(400, "requisicao_invalida");
  }
}
