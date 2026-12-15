package arena;

import arena.Modelos.Credencial;
import arena.Modelos.Extrato;
import arena.Modelos.Health;
import arena.Modelos.Login;
import arena.Modelos.LoginOk;
import arena.Modelos.TransacaoCriada;
import at.favre.lib.crypto.bcrypt.BCrypt;
import at.favre.lib.crypto.bcrypt.LongPasswordStrategies;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.json.JsonMapper;

/** Rotas do contrato. */
@RestController
class Api {
  // Corta a senha em 72 bytes, como o bcrypt faz nas outras stacks. Sem isto, a biblioteca
  // recusaria senhas maiores; a senha tem até 72 caracteres, que podem passar de 72 bytes.
  private static final BCrypt.Verifyer BCRYPT =
      BCrypt.verifyer(
          BCrypt.Version.VERSION_2B, LongPasswordStrategies.truncate(BCrypt.Version.VERSION_2B));

  private static final Health OK = new Health("ok");

  private final Banco banco;
  private final JsonMapper json;
  private final ExecutorService bcrypt;

  Api(Banco banco, JsonMapper json, ExecutorService bcrypt) {
    this.banco = banco;
    this.json = json;
    this.bcrypt = bcrypt;
  }

  @GetMapping("/health")
  Health health() {
    return OK;
  }

  @GetMapping("/contas/{id}/extrato")
  Extrato extrato(@PathVariable String id) throws Exception {
    return banco.extrato(Entrada.contaId(id));
  }

  @PostMapping("/contas/{id}/transacoes")
  @ResponseStatus(HttpStatus.CREATED)
  TransacaoCriada transacoes(@PathVariable String id, HttpServletRequest requisicao)
      throws Exception {
    int contaId = Entrada.contaId(id);
    return banco.criarTransacao(contaId, Entrada.novaTransacao(json, requisicao.getInputStream()));
  }

  @PostMapping("/auth/login")
  LoginOk login(HttpServletRequest requisicao) throws Exception {
    Login login = Entrada.login(json, requisicao.getInputStream());
    // A conexão já voltou ao pool quando o bcrypt começa.
    Credencial credencial = banco.credencial(login.email());
    if (credencial == null || !senhaConfere(login.senha(), credencial.senhaHash())) {
      throw new ErroDaApi(401, "credenciais_invalidas");
    }
    return new LoginOk(credencial.id(), credencial.nome());
  }

  private boolean senhaConfere(String senha, String hash) throws Exception {
    byte[] bytes = senha.getBytes(StandardCharsets.UTF_8);
    byte[] esperado = hash.getBytes(StandardCharsets.UTF_8);
    try {
      return bcrypt.submit(() -> BCRYPT.verify(bytes, esperado).verified).get();
    } catch (ExecutionException e) {
      throw (Exception) e.getCause();
    }
  }
}
