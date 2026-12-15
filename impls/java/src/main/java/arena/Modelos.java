package arena;

import java.util.List;

/** Formatos do JSON. A entrada é validada em Entrada.java. */
final class Modelos {
  private Modelos() {}

  record Transacao(long id, String tipo, long valor, String descricao, String criada_em) {}

  record Extrato(int conta_id, long saldo, long limite, List<Transacao> transacoes) {}

  record NovaTransacao(String tipo, long valor, String descricao) {}

  record TransacaoCriada(long id, long saldo, long limite) {}

  record Login(String email, String senha) {}

  record LoginOk(int conta_id, String nome) {}

  record Credencial(int id, String nome, String senhaHash) {}

  record Health(String status) {}
}
