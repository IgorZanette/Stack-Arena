// Materiais e componentes de que as sete peças são feitas. Medidas em unidades da cena: a
// base tem 3,4 de raio, y é a altura e z aponta para a câmera.
import * as THREE from 'three';
import { chanfrar, dif, escalar, extrusao, grupo, loft, solido, soma, unitario, vetorial } from './solidos.mjs';

export { grupo };

/** Traz um ponto da peça em movimento de volta para onde ele fica com ela parada. */
export const parada = { value: new THREE.Matrix4() };

const RUIDO = `
varying vec3 lugar;
float acaso(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ruido(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3. - 2. * f);
  return mix(mix(mix(acaso(i), acaso(i + vec3(1, 0, 0)), f.x), mix(acaso(i + vec3(0, 1, 0)), acaso(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(acaso(i + vec3(0, 0, 1)), acaso(i + vec3(1, 0, 1)), f.x), mix(acaso(i + vec3(0, 1, 1)), acaso(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float manchas(vec3 p) { return smoothstep(.15, .85, ruido(p * 2.1) * .35 + ruido(p * 8.3) * .3 + ruido(p * 27.) * .35); }`;

/**
 * Material com manchas no lugar da peça, porque cor e brilho chapados parecem plástico.
 * `cor`, `aspereza` e `relevo` dão a força da variação; `patina` é a cor do envelhecimento.
 */
function materia({ cor = 0.22, aspereza = 0.14, relevo = 0.012, patina, ...opcoes }) {
  const m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, ...opcoes }), velho = patina && new THREE.Color(patina);
  m.customProgramCacheKey = () => [cor, aspereza, relevo, patina].join();
  m.onBeforeCompile = (s) => {
    s.uniforms.parada = parada;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 lugar; uniform mat4 parada;').replace('#include <begin_vertex>', '#include <begin_vertex>\nlugar = (parada * modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>${RUIDO}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float mancha = manchas(lugar) * 2. - 1.;
diffuseColor.rgb *= 1. + ${cor.toFixed(3)} * mancha;
${velho ? `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${velho.toArray().map((v) => v.toFixed(4)).join()}), .5 * smoothstep(-.4, 1.2, mancha));` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + ${aspereza.toFixed(3)} * mancha, .05, 1.);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = normalize(normal + ${relevo.toFixed(3)} * (vec3(manchas(lugar * 1.7 + 9.), manchas(lugar * 1.7 + 31.), manchas(lugar * 1.7 + 57.)) * 2. - 1.));`);
  };
  return m;
}

export const M = {
  obsidiana: materia({ color: 0x222327, roughness: 0.52, specularIntensity: 0.26, clearcoat: 0.1, clearcoatRoughness: 0.26, envMapIntensity: 0.3, cor: 0.12, aspereza: 0.05, relevo: 0.008 }),
  /** A quina polida da obsidiana: é ela que desenha a peça no escuro. */
  quina: materia({ color: 0x303136, roughness: 0.38, metalness: 0.6, envMapIntensity: 0.5, cor: 0.15, aspereza: 0.06 }),
  pedra: materia({ color: 0x1b1c1f, roughness: 0.66, specularIntensity: 0.5, envMapIntensity: 0.3, cor: 0.2, aspereza: 0.08, relevo: 0.02 }),
  bordo: materia({ color: 0x4a1020, roughness: 0.48, metalness: 0.15, specularIntensity: 0.2, envMapIntensity: 0.5, cor: 0.16, aspereza: 0.08 }),
  ouro: materia({ color: 0xb28a43, roughness: 0.4, metalness: 1, patina: 0x4a3115, envMapIntensity: 0.7, aspereza: 0.16, relevo: 0.03 }),
  grafite: materia({ color: 0x43464b, roughness: 0.46, metalness: 0.85, envMapIntensity: 0.5, cor: 0.06, aspereza: 0.03, relevo: 0.006 }),
  gema: new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, color: 0x7a1424, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, emissive: 0x330610, envMapIntensity: 0.8 }),
  vazio: new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, color: 0x030304, roughness: 1, specularIntensity: 0, envMapIntensity: 0 }),
};
const quina = (m) => (m === M.obsidiana || m === M.pedra ? M.quina : m);
/** Corta as quinas, polidas onde o material é a obsidiana; `talhar` já monta as malhas. */
export const lapidar = (faces, chanfro = 0.06) => (chanfro ? chanfrar(faces, chanfro, { quina }) : faces);
export const talhar = (faces, chanfro) => solido(lapidar(faces, chanfro));

export function por(objeto, x = 0, y = 0, z = 0) {
  objeto.position.set(x, y, z);
  return objeto;
}
/** Marcas para os desenhos planos: `vazado` vira buraco na silhueta e `olho` vem para a frente. */
export function marcar(objeto, ...marcas) {
  for (const m of marcas) objeto.userData[m] = true;
  return objeto;
}
/** Vira os filhos para um ângulo em volta do eixo da peça; 0 é a frente. */
function girar(angulo, ...filhos) {
  const g = grupo(...filhos);
  g.rotation.y = angulo;
  return g;
}
export const emVolta = (n, f, inicio = 0) => Array.from({ length: n }, (_, i) => { const a = inicio + (i / n) * Math.PI * 2; return girar(a, f(i, a)); });
export const OITAVO = Math.PI / 4;
/** Ponto a certa distância do eixo; o ângulo 0 é a frente. */
export const polar = (angulo, raio, y) => [Math.sin(angulo) * raio, y, Math.cos(angulo) * raio];
/** Da distância da face ao eixo para a distância da quina ao eixo, num corpo de oito lados. */
export const RAIO = 1 / Math.cos(OITAVO / 2);

/** Corpo de faces planas a partir de um perfil vertical, em [distância da face ao eixo, altura]. */
export const prismoide = (perfil, material, { lados = 8, giro = 0 } = {}) => loft(perfil.map(([a, y]) => Array.from({ length: lados }, (_, i) => polar(((i - 0.5) / lados) * Math.PI * 2 + giro, a / Math.cos(Math.PI / lados), y))), material);
export const corpo = (perfil, material, { chanfro, ...forma } = {}) => talhar(prismoide(perfil, material, forma), chanfro);
/** Aro fino em volta do corpo, com as bordas quebradas. */
export const aro = (a, y, altura, material = M.ouro, forma) => corpo([[a - 0.3, y], [a, y + altura * 0.2], [a, y + altura * 0.8], [a - 0.3, y + altura]], material, { chanfro: 0, ...forma });

const trecho = (perfil, y) => { const i = Math.min(perfil.length - 1, Math.max(1, perfil.findIndex(([, h]) => h >= y))); return [perfil[i - 1], perfil[i]]; };
/** Distância da face ao eixo numa altura do perfil. */
export const larguraEm = (perfil, y) => { const [[a1, y1], [a2, y2]] = trecho(perfil, y); return a1 + ((a2 - a1) * (y - y1)) / (y2 - y1); };
/** Lugar de uma face do corpo: x corre na face, y sobe por ela e z sai dela. */
export function sobreFace(perfil, angulo, y) {
  const [[a1, y1], [a2, y2]] = trecho(perfil, y), giro = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.atan2(a2 - a1, y2 - y1), angulo, 0, 'YXZ'));
  return new THREE.Matrix4().compose(new THREE.Vector3(...polar(angulo, larguraEm(perfil, y), y)), giro, new THREE.Vector3(1, 1, 1));
}
/** Ponto de uma face do corpo: x corre na face e `folga` é o quanto ele sai dela. */
export const pontoNaFace = (perfil, angulo, x, y, folga = 0) => new THREE.Vector3(x, 0, folga).applyMatrix4(sobreFace(perfil, angulo, y)).toArray();
export function naFace(perfil, angulo, y, ...filhos) {
  const g = grupo(...filhos);
  g.applyMatrix4(sobreFace(perfil, angulo, y));
  return g;
}

/** Lugar num ponto qualquer: z sai na direção da normal e x fica o mais perto possível do pedido. */
export function apoio(ponto, normal, x = [1, 0, 0]) {
  const z = unitario(normal), y = unitario(vetorial(z, x));
  return new THREE.Matrix4().makeBasis(...[vetorial(y, z), y, z].map((v) => new THREE.Vector3(...v))).setPosition(...ponto);
}
export function apoiar(lugar, ...filhos) {
  const g = grupo(...filhos);
  g.applyMatrix4(lugar);
  return g;
}

/** Placa de um contorno plano, com bisel. */
export const placa = (contorno, espessura, material, bisel = 0.05) => talhar(extrusao(contorno, 0, espessura, material), bisel);
/** Placa em pé num plano que passa pelo eixo, em [distância do eixo, altura]. */
export function contraforte(contorno, espessura, material, bisel) {
  const g = grupo(por(placa(contorno, espessura, material, bisel), 0, 0, -espessura / 2));
  g.rotation.y = -Math.PI / 2;
  return g;
}
/** Barra que acompanha o corpo num plano que passa pelo eixo, em [distância, altura, largura, espessura]. */
export function nervura(caminho, material, chanfro = 0.04) {
  return talhar(loft(caminho.map(([d, y, l, e], i) => {
    const [a, b] = [caminho[Math.max(0, i - 1)], caminho[Math.min(caminho.length - 1, i + 1)]], n = unitario([0, a[0] - b[0], b[1] - a[1]]);
    return [[-l / 2, y, d], [l / 2, y, d]].flatMap((p, k) => (k ? [soma(p, n, -e / 2), soma(p, n, e / 2)] : [soma(p, n, e / 2), soma(p, n, -e / 2)]));
  }), material), chanfro);
}

/** Aumenta um contorno plano, com a mesma distância em todos os lados. */
export const afastar = (contorno, d) => contorno.map((p, i) => {
  const lado = (a, b) => { const c = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / c, (a[0] - b[0]) / c]; };
  const u = lado(contorno.at(i - 1), p), v = lado(p, contorno[(i + 1) % contorno.length]), e = d / (1 + u[0] * v[0] + u[1] * v[1]);
  return [p[0] + (u[0] + v[0]) * e, p[1] + (u[1] + v[1]) * e];
});
export const espelhado = (metade) => [...metade, ...metade.filter(([x]) => x).map(([x, y]) => [-x, y]).reverse()];
/** Arco ogival em pé, com a base na altura `y`. */
export function ogiva(largura, altura, y = 0) {
  const w = largura / 2, ombro = altura - largura * 1.05, meio = ombro + (altura - ombro) * 0.55;
  return [[-w, 0], [w, 0], [w, ombro], [w * 0.68, meio], [0, altura], [-w * 0.68, meio], [-w, ombro]].map(([x, v]) => [x, v + y]);
}

/**
 * Filete de metal sobre uma linha, com as juntas em esquadria. `acima` é para onde ele sobe:
 * uma direção só, ou uma por ponto.
 */
export function filete(pontos, { largura = 0.08, altura = 0.04, material = M.ouro, acima = [0, 0, 1], fechado = false } = {}) {
  const ps = pontos.map(([x, y, z = 0]) => [x, y, z]), k = ps.length;
  const aneis = ps.map((p, i) => {
    const n = unitario(Array.isArray(acima[0]) ? acima[i] : acima);
    const antes = (fechado || i > 0) && unitario(dif(p, ps[(i + k - 1) % k])), depois = (fechado || i < k - 1) && unitario(dif(ps[(i + 1) % k], p));
    const l = unitario(vetorial(n, soma(antes || depois, depois || antes))), w = largura / 2 / Math.max(0.4, escalar(l, unitario(vetorial(n, depois || antes))));
    const [pe, topo] = [soma(p, n, -0.02), soma(p, n, altura)];
    return [soma(pe, l, -w), soma(topo, l, -w * 0.5), soma(topo, l, w * 0.5), soma(pe, l, w)];
  });
  return solido(loft(fechado ? [...aneis, aneis[0]] : aneis, material, { tampas: !fechado }));
}

/** Losango lapidado, deitado numa face. */
export function cravo(largura, altura, material = M.ouro, saliencia = 0.1) {
  const [w, h] = [largura / 2, altura / 2], borda = [[w, 0, 0], [0, h, 0], [-w, 0, 0], [0, -h, 0]];
  return solido(borda.map((p, i) => ({ p: [p, borda[(i + 1) % 4], [0, 0, saliencia]], m: material })));
}
/** Cabeça de rebite. */
export const rebite = (raio = 0.09, material = M.ouro) => solido(loft([[1, 0], [0.9, 0.35], [0.45, 0.6]].map(([e, z]) => Array.from({ length: 8 }, (_, i) => [Math.cos(i * OITAVO) * raio * e, Math.sin(i * OITAVO) * raio * e, z * raio * 1.4 - 0.01])), material));
/** Gema lapidada com mesa, deitada numa face e presa num engaste fino. */
export function gema(largura, altura, engaste = M.ouro) {
  const [w, h] = [largura / 2, altura / 2], contorno = [[0, -h], [w, -h * 0.34], [w, h * 0.34], [0, h], [-w, h * 0.34], [-w, -h * 0.34]];
  const anel = (e, z) => contorno.map(([x, y]) => [x * e, y * e, z]);
  return grupo(solido(loft([anel(1, -0.05), anel(1, 0.05), anel(0.55, 0.05 + largura * 0.24)], M.gema)), engaste && filete(afastar(contorno, 0.03), { largura: 0.1, altura: 0.09, material: engaste, fechado: true }));
}

/** O emblema do Stack Arena: três camadas empilhadas. Está na base de todas as peças. */
export function emblema(tamanho, material = M.ouro) {
  const w = tamanho / 2, h = tamanho * 0.24, e = tamanho * 0.13;
  const camada = (y) => [[-w, y], [-w, y - e], [0, y - h - e], [w, y - e], [w, y], [0, y - h]];
  return grupo([[[-w, h * 0.9], [0, -h * 0.1], [w, h * 0.9], [0, h * 1.9]], camada(h * 0.45), camada(-h * 0.5)].map((c) => placa(c, 0.05, material, 0.015)));
}

/** Perfil do degrau de baixo do pedestal. */
export const BASE = [[3.3, 0], [3.42, 0.12], [3.42, 0.5], [3.12, 0.76]];
/**
 * Pedestal comum às sete. A gravação ao lado do emblema conta a casa da peça na arena:
 * um traço para a coluna a, sete para a g.
 */
export function pedestal(casa) {
  const faixa = [[3, 0.82], [3, 1.54]], traco = (i) => (i - (casa - 1) / 2) * 0.2;
  const tracos = () => Array.from({ length: casa }, (_, i) => filete([[traco(i), -0.18], [traco(i), 0.18]], { largura: 0.09, altura: 0.04 }));
  return grupo(
    corpo(BASE, M.pedra),
    corpo([[3.1, 0.72], [3.1, 0.84]], M.grafite, { chanfro: 0.03 }),
    corpo(faixa, M.bordo),
    emVolta(8, () => por(placa(espelhado([[0.19, -0.36], [0.19, 0.36]]), 0.3, M.pedra), 0, 1.18, 3.02), OITAVO / 2),
    naFace(faixa, 0, 1.18, por(emblema(0.62), 0, -0.02, 0.01)),
    [-1, 1].map((l) => naFace(faixa, l * OITAVO, 1.18, tracos())),
    corpo([[3, 1.5], [3.14, 1.58], [3.14, 1.76], [2.52, 2.22]], M.pedra),
    aro(2.57, 2.17, 0.1),
  );
}
