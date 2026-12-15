//! Leitura e validação da entrada.
//!
//! O corpo é lido como JSON genérico e conferido campo a campo. A conversão
//! automática do std.json aceitaria "1" no lugar de 1.
const std = @import("std");

const LIMITE_DO_CORPO = 64 * 1024;

pub const Tipo = enum { credito, debito };

pub const NovaTransacao = struct {
    tipo: Tipo,
    valor: i64,
    descricao: []const u8,
};

pub const Login = struct {
    email: []const u8,
    senha: []const u8,
};

pub fn contaId(texto: []const u8) error{RequisicaoInvalida}!i32 {
    if (texto.len == 0 or texto.len > 10) return error.RequisicaoInvalida;
    var id: i64 = 0;
    for (texto) |c| {
        if (c < '0' or c > '9') return error.RequisicaoInvalida;
        id = id * 10 + (c - '0');
    }
    if (id < 1 or id > std.math.maxInt(i32)) return error.RequisicaoInvalida;
    return @intCast(id);
}

pub fn novaTransacao(arena: std.mem.Allocator, corpo: ?[]const u8) !NovaTransacao {
    const campos = try objeto(arena, corpo);
    const tipo = std.meta.stringToEnum(Tipo, try campoTexto(campos, "tipo", 7)) orelse
        return error.RequisicaoInvalida;
    const valor = switch (campos.get("valor") orelse return error.RequisicaoInvalida) {
        .integer => |v| v,
        else => return error.RequisicaoInvalida,
    };
    if (valor < 1 or valor > 100_000_000) return error.RequisicaoInvalida;
    return .{ .tipo = tipo, .valor = valor, .descricao = try campoTexto(campos, "descricao", 100) };
}

pub fn login(arena: std.mem.Allocator, corpo: ?[]const u8) !Login {
    const campos = try objeto(arena, corpo);
    return .{ .email = try campoTexto(campos, "email", 100), .senha = try campoTexto(campos, "senha", 72) };
}

fn objeto(arena: std.mem.Allocator, corpo: ?[]const u8) !std.json.ObjectMap {
    const bytes = corpo orelse return error.RequisicaoInvalida;
    if (bytes.len > LIMITE_DO_CORPO) return error.RequisicaoInvalida;
    const valor = std.json.parseFromSliceLeaky(std.json.Value, arena, bytes, .{
        .duplicate_field_behavior = .use_last,
    }) catch |erro| switch (erro) {
        error.OutOfMemory => return erro,
        else => return error.RequisicaoInvalida,
    };
    return switch (valor) {
        .object => |o| o,
        else => error.RequisicaoInvalida,
    };
}

/// O tamanho conta caracteres Unicode. O Postgres não armazena o caractere nulo.
fn campoTexto(campos: std.json.ObjectMap, nome: []const u8, maximo: usize) ![]const u8 {
    const valor = switch (campos.get(nome) orelse return error.RequisicaoInvalida) {
        .string => |s| s,
        else => return error.RequisicaoInvalida,
    };
    const tamanho = std.unicode.utf8CountCodepoints(valor) catch return error.RequisicaoInvalida;
    if (tamanho < 1 or tamanho > maximo) return error.RequisicaoInvalida;
    if (std.mem.indexOfScalar(u8, valor, 0) != null) return error.RequisicaoInvalida;
    return valor;
}
