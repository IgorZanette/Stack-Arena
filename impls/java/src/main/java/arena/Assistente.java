package arena;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.concurrent.Executors;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Repasse do streaming do LLM (S6). */
@RestController
class Assistente {
  // O cliente do JDK guarda as conexões ociosas sem limite por destino.
  private final HttpClient cliente =
      HttpClient.newBuilder()
          .version(HttpClient.Version.HTTP_1_1)
          .executor(Executors.newVirtualThreadPerTaskExecutor())
          .build();
  private final HttpRequest pedido;

  Assistente() {
    String url = System.getenv("LLM_URL");
    if (url == null || url.isEmpty()) throw new IllegalStateException("LLM_URL não definida");
    pedido = HttpRequest.newBuilder(URI.create(url)).GET().build();
  }

  /**
   * O status só sai depois da resposta do LLM; daí em diante, cada pedaço vai ao cliente assim
   * que chega. A thread virtual fica parada na leitura sem prender um núcleo.
   */
  @GetMapping("/assistente/stream")
  void stream(HttpServletResponse resposta) throws Exception {
    HttpResponse<InputStream> llm = cliente.send(pedido, HttpResponse.BodyHandlers.ofInputStream());
    try (InputStream corpo = llm.body()) {
      if (llm.statusCode() != 200) {
        throw new IllegalStateException("LLM respondeu " + llm.statusCode());
      }
      resposta.setContentType("text/event-stream");
      resposta.setHeader("Cache-Control", "no-cache");
      OutputStream saida = resposta.getOutputStream();
      byte[] pedaco = new byte[4096];
      try {
        for (int lidos; (lidos = corpo.read(pedaco)) != -1; ) {
          saida.write(pedaco, 0, lidos);
          saida.flush();
        }
      } catch (IOException e) {
        // Depois do status 200, só resta encerrar a conexão; o cliente pode ter desistido.
      }
    }
  }
}
