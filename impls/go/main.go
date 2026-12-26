// API do Stack-Arena em Go, com net/http e pgx.
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"runtime"
	"strconv"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	if err := executar(); err != nil {
		log.Fatal(err)
	}
}

func executar() error {
	ctx, parar := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer parar()

	assistente, err := novoLLM(os.Getenv("LLM_URL"))
	if err != nil {
		return err
	}
	pool, err := abrirPool(ctx, os.Getenv("DATABASE_URL"), env("DB_POOL_SIZE", "20"))
	if err != nil {
		return err
	}
	defer pool.Close()

	aplicacao := &api{
		banco:  &banco{pool: pool},
		llm:    assistente,
		bcrypt: make(chan struct{}, runtime.GOMAXPROCS(0)),
	}
	servidor := &http.Server{
		Addr:              ":" + env("PORT", "8080"),
		Handler:           aplicacao.rotas(),
		ReadHeaderTimeout: 5 * time.Second,
	}

	falha := make(chan error, 1)
	go func() { falha <- servidor.ListenAndServe() }()
	log.Printf("ouvindo em %s", servidor.Addr)

	select {
	case err := <-falha:
		return err
	case <-ctx.Done():
	}

	// Termina as requisições em andamento antes de fechar o pool.
	limite, cancelar := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelar()
	return servidor.Shutdown(limite)
}

// abrirPool mantém o pool sempre cheio: todas as stacks medem com o mesmo
// número de conexões já abertas.
func abrirPool(ctx context.Context, url, tamanho string) (*pgxpool.Pool, error) {
	if url == "" {
		return nil, errors.New("DATABASE_URL não definida")
	}
	conexoes, err := strconv.ParseInt(tamanho, 10, 32)
	if err != nil || conexoes < 1 {
		return nil, fmt.Errorf("DB_POOL_SIZE inválido: %q", tamanho)
	}
	config, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	config.MaxConns = int32(conexoes)
	config.MinConns = int32(conexoes)

	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("conectar ao banco: %w", err)
	}
	return pool, nil
}

func env(nome, padrao string) string {
	if valor := os.Getenv(nome); valor != "" {
		return valor
	}
	return padrao
}
