-- 100 mil contas com 20 transações cada. Tudo é calculado a partir do número da
-- conta e da transação, sem random(): o seed é idêntico em qualquer máquina.

-- ORDER BY n, c intercala as contas no disco, como aconteceria num banco real.
-- Créditos valem de 5000 a 9899 e débitos de 100 a 4999, então o saldo nunca
-- fica negativo durante o histórico.
INSERT INTO transacoes (conta_id, tipo, valor, descricao, criada_em)
SELECT c,
       CASE WHEN n % 2 = 1 THEN 'credito' ELSE 'debito' END,
       CASE WHEN n % 2 = 1 THEN 5000 ELSE 100 END + (c::bigint * 7919 + n * 104729) % 4900,
       'Transacao ' || n,
       timestamptz '2026-01-01 00:00:00+00' + n * interval '1 day' + c * interval '1 second'
FROM generate_series(1, 20) AS n
CROSS JOIN generate_series(1, 100000) AS c
ORDER BY n, c;

-- A senha de todas as contas é "senha-arena" (bcrypt, custo 10).
INSERT INTO contas (id, nome, email, senha_hash, limite, saldo)
SELECT conta_id,
       'Conta ' || conta_id,
       'conta' || conta_id || '@stackarena.test',
       '$2b$10$uW7vYamsPWCkORJb3kjJDeuW4jmyw0dQdwdnFK3kMdGANrws.a3EG',
       100000 * (1 + conta_id % 5),
       sum(CASE tipo WHEN 'credito' THEN valor ELSE -valor END)
FROM transacoes
GROUP BY conta_id
ORDER BY conta_id;

ALTER TABLE contas ADD PRIMARY KEY (id);
ALTER TABLE contas ADD CONSTRAINT contas_email_key UNIQUE (email);
ALTER TABLE transacoes ADD PRIMARY KEY (id);
ALTER TABLE transacoes ADD FOREIGN KEY (conta_id) REFERENCES contas (id);
CREATE INDEX transacoes_conta_id_idx ON transacoes (conta_id, id DESC);

VACUUM (FREEZE, ANALYZE) contas, transacoes;
