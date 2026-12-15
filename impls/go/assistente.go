package main

import (
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"time"
)

// llm repassa o streaming do LLM ao cliente, pedaço por pedaço.
type llm struct {
	url     string
	cliente *http.Client
}

func novoLLM(url string) (*llm, error) {
	if url == "" {
		return nil, errors.New("LLM_URL não definida")
	}
	// Por padrão, o Go guarda só 2 conexões ociosas por destino e fecharia o
	// resto a cada resposta.
	transporte := http.DefaultTransport.(*http.Transport).Clone()
	transporte.MaxIdleConns = 0
	transporte.MaxIdleConnsPerHost = 1 << 16
	transporte.IdleConnTimeout = 90 * time.Second
	return &llm{url: url, cliente: &http.Client{Transport: transporte}}, nil
}

func (a *api) assistente(w http.ResponseWriter, r *http.Request) {
	pedido, err := http.NewRequestWithContext(r.Context(), http.MethodGet, a.llm.url, nil)
	if err != nil {
		responderFalha(w, r, err)
		return
	}
	resposta, err := a.llm.cliente.Do(pedido)
	if err != nil {
		responderFalha(w, r, err)
		return
	}
	defer resposta.Body.Close()
	if resposta.StatusCode != http.StatusOK {
		responderFalha(w, r, fmt.Errorf("LLM respondeu %d", resposta.StatusCode))
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.WriteHeader(http.StatusOK)
	controle := http.NewResponseController(w)
	pedaco := make([]byte, 4096)
	for {
		n, err := resposta.Body.Read(pedaco)
		if n > 0 {
			if _, errEscrita := w.Write(pedaco[:n]); errEscrita != nil {
				return
			}
			if errEscrita := controle.Flush(); errEscrita != nil {
				return
			}
		}
		if err != nil {
			// Depois do status 200, só resta encerrar a conexão.
			if !errors.Is(err, io.EOF) {
				log.Printf("%s %s: %v", r.Method, r.URL.Path, err)
			}
			return
		}
	}
}
