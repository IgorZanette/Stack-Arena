package arena;

import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Transforma as exceções nas respostas de erro do contrato. */
@RestControllerAdvice
class Erros {
  private static final Logger log = LoggerFactory.getLogger(Erros.class);

  @ExceptionHandler(ErroDaApi.class)
  ResponseEntity<Map<String, String>> previsto(ErroDaApi erro) {
    return ResponseEntity.status(erro.status).body(Map.of("erro", erro.codigo));
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<?> inesperado(Exception erro) {
    // Rota inexistente, método errado e afins: fora do contrato, com o status do Spring.
    if (erro instanceof ErrorResponse doSpring) {
      return ResponseEntity.status(doSpring.getStatusCode()).build();
    }
    log.error("falha inesperada", erro);
    return ResponseEntity.status(500).body(Map.of("erro", "erro_interno"));
  }
}
