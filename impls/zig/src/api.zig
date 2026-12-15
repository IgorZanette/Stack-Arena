//! Rotas e erros do contrato.
const std = @import("std");
const httpz = @import("httpz");
const pg = @import("pg");

const banco = @import("banco.zig");
const Llm = @import("assistente.zig").Llm;
const entrada = @import("entrada.zig");

pub const App = struct {
    pool: *pg.Pool,
    io: std.Io,
    alocador: std.mem.Allocator,
    llm: *Llm,
    /// Uma permissão por CPU: são no máximo tantos hashes ao mesmo tempo.
    bcrypt: std.Io.Semaphore,

    /// Os erros do contrato saem das rotas como erros do Zig e viram a resposta
    /// aqui. Qualquer outro é falha inesperada.
    pub fn uncaughtError(_: *App, req: *httpz.Request, res: *httpz.Response, erro: anyerror) void {
        const status: u16, const codigo: []const u8 = switch (erro) {
            error.RequisicaoInvalida => .{ 400, "requisicao_invalida" },
            error.CredenciaisInvalidas => .{ 401, "credenciais_invalidas" },
            error.ContaNaoEncontrada => .{ 404, "conta_nao_encontrada" },
            error.LimiteExcedido => .{ 422, "limite_excedido" },
            else => blk: {
                std.log.err("{s} {s}: {s}", .{ @tagName(req.method), req.url.path, @errorName(erro) });
                break :blk .{ 500, "erro_interno" };
            },
        };
        res.status = status;
        res.json(.{ .erro = codigo }, .{}) catch {};
    }

    pub fn notFound(_: *App, _: *httpz.Request, res: *httpz.Response) !void {
        res.status = 404;
    }
};

pub fn health(_: *App, _: *httpz.Request, res: *httpz.Response) !void {
    try res.json(.{ .status = "ok" }, .{});
}

pub fn extrato(app: *App, req: *httpz.Request, res: *httpz.Response) !void {
    const conta_id = try entrada.contaId(req.param("id").?);
    try res.json(try banco.extrato(app.pool, res.arena, conta_id), .{});
}

pub fn transacoes(app: *App, req: *httpz.Request, res: *httpz.Response) !void {
    const conta_id = try entrada.contaId(req.param("id").?);
    const nova = try entrada.novaTransacao(req.arena, req.body());
    res.status = 201;
    try res.json(try banco.criarTransacao(app.pool, conta_id, nova), .{});
}

pub fn login(app: *App, req: *httpz.Request, res: *httpz.Response) !void {
    const dados = try entrada.login(req.arena, req.body());
    // A conexão já voltou ao pool quando o bcrypt começa.
    const credencial = try banco.credencial(app.pool, res.arena, dados.email) orelse
        return error.CredenciaisInvalidas;

    try app.bcrypt.wait(app.io);
    defer app.bcrypt.post(app.io);
    // O bcrypt só usa os primeiros 72 bytes, como nas outras stacks.
    std.crypto.pwhash.bcrypt.strVerify(credencial.senha_hash, dados.senha, .{
        .silently_truncate_password = true,
    }) catch |erro| switch (erro) {
        error.PasswordVerificationFailed => return error.CredenciaisInvalidas,
        else => return erro,
    };
    try res.json(.{ .conta_id = credencial.id, .nome = credencial.nome }, .{});
}
