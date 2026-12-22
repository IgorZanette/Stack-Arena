// A assinatura dos criadores: a placa gravada embaixo da base do cavalo e o movimento que a
// mostra. Só a sequência da abertura usa este arquivo; a peça das fotos não muda.
import * as THREE from 'three';
import { BASE, M, afastar, apoiar, emblema, filete, gema, grupo, lapidar, parada, placa, por, prismoide } from './componentes.mjs';
import { contornos } from './icones.mjs';
import { montar } from './pecas.mjs';
import { cavar, solido } from './solidos.mjs';

/** Texto, corpo da letra, altura na placa e espaço entre as letras. */
const LINHAS = [
  ['FORGED BY', 0.25, 1.02, 0.07],
  ['IGOR ZANETTE', 0.31, 0.29, 0.015],
  ['MARCO ANTÔNIO SANTOLIN', 0.31, -0.25, 0.006],
  ['STACK ARENA', 0.25, -1.02, 0.07],
];

/** Contornos de uma linha de texto, tirados da Cinzel que o navegador desenha. */
function letras([texto, corpo, y, espaco]) {
  const alto = 400, pontos = alto / corpo, tela = new OffscreenCanvas(1, 1), c = tela.getContext('2d', { willReadFrequently: true });
  const preparar = () => { c.font = `800 ${alto}px Cinzel`; c.letterSpacing = `${espaco * pontos}px`; };
  preparar();
  const w = Math.ceil(c.measureText(texto).width) + 40, h = alto * 1.5, base = alto * 0.35;
  Object.assign(tela, { width: w, height: h });
  preparar();
  c.fillText(texto, 20, h - base);
  const pixels = c.getImageData(0, 0, w, h).data, em = (i, j) => (i < 0 || j < 0 || i >= w || j >= h ? 0 : pixels[((h - 1 - j) * w + i) * 4 + 3]);
  // O espaço depois da última letra não conta para centralizar; 0,35 é meia altura da maiúscula.
  const meio = (w / pontos - espaco) / 2;
  return contornos({ w, h, pontos, em }, (v) => v > 127, 0.0002, 1.1).map((l) => l.map(([a, b]) => [a - meio, b - base / pontos + y - corpo * 0.35]));
}

/** Chapa fina com furos, que o `solido` não faz. */
function chapa(contorno, furos, z0, z1, material) {
  const em = (l) => l.map((p) => new THREE.Vector2(...p)), forma = new THREE.Shape(em(contorno));
  forma.holes = furos.map((f) => new THREE.Path(em(f)));
  return por(new THREE.Mesh(new THREE.ExtrudeGeometry(forma, { depth: z1 - z0, bevelEnabled: false }), material), 0, 0, z0);
}

/** Uma chapa escura sobre outra de ouro: a letra é o vão por onde o ouro aparece. */
function placaGravada() {
  const [w, h, c] = [2.74, 1.48, 0.42], contorno = [[w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c], [-w + c, -h], [w - c, -h]], z = 0.13, corte = z - 0.022;
  const linhas = LINHAS.flatMap(letras), area = (l) => THREE.ShapeUtils.area(l.map(([x, y]) => ({ x, y })));
  const rubi = gema(0.44, 0.52);
  rubi.rotation.z = Math.PI / 2;
  return grupo(
    placa(afastar(contorno, 0.07), z - 0.018, M.ouro, 0.03),
    chapa(contorno, linhas.filter((l) => area(l) > 0), corte, z, M.obsidiana),
    // O miolo de letras como O e A.
    linhas.filter((l) => area(l) < 0).map((l) => chapa([...l].reverse(), [], corte, z, M.obsidiana)),
    filete(afastar(contorno, -0.13).map(([x, y]) => [x, y, z]), { largura: 0.035, altura: 0.012, fechado: true }),
    [0.66, -0.66].map((y) => [
      [-1, 1].map((l) => filete([[l * 0.3, y, z], [l * 1.5, y, z]], { largura: 0.025, altura: 0.01 })),
      por(placa([[0.13, 0], [0, 0.09], [-0.13, 0], [0, -0.09]], 0.03, M.bordo, 0.01), 0, y, z),
    ]),
    por(emblema(0.62), 0, 2.08, 0),
    por(rubi, 0, -2.24, 0),
  );
}

/** O cavalo das fotos, com um nicho aberto embaixo da base e a placa no fundo dele. */
export async function cavaloAssinado() {
  document.fonts.add(await new FontFace('Cinzel', 'url(/fontes/cinzel.woff2)', { weight: '400 900' }).load());
  const peca = montar('zig'), pedestal = peca.children[0], fundo = 0.2;
  const nicho = prismoide([[3.04, -0.5], [3.04, fundo]], M.pedra).map((f) => (f.p.every((q) => q[1] === fundo) ? { ...f, m: M.bordo } : f));
  const embaixo = prismoide(BASE, M.pedra).filter((f) => f.p.every((q) => q[1] === 0));
  pedestal.remove(pedestal.children[0]);
  pedestal.add(solido(cavar(lapidar(prismoide(BASE, M.pedra)), [nicho], embaixo)), apoiar(new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, fundo, 0), placaGravada()));
  peca.matrixAutoUpdate = false;
  return peca;
}

// O movimento, em quadros. Ele acelera, dá uma volta em velocidade cheia, que a página repete,
// e perde velocidade enquanto tomba. A volta inteira cabe num número exato de quadros.
export const RITMO = { porSegundo: 60, acelera: 36, volta: 18, para: 120, tomba: 12 };
const { acelera, volta, para, tomba } = RITMO;
export const QUADROS = acelera + volta + para;
const VOLTA = Math.PI * 2, CHEIA = VOLTA / volta, GIRO = 0.5, MEIO = 6.7, DEITADO = [-75, 5].map(THREE.MathUtils.degToRad);
// Quanto falta girar para a placa parar em pé define o quanto a freada é forte.
const antes = CHEIA * (acelera / 2 + volta), falta = VOLTA * Math.ceil((GIRO + antes + (CHEIA * para) / 2.7) / VOLTA) - GIRO - antes, freada = (CHEIA * para) / falta;
function giroEm(q) {
  if (q < acelera) return (CHEIA * (q - (acelera / Math.PI) * Math.sin((Math.PI * q) / acelera))) / 2;
  if (q < acelera + volta) return CHEIA * (q - acelera / 2);
  return antes + falta * (1 - (1 - (q - acelera - volta) / para) ** freada);
}
const suave = (t) => t ** 3 * (t * (t * 6 - 15) + 10);

/** Põe a peça no lugar dela num quadro, que pode ser fracionado; as manchas do material vão junto. */
export function posar(peca, quadro) {
  const q = Math.min(QUADROS, Math.max(0, quadro)), inicio = acelera + volta + tomba, cai = suave(Math.max(0, (q - inicio) / (QUADROS - inicio)));
  const girar = (eixo, a) => new THREE.Matrix4()[`makeRotation${eixo}`](a), subir = (y) => new THREE.Matrix4().makeTranslation(0, y, 0);
  peca.matrix.copy(subir(MEIO)).multiply(girar('Y', DEITADO[1] * cai)).multiply(girar('X', DEITADO[0] * cai)).multiply(girar('Y', GIRO + giroEm(q))).multiply(subir(-MEIO));
  peca.matrixWorldNeedsUpdate = true;
  parada.value.copy(girar('Y', GIRO)).multiply(peca.matrix.clone().invert());
}
