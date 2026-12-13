-- Roda depois de toda rodada com escrita. Qualquer número acima de zero
-- desclassifica a stack naquele cenário.
--   saldo_divergente: o saldo não bate com a soma das transações
--   limite_violado:   em algum momento do histórico o saldo passou do limite
-- A ordem por id é a ordem real por conta: a API trava a conta antes de inserir.
WITH historico AS (
    SELECT conta_id,
           sum(CASE tipo WHEN 'credito' THEN valor ELSE -valor END)
               OVER (PARTITION BY conta_id ORDER BY id) AS saldo_apos,
           row_number() OVER (PARTITION BY conta_id ORDER BY id DESC) AS recente
    FROM transacoes
), por_conta AS (
    SELECT conta_id,
           min(saldo_apos) AS menor_saldo,
           max(saldo_apos) FILTER (WHERE recente = 1) AS saldo_final
    FROM historico
    GROUP BY conta_id
)
SELECT count(*) FILTER (WHERE c.saldo <> coalesce(p.saldo_final, 0)) AS saldo_divergente,
       count(*) FILTER (WHERE least(c.saldo, p.menor_saldo) < -c.limite) AS limite_violado
FROM contas c
LEFT JOIN por_conta p ON p.conta_id = c.id;
