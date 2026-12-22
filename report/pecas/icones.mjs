// A silhueta em SVG de cada peça, para os ícones, tirada da própria peça em 3D. Cada região é
// pintada com um número e o contorno dela vira um path.
import * as THREE from 'three';
import { M } from './componentes.mjs';

/** Se a malha, ou um grupo em que ela está, tem a marca. */
const marcado = (m, marca) => { for (let o = m; o; o = o.parent) if (o.userData[marca]) return true; return false; };

/**
 * Pinta a cena de frente, com o número que `regiao(malha)` der a cada uma. O quadro
 * vem em unidades da cena, e `pontos` é quantos pixels cabem em cada uma.
 */
function pintar(renderer, peca, regiao, { x, y, largura, altura, pontos }) {
  const cena = new THREE.Scene().add(peca), [w, h] = [largura, altura].map((v) => Math.round(v * pontos));
  cena.updateMatrixWorld(true);
  const plana = new THREE.Scene(), p = [0, 1, 2].map(() => new THREE.Vector3());
  peca.traverse((m) => {
    if (!m.isMesh) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, v = g.attributes.position, pos = [], cor = [];
    for (let i = 0; i < v.count; i += 3) {
      p.forEach((q, k) => q.fromBufferAttribute(v, i + k).applyMatrix4(m.matrixWorld));
      p.forEach((q) => { pos.push(...q); cor.push(regiao(m) / 255, 0, 0); });
    }
    const nova = new THREE.BufferGeometry();
    nova.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    nova.setAttribute('color', new THREE.Float32BufferAttribute(cor, 3));
    // O olho fica no fundo da órbita; no desenho plano ele vem para a frente.
    const acima = marcado(m, 'olho'), malha = new THREE.Mesh(nova, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false, depthTest: !acima }));
    malha.renderOrder = +acima;
    plana.add(malha);
  });
  const camera = new THREE.OrthographicCamera(x, x + largura, y + altura, y, 0, 100), alvo = new THREE.WebGLRenderTarget(w, h), pixels = new Uint8Array(w * h * 4);
  camera.position.z = 50;
  renderer.setClearColor(0, 1);
  renderer.setRenderTarget(alvo);
  renderer.render(plana, camera);
  renderer.readRenderTargetPixels(alvo, 0, 0, w, h, pixels);
  renderer.setRenderTarget(null);
  return { w, h, pontos, em: (i, j) => (i < 0 || j < 0 || i >= w || j >= h ? 0 : pixels[(j * w + i) * 4]) };
}

/** Tira os pontos que se afastam da reta menos do que a folga (Douglas-Peucker). */
function simplificar(linha, folga) {
  const [a, b] = [linha[0], linha.at(-1)], c = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let pior = 0, onde = 0;
  linha.forEach((p, i) => {
    const d = c ? Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / c : Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (d > pior) [pior, onde] = [d, i];
  });
  return pior <= folga ? [a, b] : [...simplificar(linha.slice(0, onde + 1), folga).slice(0, -1), ...simplificar(linha.slice(onde), folga)];
}

/**
 * Contornos da região, andando pelas bordas dos pixels com o cheio sempre à esquerda. Os que
 * têm área menor que `minimo`, em unidades da cena, ficam de fora.
 */
export function contornos({ w, h, pontos, em }, dentro, minimo, folga = pontos / 16) {
  const saidas = new Map(), cheio = (i, j) => dentro(em(i, j)), ligar = (a, b) => saidas.set(`${a}`, [...(saidas.get(`${a}`) || []), b]);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!cheio(i, j)) continue;
    if (!cheio(i, j - 1)) ligar([i, j], [i + 1, j]);
    if (!cheio(i + 1, j)) ligar([i + 1, j], [i + 1, j + 1]);
    if (!cheio(i, j + 1)) ligar([i + 1, j + 1], [i, j + 1]);
    if (!cheio(i - 1, j)) ligar([i, j + 1], [i, j]);
  }
  const achados = [];
  for (const [inicio, destinos] of saidas) while (destinos.length) {
    const volta = [inicio.split(',').map(Number)];
    for (let q = destinos.pop(); ; q = saidas.get(`${q}`).pop()) { volta.push(q); if (`${q}` === inicio) break; }
    const area = Math.abs(volta.slice(1).reduce((s, [x, y], i) => s + volta[i][0] * y - x * volta[i][1], 0)) / 2;
    if (area >= minimo * pontos ** 2) achados.push(simplificar(volta, folga).slice(0, -1).map((p) => p.map((v) => v / pontos)));
  }
  return achados;
}
/** Os mesmos contornos como um path de SVG. */
const contornar = (foto, dentro, ponto, minimo = 0.12) => contornos(foto, dentro, minimo).map((c) => `M${c.map((p) => ponto(p).map((v) => +v.toFixed(1)).join(' ')).join('L')}Z`).join('');

/** Silhueta com a base em y = 100 e o eixo em x = 50; o que é vazado vira buraco. */
export function silhueta(renderer, peca) {
  const quadro = { x: -5.5, y: -0.2, largura: 11, altura: 15.6, pontos: 24 };
  const foto = pintar(renderer, peca, (m) => (marcado(m, 'vazado') || m.material === M.vazio ? 100 : 200), quadro);
  return contornar(foto, (r) => r > 150, ([x, y]) => [50 + (x + quadro.x) * 6.5, 100 - (y + quadro.y) * 6.5]);
}
