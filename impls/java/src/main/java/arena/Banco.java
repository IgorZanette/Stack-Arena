package arena;

import arena.Modelos.Credencial;
import arena.Modelos.Extrato;
import arena.Modelos.NovaTransacao;
import arena.Modelos.Transacao;
import arena.Modelos.TransacaoCriada;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import javax.sql.DataSource;
import org.springframework.stereotype.Component;

/** SQL de referência, em spec/README.md, e transação. */
@Component
class Banco {
  private static final String EXTRATO =
      """
      SELECT c.saldo, c.limite, t.id, t.tipo, t.valor, t.descricao, t.criada_em
      FROM contas c
      LEFT JOIN LATERAL (
          SELECT id, tipo, valor, descricao, criada_em
          FROM transacoes
          WHERE conta_id = c.id
          ORDER BY id DESC
          LIMIT 10
      ) t ON true
      WHERE c.id = ?
      ORDER BY t.id DESC""";

  private static final String MOVER_SALDO =
      """
      UPDATE contas SET saldo = saldo + ?
      WHERE id = ? AND saldo + ? >= -limite
      RETURNING saldo, limite""";

  private static final String INSERIR_TRANSACAO =
      """
      INSERT INTO transacoes (conta_id, tipo, valor, descricao)
      VALUES (?, ?, ?, ?)
      RETURNING id""";

  private static final String CONTA_EXISTE = "SELECT 1 FROM contas WHERE id = ?";

  private static final String CREDENCIAL =
      "SELECT id, nome, senha_hash FROM contas WHERE email = ?";

  private static final DateTimeFormatter ISO =
      DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'");

  private final DataSource pool;

  Banco(DataSource pool) {
    this.pool = pool;
  }

  Extrato extrato(int contaId) throws SQLException {
    try (Connection conexao = pool.getConnection();
        PreparedStatement comando = conexao.prepareStatement(EXTRATO)) {
      comando.setInt(1, contaId);
      try (ResultSet linha = comando.executeQuery()) {
        if (!linha.next()) throw new ErroDaApi(404, "conta_nao_encontrada");
        long saldo = linha.getLong(1);
        long limite = linha.getLong(2);
        List<Transacao> transacoes = new ArrayList<>(10);
        // Uma conta sem transações devolve uma única linha, com os campos de t nulos.
        do {
          long id = linha.getLong(3);
          if (linha.wasNull()) break;
          OffsetDateTime criadaEm = linha.getObject(7, OffsetDateTime.class);
          transacoes.add(
              new Transacao(
                  id,
                  linha.getString(4),
                  linha.getLong(5),
                  linha.getString(6),
                  ISO.format(criadaEm.withOffsetSameInstant(ZoneOffset.UTC))));
        } while (linha.next());
        return new Extrato(contaId, saldo, limite, transacoes);
      }
    }
  }

  TransacaoCriada criarTransacao(int contaId, NovaTransacao nova) throws SQLException {
    long comSinal = nova.tipo().equals("debito") ? -nova.valor() : nova.valor();
    try (Connection conexao = pool.getConnection()) {
      conexao.setAutoCommit(false);
      try {
        TransacaoCriada criada = moverEInserir(conexao, contaId, comSinal, nova);
        if (criada != null) {
          conexao.commit();
          return criada;
        }
        conexao.rollback();
      } catch (SQLException | RuntimeException e) {
        conexao.rollback();
        throw e;
      } finally {
        conexao.setAutoCommit(true);
      }

      // O UPDATE não alterou nenhuma linha: falta descobrir o motivo.
      try (PreparedStatement comando = conexao.prepareStatement(CONTA_EXISTE)) {
        comando.setInt(1, contaId);
        try (ResultSet linha = comando.executeQuery()) {
          if (!linha.next()) throw new ErroDaApi(404, "conta_nao_encontrada");
        }
      }
      throw new ErroDaApi(422, "limite_excedido");
    }
  }

  private static TransacaoCriada moverEInserir(
      Connection conexao, int contaId, long comSinal, NovaTransacao nova) throws SQLException {
    long saldo;
    long limite;
    try (PreparedStatement comando = conexao.prepareStatement(MOVER_SALDO)) {
      comando.setLong(1, comSinal);
      comando.setInt(2, contaId);
      comando.setLong(3, comSinal);
      try (ResultSet linha = comando.executeQuery()) {
        if (!linha.next()) return null;
        saldo = linha.getLong(1);
        limite = linha.getLong(2);
      }
    }
    try (PreparedStatement comando = conexao.prepareStatement(INSERIR_TRANSACAO)) {
      comando.setInt(1, contaId);
      comando.setString(2, nova.tipo());
      comando.setLong(3, nova.valor());
      comando.setString(4, nova.descricao());
      try (ResultSet linha = comando.executeQuery()) {
        linha.next();
        return new TransacaoCriada(linha.getLong(1), saldo, limite);
      }
    }
  }

  Credencial credencial(String email) throws SQLException {
    try (Connection conexao = pool.getConnection();
        PreparedStatement comando = conexao.prepareStatement(CREDENCIAL)) {
      comando.setString(1, email);
      try (ResultSet linha = comando.executeQuery()) {
        if (!linha.next()) return null;
        return new Credencial(linha.getInt(1), linha.getString(2), linha.getString(3));
      }
    }
  }
}
