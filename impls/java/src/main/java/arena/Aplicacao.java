package arena;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import java.net.URI;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/** API do Stack-Arena em Java, com Spring Boot, threads virtuais e JDBC. */
@SpringBootApplication
public class Aplicacao {

  public static void main(String[] args) {
    SpringApplication.run(Aplicacao.class, args);
  }

  /**
   * Pool fixo, com todas as conexões abertas na partida e sem prazo de validade: todas as stacks
   * medem com o mesmo número de conexões já abertas.
   */
  @Bean(destroyMethod = "close")
  HikariDataSource pool() throws SQLException {
    String url = System.getenv("DATABASE_URL");
    if (url == null || url.isEmpty()) throw new IllegalStateException("DATABASE_URL não definida");
    int conexoes = numero("DB_POOL_SIZE", 20);

    // postgres://usuario:senha@host:porta/banco
    URI uri = URI.create(url);
    String[] credencial = uri.getUserInfo().split(":", 2);

    HikariConfig config = new HikariConfig();
    config.setJdbcUrl("jdbc:postgresql://" + uri.getHost() + ":" + uri.getPort() + uri.getPath());
    config.setUsername(credencial[0]);
    config.setPassword(credencial[1]);
    config.setMaximumPoolSize(conexoes);
    config.setMinimumIdle(conexoes);
    config.setMaxLifetime(0);
    config.setIdleTimeout(0);
    config.setKeepaliveTime(0);
    // O pgjdbc só prepara o comando no servidor a partir do 5º uso; aqui, desde o 1º.
    config.addDataSourceProperty("prepareThreshold", "1");

    HikariDataSource pool = new HikariDataSource(config);
    // O Hikari completa o pool aos poucos, em segundo plano. Aqui todas abrem já.
    List<Connection> abertas = new ArrayList<>();
    try {
      for (int i = 0; i < conexoes; i++) abertas.add(pool.getConnection());
    } finally {
      for (Connection conexao : abertas) conexao.close();
    }
    return pool;
  }

  /**
   * Uma thread de bcrypt por CPU. Numa thread virtual, o hash prenderia o núcleo e deixaria as
   * outras requisições esperando.
   */
  @Bean(destroyMethod = "close")
  ExecutorService bcrypt() {
    return Executors.newFixedThreadPool(Runtime.getRuntime().availableProcessors());
  }

  static int numero(String nome, int padrao) {
    String texto = System.getenv(nome);
    if (texto == null || texto.isEmpty()) return padrao;
    try {
      int valor = Integer.parseInt(texto);
      if (valor >= 1) return valor;
    } catch (NumberFormatException e) {
      // cai no erro abaixo
    }
    throw new IllegalStateException(nome + " inválido: " + texto);
  }
}
