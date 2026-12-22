"""O que é medido e como: stacks, cenários, experimentos, critérios e tempos.

Só dados. O runner mede a partir daqui, e o site e o simulador leem os mesmos nomes.
"""

# O critério de todas as stacks; o S4 e o S6 têm um p99 próprio, em CENARIOS.
SLO_P99_MS = 100
SLO_ERROS = 0.001

# As sete da comparação principal. Cada uma é uma pasta em impls/. As versões exatas
# estão em docs/equidade.md.
STACKS = {
    "go": {
        "nome": "Go",
        "versao": "Go 1.27",
        "bibliotecas": "net/http · pgx",
        "execucao": "compilada",
        "modelo": "1 processo, goroutines",
    },
    "rust": {
        "nome": "Rust",
        "versao": "Rust 1.100",
        "bibliotecas": "Axum · SQLx",
        "execucao": "compilada",
        "modelo": "1 processo, Tokio",
    },
    "zig": {
        "nome": "Zig",
        "versao": "Zig 0.17",
        "bibliotecas": "http.zig · pg.zig",
        "execucao": "compilada",
        "modelo": "1 processo, threads",
    },
    "java": {
        "nome": "Java",
        "versao": "Java 25",
        "bibliotecas": "Spring Boot · HikariCP",
        "execucao": "JIT",
        "modelo": "threads virtuais",
    },
    "node": {
        "nome": "Node.js",
        "versao": "Node.js 26",
        "bibliotecas": "Fastify · pg",
        "execucao": "JIT",
        "modelo": "2 processos",
    },
    "bun": {
        "nome": "Bun",
        "versao": "Bun 1.4",
        "bibliotecas": "Hono",
        "execucao": "JIT",
        "modelo": "2 processos",
    },
    "python": {
        "nome": "Python",
        "versao": "Python 3.15",
        "bibliotecas": "FastAPI · asyncpg",
        "execucao": "interpretada",
        "modelo": "2 processos, asyncio",
    },
}

# Como cada cenário é medido, na ordem da medição:
#   capacidade  busca a maior taxa no SLO e faz as rodadas na taxa comum
#   taxa_fixa   só as rodadas, na taxa dada
#   saturacao   rodadas acima da capacidade que a stack teve no cenário `base`
#   partida     sem carga: tempo até a primeira resposta, memória e imagem
CENARIOS = {
    # Sem busca: o k6 satura antes das APIs mais rápidas, e o resultado seria a
    # capacidade dele. A taxa fixa compara quanta CPU cada stack gasta por requisição.
    "S1": {"nome": "Overhead", "unidade": "req/s", "tipo": "taxa_fixa", "taxa": 10_000},
    "S2": {"nome": "Leitura", "unidade": "req/s", "tipo": "capacidade", "inicial": 2000},
    "S3": {"nome": "Escrita disputada", "unidade": "req/s", "tipo": "capacidade", "inicial": 1000, "escrita": True},
    # Um bcrypt de custo 10 leva dezenas de milissegundos. Com o SLO de 100 ms, o
    # cenário mediria o custo do hash, e não quantos cabem em paralelo.
    "S4": {"nome": "Login com bcrypt", "unidade": "logins/s", "tipo": "capacidade", "inicial": 20, "minima": 1, "p99_ms": 500},
    "S5": {"nome": "Mix realista", "unidade": "req/s", "tipo": "capacidade", "inicial": 2000, "escrita": True},
    # Cada conversa dura ~1 s, então a capacidade é também o número de conversas
    # simultâneas. O p99 aceito é a conversa ideal, de 1 s, mais os 100 ms do SLO.
    "S6": {"nome": "Streaming de IA", "unidade": "conversas", "tipo": "capacidade", "inicial": 200, "p99_ms": 1100, "llm": True},
    "S8": {"nome": "Saturação", "unidade": "req/s", "tipo": "saturacao", "base": "S5", "escrita": True},
    "S7": {"nome": "Partida", "unidade": "ms", "tipo": "partida"},
}
# Experimentos, medidos depois de tudo, nos cenários dados, com a taxa comum só das
# stacks de cada um. Resultados em results/<pasta>/experimentos/. Há dois tipos:
#   base e variacoes  a stack e versões dela em que só uma peça muda. A base é medida
#                     de novo ao lado delas; as variações ficam fora da comparação principal
#   atraso_do_banco_ms  as stacks da medição de novo, com esse atraso a mais em cada ida
#                     e volta até o banco, comparadas com o próprio resultado sem ele
# `nomes` é o que muda em cada versão, para o site.
EXPERIMENTOS = {
    # Isola o framework: o mesmo Node, o mesmo pg e o mesmo código fora das rotas.
    # S1 mede o custo do framework sem banco; S2 e S5, o peso dele numa API real.
    "frameworks-node": {
        "base": "node",
        "variacoes": ["node-express", "node-hono"],
        "cenarios": ["S1", "S2", "S5"],
        "nomes": {"node": "Fastify", "node-express": "Express", "node-hono": "Hono"},
    },
    # O mesmo código da Java, compilado para um binário nativo com o GraalVM: sem JVM e
    # sem JIT. O S7 mostra o ganho na partida e na memória; S1 e S5, o custo em CPU.
    "java-nativo": {
        "base": "java",
        "variacoes": ["java-nativo"],
        "cenarios": ["S1", "S5", "S7"],
        "nomes": {"java": "JVM", "java-nativo": "Nativo"},
    },
    # Em produção, o banco fica em outra máquina, a uma rede de distância. Com 1 ms a
    # mais em cada consulta, uma transação prende a conexão do pool por mais tempo.
    "banco-remoto": {"atraso_do_banco_ms": 1, "cenarios": ["S5"]},
}

CONFIG = {
    "buscas": 3,
    # O primeiro degrau encontra a API recém-iniciada e aquece o JIT. Nos seguintes,
    # ela já está quente, e a rampa só abre as conexões do k6.
    "busca_aquecimento_inicial": 30,
    "busca_aquecimento": 10,
    "busca_duracao": 15,
    # As repetições partem da capacidade já achada, em passos de 10%.
    "busca_fator_das_repeticoes": 1.1,
    "rodadas": 3,
    "aquecimento": 60,
    "duracao": 60,
    # Nas rodadas, a linha do tempo desde a partida da API, em janelas deste tamanho.
    "linha_do_tempo_janela": 5,
    # S8: a sobrecarga, em múltiplos da capacidade, e a volta a uma carga folgada.
    "sobrecarga": 1.5,
    "recuperacao_fracao": 0.5,
    "recuperacao": 60,
    "recuperacao_janela": 5,
    # S7: partidas por stack e espera antes de medir a memória ociosa.
    "partidas": 3,
    "espera_ociosa": 10,
}
