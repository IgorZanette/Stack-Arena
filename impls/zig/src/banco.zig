//! SQL de referência, em spec/README.md, e transação.
//!
//! Com cache_name, o pg.zig prepara cada comando uma vez por conexão e depois
//! só envia os parâmetros.
const std = @import("std");
const pg = @import("pg");

const NovaTransacao = @import("entrada.zig").NovaTransacao;

const EXTRATO =
    \\SELECT c.saldo, c.limite, t.id, t.tipo, t.valor, t.descricao, t.criada_em
    \\FROM contas c
    \\LEFT JOIN LATERAL (
    \\    SELECT id, tipo, valor, descricao, criada_em
    \\    FROM transacoes
    \\    WHERE conta_id = c.id
    \\    ORDER BY id DESC
    \\    LIMIT 10
    \\) t ON true
    \\WHERE c.id = $1
    \\ORDER BY t.id DESC
;

const MOVER_SALDO =
    \\UPDATE contas SET saldo = saldo + $2
    \\WHERE id = $1 AND saldo + $2 >= -limite
    \\RETURNING saldo, limite
;

const INSERIR_TRANSACAO =
    \\INSERT INTO transacoes (conta_id, tipo, valor, descricao)
    \\VALUES ($1, $2, $3, $4)
    \\RETURNING id
;

const CONTA_EXISTE = "SELECT 1 FROM contas WHERE id = $1";

const CREDENCIAL = "SELECT id, nome, senha_hash FROM contas WHERE email = $1";

pub const Transacao = struct {
    id: i64,
    tipo: []const u8,
    valor: i64,
    descricao: []const u8,
    criada_em: []const u8,
};

pub const Extrato = struct {
    conta_id: i32,
    saldo: i64,
    limite: i64,
    transacoes: []const Transacao,
};

pub const TransacaoCriada = struct {
    id: i64,
    saldo: i64,
    limite: i64,
};

pub const Credencial = struct {
    id: i32,
    nome: []const u8,
    senha_hash: []const u8,
};

/// Os textos vêm copiados para `arena`: os do pg.zig só valem até a próxima linha.
pub fn extrato(pool: *pg.Pool, arena: std.mem.Allocator, conta_id: i32) !Extrato {
    const resultado = try pool.queryOpts(EXTRATO, .{conta_id}, .{ .cache_name = "extrato" });
    defer resultado.deinit();

    const primeira = try resultado.next() orelse return error.ContaNaoEncontrada;
    var saida = Extrato{
        .conta_id = conta_id,
        .saldo = try primeira.get(i64, 0),
        .limite = try primeira.get(i64, 1),
        .transacoes = &.{},
    };

    var transacoes: std.ArrayList(Transacao) = try .initCapacity(arena, 10);
    var linha: ?pg.Row = primeira;
    while (linha) |l| : (linha = try resultado.next()) {
        // Uma conta sem transações devolve uma única linha, com os campos de t nulos.
        const id = try l.get(?i64, 2) orelse break;
        try transacoes.append(arena, .{
            .id = id,
            .tipo = try arena.dupe(u8, try l.get([]const u8, 3)),
            .valor = try l.get(i64, 4),
            .descricao = try arena.dupe(u8, try l.get([]const u8, 5)),
            .criada_em = try iso(arena, try l.get(i64, 6)),
        });
    }
    try resultado.drain();
    saida.transacoes = transacoes.items;
    return saida;
}

pub fn criarTransacao(pool: *pg.Pool, conta_id: i32, nova: NovaTransacao) !TransacaoCriada {
    const conexao = try pool.acquire();
    defer conexao.release();

    if (try moverEInserir(conexao, conta_id, nova)) |criada| return criada;

    // O UPDATE não alterou nenhuma linha: falta descobrir o motivo.
    var existe = try conexao.rowOpts(CONTA_EXISTE, .{conta_id}, .{ .cache_name = "conta-existe" }) orelse
        return error.ContaNaoEncontrada;
    existe.deinit() catch {};
    return error.LimiteExcedido;
}

/// Confirma se o UPDATE alterou a conta; senão, ou se algo falhar, desfaz.
fn moverEInserir(conexao: *pg.Conn, conta_id: i32, nova: NovaTransacao) !?TransacaoCriada {
    const com_sinal = if (nova.tipo == .debito) -nova.valor else nova.valor;

    try conexao.begin();
    errdefer conexao.rollback() catch {};

    var conta = try conexao.rowOpts(MOVER_SALDO, .{ conta_id, com_sinal }, .{ .cache_name = "mover-saldo" }) orelse {
        try conexao.rollback();
        return null;
    };
    const saldo = try conta.get(i64, 0);
    const limite = try conta.get(i64, 1);
    try conta.deinit();

    var inserida = (try conexao.rowOpts(INSERIR_TRANSACAO, .{
        conta_id, @tagName(nova.tipo), nova.valor, nova.descricao,
    }, .{ .cache_name = "inserir-transacao" })).?;
    const id = try inserida.get(i64, 0);
    try inserida.deinit();

    try conexao.commit();
    return .{ .id = id, .saldo = saldo, .limite = limite };
}

pub fn credencial(pool: *pg.Pool, arena: std.mem.Allocator, email: []const u8) !?Credencial {
    var linha = try pool.rowOpts(CREDENCIAL, .{email}, .{ .cache_name = "credencial" }) orelse return null;
    defer linha.deinit() catch {};
    return .{
        .id = try linha.get(i32, 0),
        .nome = try arena.dupe(u8, try linha.get([]const u8, 1)),
        .senha_hash = try arena.dupe(u8, try linha.get([]const u8, 2)),
    };
}

/// Microssegundos desde 1970 em 2026-01-31T12:00:00.123Z.
fn iso(arena: std.mem.Allocator, micros: i64) ![]const u8 {
    const segundos: u64 = @intCast(@divFloor(micros, std.time.us_per_s));
    const milis: u64 = @intCast(@divFloor(@mod(micros, std.time.us_per_s), std.time.us_per_ms));
    const momento = std.time.epoch.EpochSeconds{ .secs = segundos };
    const ano_dia = momento.getEpochDay().calculateYearDay();
    const mes_dia = ano_dia.calculateMonthDay();
    const dia = momento.getDaySeconds();
    return std.fmt.allocPrint(arena, "{d:0>4}-{d:0>2}-{d:0>2}T{d:0>2}:{d:0>2}:{d:0>2}.{d:0>3}Z", .{
        ano_dia.year,
        mes_dia.month.numeric(),
        mes_dia.day_index + 1,
        dia.getHoursIntoDay(),
        dia.getMinutesIntoHour(),
        dia.getSecondsIntoMinute(),
        milis,
    });
}
