// A cabeça do cavalo: uma malha só, desenhada ponto a ponto. Cada plano segue um volume do
// cavalo de verdade, do osso nasal ao músculo da mandíbula. Aqui está a metade de z > 0, e a
// outra é o espelho dela.
import { M, apoiar, apoio, filete, grupo, lapidar, marcar } from './componentes.mjs';
import { espelhar, loft, solido } from './solidos.mjs';

// Quem termina em 0 está no plano do meio. Os números de 1 em diante seguem uma linha.
const P = {
  // Perfil, da nuca à ponta do focinho.
  nuca: [-0.3, 8.82, 0.46], fronte: [-1.3, 8.86, 0.58], supercilio: [-2.28, 8.06, 0.7], osso: [-2.98, 6.96, 0.64], cana: [-3.7, 5.86, 0.55], sulco: [-4.09, 5.28, 0.5], ponta: [-4.41, 4.95, 0.47],
  nuca0: [-0.3, 8.94, 0], fronte0: [-1.36, 9, 0], supercilio0: [-2.42, 8.16, 0], osso0: [-3.12, 7.06, 0], cana0: [-3.82, 5.95, 0], ponta0: [-4.59, 4.86, 0],
  // Lado do focinho: a quina que desce da maçã do rosto até a asa da narina.
  maca: [-2.35, 6.78, 1.17], crista: [-3.08, 5.95, 0.9], asa: [-3.63, 5.33, 0.77], atras: [-3.74, 4.81, 0.78],
  // Frente do focinho, até o lábio de cima, e o canto da boca.
  ponta2: [-4.42, 4.87, 0.47], nariz: [-4.44, 4.63, 0.34], filtro: [-4.33, 4.36, 0.39], bigode1: [-4.24, 4.22, 0.49], bigode2: [-3.99, 4.45, 0.7], labio: [-4.23, 4.09, 0.52],
  nariz0: [-4.52, 4.6, 0], filtro0: [-4.37, 4.32, 0], labio0: [-4.31, 4.04, 0],
  beico1: [-3.95, 4.19, 0.79], beico2: [-3.63, 4.36, 0.8], covinha: [-3.31, 4.8, 0.79], comissura: [-3.23, 4.58, 0.82], comissura0: [-3.1, 4.55, 0],
  // Narina: v é a borda, n o fim da parede e d o fundo.
  v1: [-4.34, 4.93, 0.5], v2: [-4.05, 5.09, 0.63], v3: [-3.97, 5.1, 0.84], v4: [-3.96, 4.8, 0.84], v5: [-4.13, 4.59, 0.75], v6: [-4.29, 4.5, 0.62], v7: [-4.35, 4.56, 0.53],
  n1: [-4.25, 4.73, 0.44], n2: [-4.12, 4.93, 0.51], n3: [-4.01, 4.99, 0.7], n4: [-3.97, 4.82, 0.73], n5: [-4.09, 4.68, 0.6], n6: [-4.2, 4.58, 0.48],
  d1: [-4.03, 4.79, 0.29], d2: [-3.95, 4.9, 0.33], d3: [-3.89, 4.94, 0.45], d4: [-3.87, 4.84, 0.47], d5: [-3.94, 4.75, 0.39], d6: [-4, 4.69, 0.32],
  // Mandíbula: o lábio de baixo, a dobra que a separa do rosto e o contorno por baixo.
  inferior1: [-4.13, 3.94, 0.53], inferior2: [-3.84, 4.09, 0.79], inferior3: [-3.48, 4.29, 0.81], dobra: [-2.89, 4.88, 0.86], vinco: [-2.87, 4.8, 0.77], prega: [-2.89, 4.72, 0.86],
  queixo: [-3.68, 3.61, 0.42], mento: [-3.27, 3.73, 0.49], barbela: [-2.86, 4.11, 0.55], ramo: [-2.06, 4.36, 0.8], angulo: [-1.66, 4.46, 0.95], garganta: [-1.14, 4.6, 0.98], fim: [-0.42, 4.86, 1.07],
  inferior0: [-4.2, 3.91, 0], queixo0: [-3.95, 3.64, 0], mento0: [-3.25, 3.84, 0], barbela0: [-2.8, 4.22, 0], ramo0: [-2.04, 4.5, 0], angulo0: [-1.64, 4.6, 0], garganta0: [-1.12, 4.72, 0], fim0: [-0.4, 4.95, 0],
  // Bochecha: b1 a b6 dão a volta no músculo da mandíbula, e b7 é o ponto mais alto dele.
  quixada: [-2.54, 5.07, 0.98], masseter: [-2.15, 5.58, 1.13], b1: [-1.96, 5.57, 1.25], b2: [-1.44, 6.32, 1.27], b3: [-0.65, 6.5, 1.25], b4: [-0.17, 5.91, 1.32], b5: [-0.38, 5.13, 1.21], b6: [-1.25, 4.87, 1.21], b7: [-1.7, 5.39, 1.36],
  // Olho: u e i são o canto da frente, a o arco de cima, l a pálpebra de baixo, c a borda da
  // órbita e e o fundo dela. O zigoma é o osso que passa por baixo.
  u0: [-2.23, 7.65, 0.9], u1: [-1.5, 8.24, 0.86], i0: [-2.31, 7.15, 1.16], a1: [-2.09, 7.54, 1.18], a2: [-1.57, 7.98, 1.14], a3: [-1.09, 8.06, 1.02], l1: [-2.18, 7.05, 1.13], l2: [-1.59, 7.29, 1.21], l3: [-1.21, 7.8, 1.14],
  c1: [-2.14, 7.17, 1.13], c2: [-1.62, 7.4, 1.17], c3: [-1.3, 7.87, 1.06], c4: [-1.54, 7.7, 1.09], c5: [-1.93, 7.42, 1.13], e1: [-2.03, 7.07, 0.83], e2: [-1.54, 7.29, 0.87], e3: [-1.25, 7.72, 0.77], e4: [-1.65, 7.7, 0.67], e5: [-1.99, 7.44, 0.69],
  zigoma: [-1.53, 6.48, 1.35], orbita: [-1.12, 7.5, 1.27],
  // Têmpora e a borda de trás, que o pescoço atravessa.
  tempora: [-0.05, 7.7, 1], borda1: [0.3, 6.35, 1.09], borda2: [0.26, 5.8, 1.06], borda3: [0.06, 5.3, 0.99], dentro0: [0.3, 6.3, 0],
};

// Os planos, com os pontos no sentido anti-horário de quem olha de fora.
const PLANOS = {
  obsidiana: [
    // Osso nasal, asa da narina e contorno do focinho.
    'supercilio osso crista maca', 'osso cana sulco asa crista', 'supercilio maca i0', 'supercilio i0 u0', 'sulco ponta ponta2 v1 v2', 'sulco v2 v3', 'sulco v3 asa', 'asa v3 v4 atras',
    'nariz0 nariz ponta2 ponta ponta0', 'filtro0 filtro nariz nariz0', 'labio0 labio bigode1 filtro filtro0', 'v7 v1 ponta2 nariz', 'filtro v7 nariz', 'bigode1 v6 v7 filtro', 'n6 v7 v6',
    'bigode2 v5 v6 bigode1', 'atras v4 v5 bigode2', 'labio beico1 bigode2 bigode1', 'covinha atras bigode2', 'beico1 beico2 comissura covinha bigode2',
    // Lado do rosto e músculo da mandíbula.
    'asa atras covinha comissura dobra', 'crista asa dobra quixada', 'crista quixada masseter maca', 'maca masseter b2', 'masseter quixada b1', 'masseter b1 b2',
    'b1 b7 b2', 'b7 b4 b3 b2', 'b7 b6 b5 b4', 'ramo angulo b6 b7 b1 quixada',
    // Mandíbula, queixo e a parte de baixo.
    'prega vinco comissura', 'prega quixada vinco', 'barbela prega comissura', 'ramo quixada prega', 'barbela ramo prega', 'mento barbela comissura inferior3 inferior2', 'queixo mento inferior2 inferior1',
    'inferior0 queixo0 queixo inferior1', 'queixo0 mento0 mento queixo', 'mento0 barbela0 barbela mento', 'barbela0 ramo0 ramo barbela', 'ramo0 angulo0 angulo ramo', 'angulo0 garganta0 garganta angulo', 'garganta0 fim0 fim garganta',
    // Têmpora, zigoma e pálpebra de baixo.
    'nuca fronte a3 orbita tempora', 'orbita b3 tempora', 'tempora b3 b4 borda1', 'borda2 borda1 b4', 'fim borda3 borda2 b4 b5', 'angulo garganta fim b5 b6', 'b2 zigoma maca', 'b2 b3 zigoma', 'b3 orbita zigoma',
    'l1 i0 maca', 'zigoma orbita l2 l1 maca', 'orbita l3 l2', 'orbita a3 l3', 'l1 c1 i0', 'l2 c2 c1 l1', 'l3 c3 c2 l2', 'a3 c3 l3',
    // Arco de cima do olho.
    'supercilio u0 u1 fronte', 'u0 a1 a2 u1', 'u1 a2 a3', 'fronte u1 a3',
    // Fundo da cabeça, escondido pelo pescoço.
    'nuca tempora dentro0 nuca0', 'tempora borda1 dentro0', 'borda1 borda2 dentro0', 'borda2 borda3 dentro0', 'borda3 fim dentro0', 'fim fim0 dentro0',
  ],
  // Canto do olho, parede da narina, pálpebra de cima e órbita. A pálpebra desce da sobrancelha
  // até o friso num plano só, e a parede atrás dela passa por fora da gema.
  pedra: [
    'u0 i0 a1', 'n1 n2 v2 v1', 'n2 n3 v3 v2', 'n3 n4 v4 v3', 'n4 n5 v5 v4', 'n5 n6 v6 v5', 'n6 n1 v1 v7',
    'i0 c1 c5 c4 a2 a1', 'c4 c3 a3 a2', 'c1 c2 e2 e1', 'c2 c3 e3 e2', 'c3 c4 e4', 'c3 e4 e3', 'c4 c5 e5 e4', 'c5 c1 e5', 'c1 e1 e5', 'e1 e2 e3 e4 e5',
  ],
  // Testeira.
  grafite: ['nuca0 fronte0 fronte nuca', 'fronte0 supercilio0 supercilio fronte', 'supercilio0 osso0 osso supercilio', 'osso0 cana0 cana osso', 'cana0 ponta0 ponta sulco cana'],
  // Fundo da narina e vão da boca, que continua na dobra da mandíbula.
  vazio: [
    'd1 d2 n2 n1', 'd2 d3 n3 n2', 'd3 d4 n4 n3', 'd4 d5 n5 n4', 'd5 d6 n6 n5', 'd6 d1 n1 n6', 'd6 d5 d4 d3 d2 d1',
    'labio0 comissura0 comissura beico2 beico1 labio', 'comissura0 inferior0 inferior1 inferior2 inferior3 comissura', 'vinco dobra comissura', 'vinco quixada dobra',
  ],
};

// As linhas de luz: por onde a quina é cortada, e com que largura. Nas outras dobras os planos
// se encontram direto.
const QUINAS = [
  [0.05, 'nuca0 nuca fronte supercilio osso cana sulco ponta ponta0', 'asa crista maca', 'b3 b4 b5 b6 angulo'],
  [0.035, 'u0 a1', 'labio0 labio beico1 beico2 comissura dobra quixada', 'inferior0 inferior1 inferior2 inferior3 comissura'],
  [0.018, 'a1 a2 a3'],
  [0.011, 'v7 v1 v2', 'v3 v4 v5 v6'],
];
const aresta = (a, b) => [a, b].map(([x, y, z]) => [x, y, Math.abs(z)].join()).sort().join('|');
const LARGURAS = new Map(QUINAS.flatMap(([largura, ...linhas]) => linhas.flatMap((linha) => linha.split(' ').map((n) => P[n]).flatMap((p, i, ps) => (i ? [[aresta(ps[i - 1], p), largura]] : [])))));

export function cranio() {
  const metade = Object.entries(PLANOS).flatMap(([m, planos]) => planos.map((n) => ({ p: n.split(' ').map((k) => P[k]), m: M[m] })));
  const pele = solido(lapidar([...metade, ...espelhar(metade)], (a, b) => LARGURAS.get(aresta(a, b)) || 0));
  // A gema fica no fundo da órbita, e o friso de ouro acompanha a pálpebra de baixo.
  const olho = [[-0.55, -0.14], [0.02, -0.2], [0.52, 0.08], [0.1, 0.17], [-0.3, 0.1]], anel = (e, z) => olho.map(([x, y]) => [x * e, y * e, z]), fora = [-0.242, 0.375, 0.895];
  const olhar = () => grupo(
    apoiar(apoio([-1.72, 7.55, 1.08], fora, [1.2, 0.7, 0.08]), marcar(solido(loft([anel(0.86, -0.34), anel(0.86, -0.22), anel(0.4, -0.08)], M.gema)), 'vazado', 'olho')),
    filete([P.c1, P.c2, P.c3], { largura: 0.055, altura: 0.025, acima: fora }),
  );
  const outro = olhar();
  outro.scale.z = -1;
  return grupo(pele, olhar(), outro);
}
