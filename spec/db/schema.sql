-- Tabelas sem chaves nem índices: o seed carrega os dados e os cria no fim.
-- Não há CHECK de limite de propósito: quem precisa garantir a regra é a API,
-- e a checagem de consistência denuncia a stack que falhar.
CREATE TABLE contas (
    id         integer NOT NULL,
    nome       text    NOT NULL,
    email      text    NOT NULL,
    senha_hash text    NOT NULL,
    limite     bigint  NOT NULL,
    saldo      bigint  NOT NULL
);

CREATE TABLE transacoes (
    id        bigint GENERATED ALWAYS AS IDENTITY,
    conta_id  integer        NOT NULL,
    tipo      text           NOT NULL CHECK (tipo IN ('credito', 'debito')),
    valor     bigint         NOT NULL CHECK (valor > 0),
    descricao text           NOT NULL,
    criada_em timestamptz(3) NOT NULL DEFAULT now()
);
