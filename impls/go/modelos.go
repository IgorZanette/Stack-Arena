package main

import (
	"strings"
	"unicode/utf8"
)

const valorMaximo = 100_000_000

type extrato struct {
	ContaID    int32       `json:"conta_id"`
	Saldo      int64       `json:"saldo"`
	Limite     int64       `json:"limite"`
	Transacoes []transacao `json:"transacoes"`
}

type transacao struct {
	ID        int64  `json:"id"`
	Tipo      string `json:"tipo"`
	Valor     int64  `json:"valor"`
	Descricao string `json:"descricao"`
	CriadaEm  string `json:"criada_em"`
}

type transacaoCriada struct {
	ID     int64 `json:"id"`
	Saldo  int64 `json:"saldo"`
	Limite int64 `json:"limite"`
}

// Nos corpos de entrada, ponteiro nulo indica campo ausente.

type novaTransacao struct {
	Tipo      *string `json:"tipo"`
	Valor     *int64  `json:"valor"`
	Descricao *string `json:"descricao"`
}

func (n novaTransacao) valida() bool {
	return n.Tipo != nil && (*n.Tipo == "credito" || *n.Tipo == "debito") &&
		n.Valor != nil && *n.Valor >= 1 && *n.Valor <= valorMaximo &&
		textoValido(n.Descricao, 100)
}

func (n novaTransacao) valorComSinal() int64 {
	if *n.Tipo == "debito" {
		return -*n.Valor
	}
	return *n.Valor
}

type pedidoLogin struct {
	Email *string `json:"email"`
	Senha *string `json:"senha"`
}

func (p pedidoLogin) valido() bool {
	return textoValido(p.Email, 100) && textoValido(p.Senha, 72)
}

type credencial struct {
	ContaID   int32  `json:"conta_id"`
	Nome      string `json:"nome"`
	senhaHash string
}

// textoValido conta caracteres, não bytes. O Postgres não armazena o caractere nulo.
func textoValido(texto *string, maximo int) bool {
	return texto != nil && *texto != "" &&
		utf8.RuneCountInString(*texto) <= maximo &&
		!strings.ContainsRune(*texto, 0)
}
