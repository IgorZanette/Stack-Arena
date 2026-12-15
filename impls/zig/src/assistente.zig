//! Repasse do streaming do LLM (S6).
//!
//! As rotas rodam num pool de 32 threads. Se cada conversa, de ~1 s, ocupasse uma
//! delas, a Zig não passaria de 32 conversas simultâneas. Por isso a rota só
//! entrega a conexão a uma thread própria, que chama o LLM e só então escreve o
//! status, como pede o contrato. No fim, a conexão com o cliente é fechada, o que
//! marca o fim do corpo.
const std = @import("std");
const httpz = @import("httpz");

const App = @import("api.zig").App;

pub const Llm = struct {
    cliente: std.http.Client,
    uri: std.Uri,

    pub fn init(io: std.Io, alocador: std.mem.Allocator, url: []const u8) !Llm {
        var cliente: std.http.Client = .{ .allocator = alocador, .io = io };
        // O padrão guarda só 32 conexões ociosas e fecharia o resto.
        cliente.connection_pool.free_size = std.math.maxInt(u16);
        return .{ .cliente = cliente, .uri = try std.Uri.parse(url) };
    }

    pub fn deinit(self: *Llm) void {
        self.cliente.deinit();
    }
};

const cabecalho_ok = "HTTP/1.1 200 OK\r\n" ++
    "Content-Type: text/event-stream\r\n" ++
    "Cache-Control: no-cache\r\n" ++
    "Connection: close\r\n\r\n";

const corpo_do_erro = "{\"erro\":\"erro_interno\"}";
const resposta_de_erro = std.fmt.comptimePrint(
    "HTTP/1.1 500 Internal Server Error\r\n" ++
        "Content-Type: application/json\r\n" ++
        "Content-Length: {d}\r\n" ++
        "Connection: close\r\n\r\n{s}",
    .{ corpo_do_erro.len, corpo_do_erro },
);

/// Tudo o que a thread da conversa usa; vive até ela terminar.
const Conversa = struct {
    app: *App,
    cliente: std.Io.net.Stream,
    respondeu: bool = false,
    transferencia: [4096]u8 = undefined,
    saida: [4096]u8 = undefined,
};

pub fn stream(app: *App, _: *httpz.Request, res: *httpz.Response) !void {
    const conversa = try app.alocador.create(Conversa);
    errdefer app.alocador.destroy(conversa);
    conversa.* = .{ .app = app, .cliente = res.conn.stream };
    try res.conn.blockingMode();
    // Daqui em diante o http.zig não escreve nada nesta conexão.
    try res.disown();
    const thread = std.Thread.spawn(.{}, conversar, .{conversa}) catch |erro| {
        std.log.err("GET /assistente/stream, thread: {s}", .{@errorName(erro)});
        conversa.cliente.close(app.io);
        app.alocador.destroy(conversa);
        return;
    };
    thread.detach();
}

fn conversar(conversa: *Conversa) void {
    const app = conversa.app;
    defer {
        conversa.cliente.close(app.io);
        app.alocador.destroy(conversa);
    }
    var saida = conversa.cliente.writer(app.io, &conversa.saida);
    repassar(conversa, &saida.interface) catch |erro| {
        // Depois do status 200, só resta encerrar a conexão.
        if (conversa.respondeu) return;
        std.log.err("GET /assistente/stream, conversa: {s}", .{@errorName(erro)});
        saida.interface.writeAll(resposta_de_erro) catch return;
        saida.interface.flush() catch return;
    };
}

fn repassar(conversa: *Conversa, saida: *std.Io.Writer) !void {
    const llm = conversa.app.llm;
    var pedido = try llm.cliente.request(.GET, llm.uri, .{ .redirect_behavior = .not_allowed });
    defer pedido.deinit();
    try pedido.sendBodiless();
    var resposta = try pedido.receiveHead(&.{});
    if (resposta.head.status != .ok) return error.LlmFalhou;

    try saida.writeAll(cabecalho_ok);
    try saida.flush();
    conversa.respondeu = true;

    // Cada leitura devolve o que já chegou do LLM, e vai ao cliente na hora.
    const corpo = resposta.reader(&conversa.transferencia);
    while (true) {
        _ = corpo.stream(saida, .unlimited) catch |erro| switch (erro) {
            error.EndOfStream => return,
            else => return erro,
        };
        try saida.flush();
    }
}
