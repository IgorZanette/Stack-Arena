// As sete peças. Todas usam o mesmo pedestal e os mesmos materiais; muda a arquitetura.
import * as THREE from 'three';
import { cavalo } from './cavalo.mjs';
import { M, OITAVO, RAIO, afastar, aro, contraforte, corpo, cravo, emVolta, espelhado, filete, gema, grupo, lapidar, larguraEm, marcar, naFace, nervura, ogiva, pedestal, placa, polar, pontoNaFace, por, prismoide, sobreFace, talhar } from './componentes.mjs';
import { casca, cavar, extrusao, intersecao, loft, mover, rebaixar, solido } from './solidos.mjs';

const MEIA_FACE = Math.tan(OITAVO / 2);
const QUARTO = OITAVO * 2;
/** Forma que abre uma cavidade numa face do corpo. */
const vao = (perfil, angulo, y, contorno, fundura, { parede = M.pedra, fundo = M.vazio } = {}) => mover(extrusao(contorno, -fundura, 0.6, (trecho) => (trecho === 'fundo' ? fundo : parede)), sobreFace(perfil, angulo, y));

/** Placa em pé com um arco cavado na face da frente. */
function placaComArco(contorno, espessura, material, arco, fundura, fundo) {
  const vazio = extrusao(arco, espessura - fundura, espessura + 0.5, (trecho) => (trecho === 'fundo' ? fundo : material));
  return solido(cavar(lapidar(extrusao(contorno, 0, espessura, material), 0.055), [vazio], [{ p: contorno.map(([x, y]) => [x, y, espessura]) }]));
}

/** Cruz pátea com uma aresta no meio de cada braço. */
function cruz(braco, dentro, fora, aba, aresta) {
  const girado = (q, [x, y, z]) => [[x, y, z], [-y, x, z], [-x, -y, z], [y, -x, z]][q], faces = [];
  for (let q = 0; q < 4; q++) {
    const [a, b, c, d, o, p] = [[dentro, -dentro, aba], [braco, -fora, aba], [braco, fora, aba], [dentro, dentro, aba], [0, 0, aresta], [braco * 0.8, 0, aresta * 0.85]].map((v) => girado(q, v));
    const frente = [[a, b, p, o], [b, c, p], [c, d, o, p]], atras = frente.map((f) => f.map(([x, y, z]) => [x, y, -z]).reverse());
    const lados = [[a, b], [b, c], [c, d]].map(([u, v]) => [[u[0], u[1], -u[2]], [v[0], v[1], -v[2]], v, u]);
    faces.push(...[...frente, ...atras, ...lados].map((f) => ({ p: f, m: M.ouro })));
  }
  return solido(faces);
}

function rei() {
  const manto = [[2.6, 3], [1.98, 4.7], [1.6, 8.2]], tunica = [[2.4, 2.95], [1.79, 4.7], [1.4, 8.2]];
  // O manto fecha na gola e abre até a barra; por dentro o forro é bordô.
  const vaos = [0.92, 0.62, 0.2], beirada = (l) => manto.map(([a, y], j) => [l * vaos[j], y, a]);
  const pano = loft(manto.map(([a, y], j) => [beirada(1)[j], ...Array.from({ length: 8 }, (_, i) => polar((i + 0.5) * OITAVO, a * RAIO, y)), beirada(-1)[j]]), M.obsidiana, { fechado: false, dentro: [0, 5.5, 0] });
  // Cada plano inteiro do manto é um painel rebaixado; as duas tiras ao lado da abertura, não.
  const painel = (f, i) => (i % 9 && i % 9 < 8 ? rebaixar(f, 0.17, 0.05, M.obsidiana) : [f]);
  const ombro = (k, l, a, y) => polar((k + l / 2) * OITAVO, a * (l ? RAIO : 1), y);
  const mantelete = Array.from({ length: 8 }, (_, k) => [[[-1, 1.98, 8.55], [1, 1.98, 8.55], [1, 1.2, 9.05], [-1, 1.2, 9.05]], [[-1, 2.14, 8.02], [0, 2.3, 7.5], [1, 2.14, 8.02], [1, 1.98, 8.55], [-1, 1.98, 8.55]]].map((f) => ({ p: f.map((v) => ombro(k, ...v)), m: M.obsidiana }))).flat();
  const barra = Array.from({ length: 8 }, (_, k) => [ombro(k, 0, 2.31, 7.54), ombro(k, 1, 2.15, 8.06)]).flat();
  const faixa = [[1.32, 9.48], [1.5, 9.62], [1.94, 10.88]];
  const ponta = [[-0.77, -0.12], [0.77, -0.12], [0.77, 0.3], [0.6, 0.78], [0, 1.5], [-0.6, 0.78], [-0.77, 0.3]], arco = ogiva(0.62, 0.98, 0.06);
  return grupo(
    corpo([[2.42, 2.25], [2.62, 2.45], [2.62, 2.8], [2.3, 3.02]], M.pedra),
    corpo(tunica, M.bordo),
    talhar(casca(pano, 0.16, { avesso: M.bordo, frente: painel }), 0.05),
    [1, -1].map((l) => filete(beirada(l).map(([x, y, z]) => [x + l * 0.07, y, z]), { largura: 0.09, acima: [0, 0.25, 1] })),
    // O brasão: a coroa sobre o eixo que sobe até a gola.
    naFace(tunica, 0, 3.95, placa([[-0.4, -0.3], [0.4, -0.3], [0.5, 0.3], [0.21, 0.02], [0, 0.5], [-0.21, 0.02], [-0.5, 0.3]], 0.05, M.ouro, 0.02), por(cravo(0.24, 0.4), 0, -0.62, 0)),
    naFace(tunica, 0, 4.9, filete([[0, -0.32], [0, 0]], { largura: 0.1 })),
    naFace(tunica, 0, 4.95, filete([[0, -0.05], [0, 2.6]], { largura: 0.1 })),
    talhar(casca(mantelete, 0.15), 0.05),
    filete(barra, { largura: 0.09, fechado: true, acima: barra.map(([x, , z]) => [x, 0.6, z]) }),
    corpo([[1.3, 8.9], [1.12, 9.12], [1.12, 9.34], [1.34, 9.5]], M.grafite),
    corpo(faixa, M.obsidiana),
    aro(1.54, 9.58, 0.1),
    aro(1.97, 10.74, 0.13),
    naFace(faixa, 0, 10.22, gema(0.56, 0.84)),
    [1, 2, 3].map((k) => naFace(faixa, k * QUARTO, 10.22, cravo(0.4, 0.62))),
    // Quatro pontas em arco ogival, a da frente acima da gema, e entre elas as hastes que viram a cruz.
    emVolta(4, () => naFace([[1.9, 10.8], [2.02, 12.8]], 0, 10.86, por(placaComArco(ponta, 0.26, M.obsidiana, arco, 0.08, M.bordo), 0, 0, -0.26))),
    emVolta(4, () => naFace([[1.9, 10.8], [1.96, 11.8]], 0, 10.86, por(placa(espelhado([[0.7, -0.1], [0.7, 0.08], [0, 0.4]]), 0.2, M.obsidiana, 0.04), 0, 0, -0.2)), OITAVO),
    corpo([[1.6, 10.8], [1.58, 11.2], [1.28, 11.95], [0.76, 12.5], [0.4, 12.75]], M.bordo),
    emVolta(4, () => nervura([[1.62, 10.8, 0.2, 0.2], [1.62, 11.24, 0.2, 0.2], [1.33, 12, 0.2, 0.2], [0.78, 12.57, 0.2, 0.2], [0.3, 12.8, 0.2, 0.2]], M.ouro), OITAVO),
    corpo([[0.5, 12.68], [0.46, 12.94], [0.2, 13.24]], M.ouro, { chanfro: 0.03 }),
    por(cruz(0.84, 0.17, 0.42, 0.07, 0.2), 0, 14.02, 0),
  );
}

/** O emblema da rainha: uma flor de metal, com uma lâmina no meio e uma folha de cada lado, grossa
 * o bastante para assentar nos dois lados do vinco. */
const flor = () => grupo(
  placa([[0, -0.3], [0.17, 0.12], [0, 0.72], [-0.17, 0.12]], 0.17, M.ouro, 0.025),
  [1, -1].map((l) => { const c = [[0.05, -0.3], [0.32, -0.08], [0.5, 0.34], [0.24, 0.16], [0.13, -0.06]].map(([x, y]) => [x * l, y]); return placa(l < 0 ? c.reverse() : c, 0.15, M.ouro, 0.02); }),
  placa([[-0.24, -0.44], [0.24, -0.44], [0.2, -0.34], [-0.2, -0.34]], 0.15, M.ouro, 0.02),
  por(cravo(0.2, 0.36), 0, -0.68, 0.05),
);

function rainha() {
  const saia = [[2.44, 2.95], [1.8, 5], [1.02, 8.2]], largo = (y) => pontoNaFace(saia, 0, 0, y, 0.12)[2] * MEIA_FACE;
  // A sobressaia é uma flor de lâminas sobre o bordô, quatro longas e quatro curtas, cada uma
  // com um vinco no meio.
  const folha = (k) => (k % 2 ? [[largo(5), 5], [0.62, 4.66], [0, 4]] : [[largo(5), 5], [0.76, 4.4], [0.5, 3.75], [0, 3.15]]);
  const nela = (k, [x, y, vinco = 0]) => pontoNaFace(saia, k * OITAVO, x, y, 0.12 + vinco);
  const sobressaia = Array.from({ length: 8 }, (_, k) => {
    const meia = folha(k), joelho = [0, 5, 0.13], metade = [[...meia, joelho], [meia[0], joelho, [0, 8.2, 0.05], [largo(8.2), 8.2]]];
    const lado = (l) => metade.map((f) => f.map(([x, y, vinco]) => nela(k, [x * l, y, vinco])));
    return [...lado(-1), ...lado(1).map((f) => f.reverse())].map((p) => ({ p, m: M.obsidiana }));
  }).flat();
  // Sete pontas de mesma largura, baixas na frente e altas e finas atrás.
  const passo = (Math.PI * 2) / 7;
  const coroa = [-3, -2, -1, 0, 1, 2, 3].flatMap((k) => {
    const t = k * passo, h = [1.5, 2, 2.45, 2.75][Math.abs(k)];
    const [pe, vale] = [(l) => polar(t + (l * passo) / 2, 1.58, 10.9), (l) => polar(t + (l * passo) / 2, 1.92, 11.75)], [meio, crista, bico] = [polar(t, 1.72, 10.9), polar(t, 2.16, 11.7), polar(t, 2.2 + h * 0.06, 10.9 + h)];
    return [[pe(-1), meio, crista, vale(-1)], [meio, pe(1), vale(1), crista], [vale(-1), crista, bico], [crista, vale(1), bico]].map((p) => ({ p, m: M.obsidiana }));
  });
  return grupo(
    corpo([[2.46, 2.25], [2.62, 2.45], [2.62, 2.75], [2.4, 2.98]], M.pedra),
    corpo(saia, M.bordo),
    talhar(casca(sobressaia, 0.12), 0.045),
    [0, 4].map((k) => { const m = folha(k), linha = [...m.map(([x, y]) => [-x, y]), ...m.slice(0, -1).reverse()].map(([x, y]) => [x * 0.93, y + 0.05]); return filete(linha.map((v) => nela(k, v)), { largura: 0.08, acima: polar(k * OITAVO, 1, 0.3) }); }),
    naFace(saia, 0, 4.9, por(flor(), 0, 0, 0.14)),
    // Um colar só, entre o vestido e o pescoço.
    corpo([[1.06, 8.1], [1.46, 8.62], [1.5, 8.78], [0.8, 9.3]], M.obsidiana),
    aro(1.53, 8.62, 0.12),
    corpo([[0.8, 9.2], [0.72, 9.6], [0.76, 10.1]], M.grafite),
    corpo([[0.8, 10.02], [1.02, 10.2], [1.5, 10.95]], M.obsidiana),
    aro(1.56, 10.84, 0.13),
    talhar(casca(coroa, 0.15, { avesso: M.bordo }), 0.04),
    // A gema fica no fundo da coroa, presa por um pé de ouro.
    corpo([[1.42, 10.95], [1.05, 11.3], [0.42, 11.44]], M.obsidiana),
    corpo([[0.24, 11.4], [0.36, 11.62], [0.36, 11.72]], M.ouro, { chanfro: 0.03 }),
    solido(prismoide([[0.08, 11.6], [0.34, 11.92], [0.34, 12], [0.14, 12.34]], M.gema, { lados: 6 })),
  );
}

function torre() {
  const fuste = [[2.12, 3.25], [1.94, 6.8]], janela = ogiva(0.74, 2.2), cega = ogiva(0.72, 2), seteira = ogiva(0.18, 1.2);
  const vaos = [0, 1, 2, 3].flatMap((k) => [
    vao(fuste, k * QUARTO, 3.95, janela, 0.62),
    vao(fuste, k * QUARTO + OITAVO, 4.05, cega, 0.16, { fundo: M.bordo }),
    vao(fuste, k * QUARTO + OITAVO, 4.4, seteira, 0.6),
  ]);
  const bruto = prismoide(fuste, M.pedra), parapeito = [[1.95, 6.7], [2.62, 7.1], [2.76, 7.28], [2.76, 7.42]];
  const alta = espelhado([[0.72, 0], [0.72, 0.98], [0.52, 0.98], [0.52, 1.12], [0, 1.66]]), baixa = espelhado([[0.62, 0], [0.62, 0.86], [0.36, 1.14]]);
  return grupo(
    corpo([[2.5, 2.25], [2.74, 2.45], [2.74, 3], [2.34, 3.3]], M.pedra),
    solido(cavar(lapidar(bruto, 0.07), vaos, bruto)),
    // Molduras das janelas: a da frente leva o ouro.
    [0, 1, 2, 3].map((k) => naFace(fuste, k * QUARTO, 3.95, filete(afastar(janela, 0.07), { largura: 0.16, altura: 0.09, material: M.grafite, fechado: true }), k % 2 ? [] : filete(janela, { largura: 0.07, altura: 0.05, fechado: true }))),
    [0, 1, 2, 3].map((k) => naFace(fuste, k * QUARTO + OITAVO, 4.05, filete(afastar(cega, 0.06), { largura: 0.13, altura: 0.07, material: M.grafite, fechado: true }))),
    // Colunas nas quinas: sapata, fuste e um capitel que segura o parapeito.
    emVolta(8, () => contraforte([[1.6, 2.95], [2.76, 2.95], [2.76, 3.36], [2.6, 3.6], [2.52, 3.8], [2.38, 6], [2.44, 6.25], [2.9, 6.98], [2.9, 7.2], [1.6, 7.2]], 0.44, M.grafite, 0.06), OITAVO / 2),
    corpo(parapeito, M.pedra),
    corpo([[2.7, 7.4], [2.7, 7.88]], M.bordo),
    aro(2.79, 7.38, 0.1),
    emVolta(8, () => por(placa(espelhado([[0.2, 0], [0.2, 0.4]]), 0.2, M.pedra, 0.04), 0, 7.46, 2.76), OITAVO / 2),
    corpo([[2.78, 7.86], [2.78, 8.1], [2.7, 8.16]], M.pedra),
    // Ameias de dois tamanhos sobre uma mureta contínua.
    talhar(casca(prismoide([[2.72, 8.1], [2.72, 8.42]], M.pedra).slice(0, 8), 0.45), 0.05),
    emVolta(4, () => por(grupo(placaComArco(alta, 0.5, M.pedra, ogiva(0.2, 0.72, 0.24), 0.3, M.vazio), por(filete([[-0.5, 1.1], [0, 1.62], [0.5, 1.1]], { largura: 0.08 }), 0, 0, 0.5)), 0, 8.1, 2.24)),
    emVolta(4, () => por(placa(baixa, 0.46, M.pedra, 0.06), 0, 8.1, 2.26), OITAVO),
    corpo([[1.7, 8.05], [1.7, 8.3], [0.05, 8.95]], M.bordo),
  );
}

function bispo() {
  const veste = [[2.24, 2.92], [1.62, 4.1], [1.06, 6.6]], RASO = 0.1, fundo = veste.map(([a, y]) => [a - RASO, y]);
  // Quatro painéis bordô rebaixados no próprio corpo, entre quatro faces de obsidiana.
  const aneis = veste.map(([a, y]) => Array.from({ length: 8 }, (_, k) => {
    const t = k * OITAVO, m = a * MEIA_FACE * 0.72, em = (x, d) => [Math.sin(t) * d + Math.cos(t) * x, y, Math.cos(t) * d - Math.sin(t) * x], canto = polar((k - 0.5) * OITAVO, a * RAIO, y);
    return k % 2 ? [canto] : [canto, em(-m, a), em(-m, a - RASO), em(m, a - RASO), em(m, a)];
  }).flat());
  const parte = (_, i) => (i % 6 === 2 ? M.bordo : M.obsidiana);
  const mozeta = [[1.62, 6.42], [1.72, 6.54], [1.16, 7.36]];
  const casco = prismoide([[1.6, 8.5], [1.8, 9.5], [1.36, 11], [0.2, 12.4]], M.obsidiana), menor = (e) => casco.map((f) => ({ ...f, p: f.p.map(([x, y, z]) => [x * e, 10.2 + (y - 10.2) * e, z * e]) }));
  // O corte da mitra: uma fenda de lados paralelos, com um friso embutido que acompanha o casco.
  const fenda = (inicio, meia, material) => mover(extrusao([[inicio, -meia], [4, -meia], [4, meia], [inicio, meia]], -4, 4, material), new THREE.Matrix4().makeTranslation(0.3, 10, 0).multiply(new THREE.Matrix4().makeRotationZ(0.7)));
  const friso = intersecao(menor(0.99).map((f) => ({ ...f, m: M.ouro })), fenda(-0.5, 0.25, M.ouro));
  const olho = [[0, -0.54], [0.2, -0.28], [0.28, 0], [0.2, 0.28], [0, 0.54], [-0.2, 0.28], [-0.28, 0], [-0.2, -0.28]];
  return grupo(
    corpo([[2.4, 2.25], [2.52, 2.45], [2.52, 2.72], [2.2, 2.95]], M.pedra),
    talhar(loft(aneis, parte), 0.045),
    // O símbolo do bispo: um olho em amêndoa que pende da gola, no fundo do painel.
    naFace(fundo, 0, 5.1, filete(olho, { largura: 0.08, fechado: true }), cravo(0.2, 0.36)),
    naFace(fundo, 0, 6, filete([[0, -0.32], [0, 0.4]], { largura: 0.07 })),
    naFace(fundo, 0, 3.5, cravo(0.26, 0.5)),
    corpo(mozeta, M.obsidiana),
    aro(1.75, 6.45, 0.1),
    corpo([[1.16, 7.3], [1, 7.5], [1, 7.66], [1.3, 7.84]], M.grafite),
    corpo([[1.4, 7.8], [1.5, 7.9], [1.58, 8.5]], M.bordo),
    aro(1.55, 7.8, 0.1),
    aro(1.66, 8.42, 0.12),
    solido(cavar(lapidar(casco), [fenda(-0.5, 0.25, M.obsidiana)], casco)),
    solido(cavar(friso, [fenda(-0.36, 0.14, M.ouro)], friso)),
    marcar(solido(menor(0.8).map((f) => ({ ...f, m: M.bordo }))), 'vazado'),
    solido(prismoide([[0.24, 12.3], [0.34, 12.48], [0.3, 12.62], [0.02, 13.12]], M.ouro)),
  );
}

/** Os dois peões são soldados da mesma ordem: o corpo é igual e mudam o elmo e a insígnia. */
function soldado(insignia) {
  const saia = [[2.24, 2.88], [1.42, 4.5]], peito = [[1.34, 4.4], [1.68, 5.15], [1.62, 5.5]], escudo = espelhado([[0, -0.6], [0.4, -0.2], [0.44, 0.4]]);
  return grupo(
    corpo([[2.4, 2.25], [2.5, 2.45], [2.5, 2.7], [2.2, 2.92]], M.pedra),
    corpo(saia, M.obsidiana),
    corpo([[1.42, 4.36], [1.52, 4.44], [1.46, 4.62]], M.grafite, { chanfro: 0.03 }),
    corpo(peito, M.obsidiana),
    corpo([[1.76, 5.42], [1.84, 5.54], [1.06, 6.12]], M.obsidiana),
    aro(1.87, 5.46, 0.09),
    naFace(saia, 0, 3.72, placa(escudo, 0.08, M.bordo, 0.03), por(grupo(insignia), 0, 0, 0.08)),
  );
}
const divisa = (y, l = 1) => por(placa([[-0.27, -0.12], [0, 0.08], [0.27, -0.12], [0.27, 0.02], [0, 0.22], [-0.27, 0.02]].map(([x, v]) => [x, v * l]), 0.03, M.ouro, 0.012), 0, y, 0);

/** Chapa que acompanha a frente e os lados de um corpo, entre duas alturas. */
const chapa = (perfil, y1, y2, saliencia = 0.06) => talhar(casca(loft([y1, y2].map((y) => [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((k) => polar(k * OITAVO, (larguraEm(perfil, y) + saliencia) * RAIO, y))), M.grafite, { fechado: false, dentro: [0, y1, 0] }), saliencia + 0.05), 0.03);
/** Elmo fechado: a fenda escura dá a volta na frente, entre duas chapas de metal. */
function elmo(calota, y1, y2, furos = []) {
  const casco = prismoide(calota, M.obsidiana), meia = larguraEm(calota, y1) * MEIA_FACE + 0.03;
  const fendas = [-1, 0, 1].map((k) => vao(calota, k * OITAVO, y1, espelhado([[meia, 0], [meia, y2 - y1]]), 0.3, { parede: M.vazio }));
  return grupo(
    corpo([[1.05, 5.95], [0.98, 6.1], [1.1, 6.3]], M.grafite),
    solido(cavar(lapidar(casco), [...fendas, ...furos.map(([k, x, y, l, a]) => vao(calota, k * OITAVO, y, espelhado([[l / 2, 0], [l / 2, a]]).map(([u, v]) => [u + x, v]), 0.2, { parede: M.vazio }))], casco)),
    chapa(calota, y2, y2 + 0.24),
    chapa(calota, y1 - 0.2, y1),
  );
}

function peaoBun() {
  const calota = [[1.14, 6.15], [1.36, 6.7], [1.38, 7.6], [1.1, 8.3], [0.5, 8.7]];
  return grupo(
    soldado([divisa(0.12), divisa(-0.18)]),
    elmo(calota, 7.08, 7.36),
    // O protetor de nariz desce da testa e divide a fenda em duas.
    naFace(calota, 0, 7.05, placa(espelhado([[0, -0.5], [0.13, -0.22], [0.15, 0.6], [0.3, 0.74]]), 0.17, M.grafite, 0.04)),
    contraforte([[1.5, 7.76], [1.34, 8.26], [0.74, 8.98], [-0.3, 9.16], [-1.12, 8.8], [-1.5, 8], [-1.5, 7.3], [-1.2, 7.3], [-1, 8.1], [0.9, 8.1], [1.1, 7.76]], 0.24, M.bordo, 0.05),
  );
}
function peaoPython() {
  const calota = [[1.14, 6.15], [1.4, 6.75], [1.44, 8.1], [1.2, 8.44]];
  return grupo(
    soldado([divisa(0.12), divisa(-0.02, -1)]),
    elmo(calota, 7.3, 7.54, [-0.4, -0.23, 0.23, 0.4].map((x) => [0, x, 6.82, 0.09, 0.22])),
    // O reforço da frente vai do topo ao queixo.
    naFace(calota, 0, 7.3, placa(espelhado([[0.11, -0.62], [0.11, 0.74]]), 0.17, M.grafite, 0.04)),
    corpo([[1.02, 8.42], [0.9, 8.54]], M.bordo),
  );
}

export const PECAS = {
  zig: { nome: 'Cavalo', casa: 3, montar: cavalo },
  rust: { nome: 'Rainha', casa: 2, montar: rainha },
  go: { nome: 'Rei', casa: 1, montar: rei },
  java: { nome: 'Torre', casa: 4, montar: torre },
  node: { nome: 'Bispo', casa: 5, montar: bispo },
  bun: { nome: 'Peão', casa: 6, montar: peaoBun },
  python: { nome: 'Peão', casa: 7, montar: peaoPython },
};
export const montar = (stack) => grupo(pedestal(PECAS[stack].casa), PECAS[stack].montar());
