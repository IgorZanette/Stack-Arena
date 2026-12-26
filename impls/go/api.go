package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"strconv"

	"golang.org/x/crypto/bcrypt"
)

const corpoMaximo = 64 << 10

type api struct {
	banco *banco
	llm   *llm
	// Uma vaga por CPU: no máximo tantos hashes ao mesmo tempo, como nas outras
	// stacks. Sem limite, todos dividiriam os núcleos e ficariam lentos juntos.
	bcrypt chan struct{}
}

func (a *api) rotas() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", a.health)
	mux.HandleFunc("GET /contas/{id}/extrato", a.extrato)
	mux.HandleFunc("POST /contas/{id}/transacoes", a.criarTransacao)
	mux.HandleFunc("POST /auth/login", a.login)
	mux.HandleFunc("GET /assistente/stream", a.assistente)
	return mux
}

func (a *api) health(w http.ResponseWriter, _ *http.Request) {
	responder(w, http.StatusOK, struct {
		Status string `json:"status"`
	}{"ok"})
}

func (a *api) extrato(w http.ResponseWriter, r *http.Request) {
	contaID, ok := lerContaID(r)
	if !ok {
		responderErro(w, http.StatusBadRequest, "requisicao_invalida")
		return
	}
	e, err := a.banco.extrato(r.Context(), contaID)
	if err != nil {
		responderFalha(w, r, err)
		return
	}
	responder(w, http.StatusOK, e)
}

func (a *api) criarTransacao(w http.ResponseWriter, r *http.Request) {
	contaID, ok := lerContaID(r)
	var nova novaTransacao
	if !ok || !lerCorpo(w, r, &nova) || !nova.valida() {
		responderErro(w, http.StatusBadRequest, "requisicao_invalida")
		return
	}
	criada, err := a.banco.criarTransacao(r.Context(), contaID, nova)
	if err != nil {
		responderFalha(w, r, err)
		return
	}
	responder(w, http.StatusCreated, criada)
}

func (a *api) login(w http.ResponseWriter, r *http.Request) {
	var pedido pedidoLogin
	if !lerCorpo(w, r, &pedido) || !pedido.valido() {
		responderErro(w, http.StatusBadRequest, "requisicao_invalida")
		return
	}
	// A conexão já voltou ao pool quando o bcrypt começa.
	c, encontrada, err := a.banco.credencial(r.Context(), *pedido.Email)
	if err != nil {
		responderFalha(w, r, err)
		return
	}
	if !encontrada {
		responderErro(w, http.StatusUnauthorized, "credenciais_invalidas")
		return
	}
	confere, err := a.conferirSenha(r.Context(), c.senhaHash, *pedido.Senha)
	if err != nil {
		responderFalha(w, r, err)
		return
	}
	if !confere {
		responderErro(w, http.StatusUnauthorized, "credenciais_invalidas")
		return
	}
	responder(w, http.StatusOK, c)
}

// conferirSenha espera uma vaga e só então calcula o hash.
func (a *api) conferirSenha(ctx context.Context, hash, senha string) (bool, error) {
	select {
	case a.bcrypt <- struct{}{}:
	case <-ctx.Done():
		return false, ctx.Err()
	}
	defer func() { <-a.bcrypt }()
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(senha)) == nil, nil
}

func lerContaID(r *http.Request) (int32, bool) {
	texto := r.PathValue("id")
	// O ParseInt aceitaria um sinal na frente, como em "+5".
	if texto == "" || texto[0] < '0' || texto[0] > '9' {
		return 0, false
	}
	id, err := strconv.ParseInt(texto, 10, 32)
	return int32(id), err == nil && id >= 1
}

func lerCorpo(w http.ResponseWriter, r *http.Request, destino any) bool {
	corpo, err := io.ReadAll(http.MaxBytesReader(w, r.Body, corpoMaximo))
	return err == nil && json.Unmarshal(corpo, destino) == nil
}

func responder(w http.ResponseWriter, status int, corpo any) {
	dados, err := json.Marshal(corpo)
	if err != nil {
		log.Printf("serializar resposta: %v", err)
		w.WriteHeader(http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	w.Write(dados)
}

func responderErro(w http.ResponseWriter, status int, codigo string) {
	responder(w, status, struct {
		Erro string `json:"erro"`
	}{codigo})
}

// responderFalha traduz os erros do banco para o contrato.
func responderFalha(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, errContaNaoEncontrada):
		responderErro(w, http.StatusNotFound, "conta_nao_encontrada")
	case errors.Is(err, errLimiteExcedido):
		responderErro(w, http.StatusUnprocessableEntity, "limite_excedido")
	default:
		log.Printf("%s %s: %v", r.Method, r.URL.Path, err)
		responderErro(w, http.StatusInternalServerError, "erro_interno")
	}
}
