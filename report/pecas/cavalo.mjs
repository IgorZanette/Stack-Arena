// O cavalo do Zig: cabeça esculpida em planos, crina de placas encaixadas e armadura no
// pescoço. É a peça de referência do conjunto, e a cabeça dele é a logo.
// De perfil, virado para a esquerda: x é o comprimento, y a altura e z a largura.
import { M, afastar, apoiar, apoio, corpo, filete, grupo, por, rebite, talhar } from './componentes.mjs';
import { cranio } from './cranio.mjs';
import { casca, entre, espelhar, loft, normal, rebaixar, soma } from './solidos.mjs';

/** Cada seção do pescoço: frente (x, y), nuca (x, y) e meia largura no meio, na frente e na nuca. */
const PESCOCO = [
  [-2.25, -0.1, 2.25, -0.1, 2.1, 0.95, 0.95],
  [-2.5, 1, 2.5, 0.95, 1.95, 0.8, 0.7],
  [-2.35, 2.3, 2.7, 2.4, 1.68, 0.62, 0.5],
  [-1.7, 3.5, 2.72, 3.9, 1.42, 0.5, 0.4],
  [-0.9, 4.7, 2.45, 5.4, 1.18, 0.42, 0.34],
  [-0.6, 6, 1.85, 6.8, 1, 0.4, 0.3],
  [-0.8, 7.3, 0.95, 7.95, 0.86, 0.38, 0.26],
  [-0.8, 8.3, 0, 8.68, 0.62, 0.34, 0.24],
];
const secao = (s) => { const i = Math.min(PESCOCO.length - 2, Math.max(0, Math.floor(s))); return entre(PESCOCO[i], PESCOCO[i + 1], s - i); };
/**
 * Volta inteira do pescoço na altura s, afastada da pele. Cada marca vai de 0, na frente, a
 * 1, na nuca; os pontos vão da frente à nuca por um lado e voltam pelo outro.
 */
function volta(s, marcas, folga = 0) {
  const [fx, fy, nx, ny, meio, frente, nuca] = secao(s), c = Math.hypot(nx - fx, ny - fy);
  const meia = (u) => (u < 0.3 ? frente + ((meio - frente) * u) / 0.3 : u < 0.72 ? meio * (1 - (0.12 * (u - 0.3)) / 0.42) : meio * 0.88 + ((nuca - meio * 0.88) * (u - 0.72)) / 0.28);
  const lado = marcas.map((u) => [u * c, meia(u)]);
  return afastar([...lado, ...lado.map(([x, z]) => [x, -z]).reverse()], -folga).map(([x, z]) => [fx + ((nx - fx) * x) / c, fy + ((ny - fy) * x) / c, z]);
}

/** Lâmina que dá a volta no pescoço, com um bico e uma dobra no meio de cada lado. */
function gola(alto, baixo, esmalte) {
  const marcas = [0, 0.3, 0.52, 0.72, 1], bico = (anel, outro) => anel.map((p, i) => (i === 2 || i === 7 ? outro[i] : p));
  const cima = bico(volta(alto, marcas, 0.05), volta(alto, marcas, 0.1)), barra = bico(volta(baixo, marcas, 0.3), volta(baixo - 0.26, marcas, 0.36));
  // O esmalte bordô fica embutido em cada plano da lâmina, com a obsidiana de moldura.
  const lamina = casca(loft([barra, cima], M.obsidiana, { tampas: false }), 0.14, esmalte && { frente: (f) => rebaixar(f, 0.2, 0.06, M.bordo) });
  const rebites = esmalte ? [] : [1, 3].flatMap((i) => [i, 9 - i].map((k) => { const p = entre(barra[k], cima[k], 0.3), n = [0, 0, i === k ? 1 : -1]; return apoiar(apoio(soma(p, n, -0.02), soma(n, [i === 1 ? -0.4 : 0.4, 0, 0])), rebite(0.085)); }));
  return grupo(talhar(lamina, 0.045), rebites, filete(barra.map((p) => soma(p, [0, 0.05, 0])), { largura: 0.07, altura: 0.035, fechado: true, acima: barra.map(([x, , z]) => [x * 0.5, 0.3, z]) }));
}

/**
 * Placa da crina: abraça a nuca, com um bico no lado do pescoço, e vira uma lâmina para trás.
 * Como telha, a borda de cima fica rente à pele, por baixo da placa anterior, e a de baixo
 * passa por cima da seguinte. `angulo` é a inclinação da lâmina, em graus.
 */
function placaDaCrina(s, angulo, longe, material) {
  const MEIA = 0.44, a = (angulo * Math.PI) / 180, sai = [Math.cos(a), Math.sin(a), 0], cai = [sai[1], -sai[0], 0];
  const folga = (t) => 0.04 + ((s + MEIA - t) / MEIA) * 0.13;
  const pele = (t, u) => volta(t, [0, 0.3, u, 1], folga(t))[2], crista = (t) => { const [x, y] = volta(t, [0, 0.3, 0.72, 1], folga(t))[3]; return [x, y, 0]; };
  const [cimo, base, aba, bico, vinco, canto] = [crista(s + MEIA), crista(s - MEIA), pele(s + MEIA, 0.78), pele(s - 0.2, 0.48), pele(s, 0.78), pele(s - MEIA, 0.78)];
  const ponta = soma(crista(s), sai, longe), dorso = soma(soma(crista(s), sai, longe * 0.32), [0, 0, 1], 0.36), barriga = soma(entre(base, ponta, 0.5), cai, longe * 0.07);
  const metade = [[aba, bico, vinco], [cimo, aba, vinco, dorso], [cimo, dorso, ponta], [bico, canto, vinco], [vinco, canto, base, dorso], [dorso, base, barriga], [dorso, barriga, ponta]].map((p) => ({ p: normal(p)[2] < 0 ? [...p].reverse() : p, m: material }));
  return talhar(casca([...metade, ...espelhar(metade)], 0.09), 0.035);
}

/** Orelha em concha, com o oco bordô virado para a frente. */
const orelha = () => talhar(loft([
  [[0.34, -0.3, 0], [-0.26, -0.3, 0.34], [0.02, -0.3, 0], [-0.26, -0.3, -0.3]],
  [[0.44, 0.5, 0.02], [-0.34, 0.54, 0.4], [0.05, 0.5, 0.04], [-0.34, 0.54, -0.28]],
  Array.from({ length: 4 }, () => [-0.06, 1.5, 0.04]),
], (_, i) => (i === 1 || i === 2 ? M.bordo : M.obsidiana)), 0.04);

function cabeca() {
  // Da nuca ao ombro: altura no pescoço, inclinação e comprimento de cada placa.
  const crina = [[6.8, 62, 1.95], [6.2, 46, 1.8], [5.65, 30, 2.6], [5.1, 15, 2], [4.55, 0, 2.45], [4, -15, 1.8], [3.45, -30, 1.95]];
  return grupo(
    // Embaixo das golas o pescoço é mais fino, para não atravessar os planos delas.
    talhar(loft(PESCOCO.map((_, s) => volta(s, [0, 0.3, 0.72, 1], s < 3 ? -0.22 : 0)), M.obsidiana), 0.07),
    crina.map(([s, angulo, longe], i) => placaDaCrina(s, angulo, longe, i % 2 ? M.obsidiana : M.bordo)),
    gola(1.5, 0.55),
    gola(2.25, 1.25, true),
    gola(3, 1.95),
    cranio(),
    [[0.46, 0.2, 0.02], [-0.46, -0.24, -0.14]].map(([z, abre, gira]) => { const o = orelha(); if (z < 0) o.scale.z = -1; const g = grupo(o); g.rotation.set(abre, 0, gira); return por(g, -0.82, 8.86, z); }),
  );
}

export const cavalo = () => grupo(
  corpo([[2.42, 2.25], [2.62, 2.45], [2.62, 2.75], [2.3, 3]], M.pedra),
  por(cabeca(), 0.2, 2.75, 0),
);
