// LLM falso do S6: devolve um texto fixo em Server-Sent Events, um token por
// intervalo, imitando o ritmo de uma IA. Não há modelo rodando.
package main

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

const texto = "Seu saldo atual cobre as despesas previstas para este mês. As maiores saídas " +
	"foram mercado e transporte, que somam quase metade dos débitos. Se mantiver o ritmo das " +
	"últimas semanas, sobra uma reserva pequena no fim do mês. Vale rever as assinaturas que " +
	"quase não usa e separar uma parte do próximo crédito antes de começar a gastar."

func main() {
	tokens := numero("TOKENS", 20)
	intervalo := time.Duration(numero("INTERVALO_MS", 50)) * time.Millisecond
	eventos := montarEventos(tokens)

	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"status":"ok"}`)
	})
	stream := func(w http.ResponseWriter, r *http.Request) { transmitir(w, r, eventos, intervalo) }
	mux.HandleFunc("GET /stream", stream)
	// A mesma rota da API, para o k6 medir o LLM sozinho: make llm-calibrar.
	mux.HandleFunc("GET /assistente/stream", stream)

	endereco := ":" + strconv.Itoa(numero("PORT", 8090))
	log.Printf("ouvindo em %s: %d tokens a cada %s", endereco, tokens, intervalo)
	log.Fatal(http.ListenAndServe(endereco, mux))
}

// Os cabeçalhos só saem junto com o primeiro token, como num LLM de verdade: o
// tempo até o primeiro byte da API é o tempo até o primeiro token.
func transmitir(w http.ResponseWriter, r *http.Request, eventos [][]byte, intervalo time.Duration) {
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	controle := http.NewResponseController(w)
	relogio := time.NewTicker(intervalo)
	defer relogio.Stop()
	for _, evento := range eventos {
		select {
		case <-r.Context().Done():
			return
		case <-relogio.C:
		}
		if _, err := w.Write(evento); err != nil {
			return
		}
		if err := controle.Flush(); err != nil {
			return
		}
	}
}

// Um evento por token e o [DONE] no fim, que vai junto com o último token.
func montarEventos(tokens int) [][]byte {
	palavras := strings.Fields(texto)
	eventos := make([][]byte, tokens)
	for i := range eventos {
		token := palavras[i%len(palavras)] + " "
		dado, _ := json.Marshal(struct {
			Token string `json:"token"`
		}{token})
		eventos[i] = []byte("data: " + string(dado) + "\n\n")
	}
	eventos[tokens-1] = append(eventos[tokens-1], "data: [DONE]\n\n"...)
	return eventos
}

func numero(nome string, padrao int) int {
	valor, err := strconv.Atoi(os.Getenv(nome))
	if err != nil || valor < 1 {
		return padrao
	}
	return valor
}
