package main

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// O SQL é o de referência, em spec/README.md. O pgx prepara e reutiliza cada
// comando por conexão.
const (
	sqlExtrato = `
		SELECT c.saldo, c.limite, t.id, t.tipo, t.valor, t.descricao, t.criada_em
		FROM contas c
		LEFT JOIN LATERAL (
			SELECT id, tipo, valor, descricao, criada_em
			FROM transacoes
			WHERE conta_id = c.id
			ORDER BY id DESC
			LIMIT 10
		) t ON true
		WHERE c.id = $1
		ORDER BY t.id DESC`

	sqlMoverSaldo = `
		UPDATE contas SET saldo = saldo + $2
		WHERE id = $1 AND saldo + $2 >= -limite
		RETURNING saldo, limite`

	sqlInserirTransacao = `
		INSERT INTO transacoes (conta_id, tipo, valor, descricao)
		VALUES ($1, $2, $3, $4)
		RETURNING id`

	sqlContaExiste = `SELECT 1 FROM contas WHERE id = $1`

	sqlCredencial = `SELECT id, nome, senha_hash FROM contas WHERE email = $1`
)

var (
	errContaNaoEncontrada = errors.New("conta não encontrada")
	errLimiteExcedido     = errors.New("limite excedido")
)

type banco struct {
	pool *pgxpool.Pool
}

func (b *banco) extrato(ctx context.Context, contaID int32) (extrato, error) {
	e := extrato{ContaID: contaID, Transacoes: make([]transacao, 0, 10)}

	linhas, err := b.pool.Query(ctx, sqlExtrato, contaID)
	if err != nil {
		return e, err
	}
	defer linhas.Close()

	encontrada := false
	for linhas.Next() {
		encontrada = true
		// Uma conta sem transações devolve uma única linha, com estes campos nulos.
		var (
			id, valor       *int64
			tipo, descricao *string
			criadaEm        *time.Time
		)
		if err := linhas.Scan(&e.Saldo, &e.Limite, &id, &tipo, &valor, &descricao, &criadaEm); err != nil {
			return e, err
		}
		if id != nil {
			e.Transacoes = append(e.Transacoes, transacao{
				ID:        *id,
				Tipo:      *tipo,
				Valor:     *valor,
				Descricao: *descricao,
				CriadaEm:  criadaEm.UTC().Format("2006-01-02T15:04:05.000Z"),
			})
		}
	}
	if err := linhas.Err(); err != nil {
		return e, err
	}
	if !encontrada {
		return e, errContaNaoEncontrada
	}
	return e, nil
}

func (b *banco) criarTransacao(ctx context.Context, contaID int32, nova novaTransacao) (transacaoCriada, error) {
	var criada transacaoCriada

	tx, err := b.pool.Begin(ctx)
	if err != nil {
		return criada, err
	}
	// Sem efeito depois do Commit.
	defer tx.Rollback(ctx)

	err = tx.QueryRow(ctx, sqlMoverSaldo, contaID, nova.valorComSinal()).Scan(&criada.Saldo, &criada.Limite)
	if errors.Is(err, pgx.ErrNoRows) {
		if err := tx.Rollback(ctx); err != nil {
			return criada, err
		}
		return criada, b.motivoDaRecusa(ctx, contaID)
	}
	if err != nil {
		return criada, err
	}

	err = tx.QueryRow(ctx, sqlInserirTransacao, contaID, *nova.Tipo, *nova.Valor, *nova.Descricao).Scan(&criada.ID)
	if err != nil {
		return criada, err
	}
	return criada, tx.Commit(ctx)
}

// motivoDaRecusa explica por que o UPDATE não alterou nenhuma linha.
func (b *banco) motivoDaRecusa(ctx context.Context, contaID int32) error {
	var existe int
	err := b.pool.QueryRow(ctx, sqlContaExiste, contaID).Scan(&existe)
	if errors.Is(err, pgx.ErrNoRows) {
		return errContaNaoEncontrada
	}
	if err != nil {
		return err
	}
	return errLimiteExcedido
}

// credencial devolve encontrada = false quando o e-mail não existe.
func (b *banco) credencial(ctx context.Context, email string) (c credencial, encontrada bool, err error) {
	err = b.pool.QueryRow(ctx, sqlCredencial, email).Scan(&c.ContaID, &c.Nome, &c.senhaHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return c, false, nil
	}
	return c, err == nil, err
}
