package arena;

import arena.Modelos.Login;
import arena.Modelos.NovaTransacao;
import java.io.IOException;
import java.io.InputStream;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Lê e valida os corpos. A validação é feita sobre a árvore do JSON, e não com a conversão
 * automática do Jackson, que aceitaria "1", true e 1.5 no lugar de 1.
 */
final class Entrada {
  private static final int LIMITE_DO_CORPO = 64 * 1024;
  private static final int ID_MAXIMO = Integer.MAX_VALUE;

  private Entrada() {}

  static int contaId(String texto) {
    if (texto.isEmpty() || texto.length() > 10) throw ErroDaApi.invalida();
    long id = 0;
    for (int i = 0; i < texto.length(); i++) {
      char c = texto.charAt(i);
      if (c < '0' || c > '9') throw ErroDaApi.invalida();
      id = id * 10 + (c - '0');
    }
    if (id < 1 || id > ID_MAXIMO) throw ErroDaApi.invalida();
    return (int) id;
  }

  static NovaTransacao novaTransacao(JsonMapper json, InputStream corpo) throws IOException {
    JsonNode no = objeto(json, corpo);
    String tipo = texto(no, "tipo", 7);
    if (!tipo.equals("credito") && !tipo.equals("debito")) throw ErroDaApi.invalida();
    JsonNode valor = no.get("valor");
    if (valor == null || !valor.isIntegralNumber() || !valor.canConvertToLong()) {
      throw ErroDaApi.invalida();
    }
    long v = valor.longValue();
    if (v < 1 || v > 100_000_000) throw ErroDaApi.invalida();
    return new NovaTransacao(tipo, v, texto(no, "descricao", 100));
  }

  static Login login(JsonMapper json, InputStream corpo) throws IOException {
    JsonNode no = objeto(json, corpo);
    return new Login(texto(no, "email", 100), texto(no, "senha", 72));
  }

  private static JsonNode objeto(JsonMapper json, InputStream corpo) throws IOException {
    byte[] bytes = corpo.readNBytes(LIMITE_DO_CORPO + 1);
    if (bytes.length > LIMITE_DO_CORPO) throw ErroDaApi.invalida();
    JsonNode no;
    try {
      no = json.readTree(bytes);
    } catch (JacksonException e) {
      throw ErroDaApi.invalida();
    }
    if (no == null || !no.isObject()) throw ErroDaApi.invalida();
    return no;
  }

  /** O tamanho conta caracteres Unicode. O Postgres não armazena o caractere nulo. */
  private static String texto(JsonNode no, String campo, int maximo) {
    JsonNode valor = no.get(campo);
    if (valor == null || !valor.isString()) throw ErroDaApi.invalida();
    String texto = valor.stringValue();
    int tamanho = texto.codePointCount(0, texto.length());
    if (tamanho < 1 || tamanho > maximo || texto.indexOf('\0') >= 0) throw ErroDaApi.invalida();
    return texto;
  }
}
