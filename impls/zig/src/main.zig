//! API do Stack-Arena em Zig, com http.zig e pg.zig.
const std = @import("std");
const httpz = @import("httpz");
const pg = @import("pg");

const api = @import("api.zig");
const assistente = @import("assistente.zig");

// O http.zig registra uma linha por thread ao encerrar.
pub const std_options: std.Options = .{
    .log_scope_levels = &.{.{ .scope = .websocket, .level = .warn }},
};

var servidor_ativo: ?*httpz.Server(*api.App) = null;

pub fn main(init: std.process.Init) !void {
    const io = init.io;
    const alocador = init.gpa;
    const ambiente = init.environ_map;

    const porta = try numero(ambiente, "PORT", 8080);
    const conexoes = try numero(ambiente, "DB_POOL_SIZE", 20);
    const url = ambiente.get("DATABASE_URL") orelse {
        std.log.err("DATABASE_URL não definida", .{});
        return error.Configuracao;
    };
    const llm_url = ambiente.get("LLM_URL") orelse {
        std.log.err("LLM_URL não definida", .{});
        return error.Configuracao;
    };
    var llm = try assistente.Llm.init(io, alocador, llm_url);
    defer llm.deinit();

    // Abre todas as conexões já na partida: todas as stacks medem com o mesmo
    // número de conexões abertas.
    const pool = try pg.Pool.initUri(io, alocador, try std.Uri.parse(url), .{
        .size = @intCast(conexoes),
        .timeout = 10_000,
    });
    defer pool.deinit();

    const cpus: u16 = @intCast(std.Thread.getCpuCount() catch 1);
    var app = api.App{
        .pool = pool,
        .io = io,
        .alocador = alocador,
        .llm = &llm,
        .bcrypt = .{ .permits = cpus },
    };

    var servidor = try httpz.Server(*api.App).init(io, alocador, .{
        .address = .all(@intCast(porta)),
        // Uma thread de rede por CPU, que lê as requisições e envia as respostas.
        .workers = .{ .count = cpus },
        // As rotas rodam nestas threads e esperam o banco bloqueadas. Precisam ser
        // mais que as conexões, para que nenhuma conexão fique ociosa.
        .thread_pool = .{ .count = 32 },
    }, &app);
    defer servidor.deinit();

    var rotas = try servidor.router(.{});
    rotas.get("/health", api.health, .{});
    rotas.get("/contas/:id/extrato", api.extrato, .{});
    rotas.post("/contas/:id/transacoes", api.transacoes, .{});
    rotas.post("/auth/login", api.login, .{});
    rotas.get("/assistente/stream", assistente.stream, .{});

    // Termina as requisições em andamento e sai de listen().
    servidor_ativo = &servidor;
    const acao: std.posix.Sigaction = .{
        .handler = .{ .handler = parar },
        .mask = std.posix.sigemptyset(),
        .flags = 0,
    };
    std.posix.sigaction(std.posix.SIG.TERM, &acao, null);
    std.posix.sigaction(std.posix.SIG.INT, &acao, null);

    std.log.info("ouvindo em :{d}", .{porta});
    try servidor.listen();
}

fn parar(_: std.posix.SIG) callconv(.c) void {
    if (servidor_ativo) |servidor| {
        servidor_ativo = null;
        servidor.stop();
    }
}

fn numero(ambiente: *const std.process.Environ.Map, nome: []const u8, padrao: u32) !u32 {
    const texto = ambiente.get(nome) orelse return padrao;
    if (texto.len == 0) return padrao;
    const valor = std.fmt.parseInt(u16, texto, 10) catch 0;
    if (valor < 1) {
        std.log.err("{s} inválido: {s}", .{ nome, texto });
        return error.Configuracao;
    }
    return valor;
}
