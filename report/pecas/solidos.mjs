// Sólidos feitos de faces planas, para o que as formas prontas do three.js não fazem:
// chanfrar as quinas, dar espessura a uma placa dobrada e abrir cavidades de verdade. Uma
// face é { p, m }: os pontos, no sentido anti-horário de quem olha de fora, e o material.
import * as THREE from 'three';

export const soma = (a, b, e = 1) => [a[0] + b[0] * e, a[1] + b[1] * e, a[2] + b[2] * e];
export const dif = (a, b) => soma(a, b, -1);
const vezes = (a, e) => [a[0] * e, a[1] * e, a[2] * e];
export const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vetorial = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unitario = (a) => vezes(a, 1 / (Math.hypot(...a) || 1));
export const entre = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const centro = (p) => vezes(p.reduce((s, q) => soma(s, q)), 1 / p.length);
/** Normal com o tamanho do dobro da área; serve também para faces que não são bem planas. */
const area = (p) => p.reduce((s, q, i) => soma(s, vetorial(q, p[(i + 1) % p.length])), [0, 0, 0]);
export const normal = (p) => unitario(area(p));

export const grupo = (...filhos) => new THREE.Group().add(...filhos.flat(Infinity));

const chave = (p) => p.map((v) => Math.round(v * 1e4)).join();
/** Tira os pontos repetidos e as faces que sumiram com eles. */
const limpar = (faces) => faces.map((f) => ({ ...f, p: f.p.filter((q, i) => chave(q) !== chave(f.p[(i + 1) % f.p.length])) })).filter((f) => f.p.length > 2 && Math.hypot(...area(f.p)) > 1e-6);

const virar = (faces) => faces.map((f) => ({ ...f, p: [...f.p].reverse() }));
/** Deixa as faces voltadas para longe do ponto de dentro. */
const paraFora = (faces, dentro = centro(faces.map((f) => centro(f.p)))) => (faces.reduce((v, { p }) => v + escalar(area(p), dif(centro(p), dentro)), 0) < 0 ? virar(faces) : faces);
export const mover = (faces, matriz) => faces.map((f) => ({ ...f, p: f.p.map((q) => new THREE.Vector3(...q).applyMatrix4(matriz).toArray()) }));
/** A outra metade de uma peça simétrica, do lado de trás do plano z = 0. */
export const espelhar = (faces) => virar(faces.map((f) => ({ ...f, p: f.p.map(([x, y, z]) => [x, y, -z]) })));

/** Corta a face de quatro pontos pela diagonal mais saliente, para os dois lados da peça saírem iguais. */
function emQuatro([a, b, c, d], n) {
  const cortes = { ac: [[0, 1, 2], [0, 2, 3]], bd: [[0, 1, 3], [1, 2, 3]] }, lado = (p, q, r) => escalar(n, vetorial(dif(q, p), dif(r, p))) > 0;
  const pode = { ac: lado(a, b, c) && lado(a, c, d), bd: lado(a, b, d) && lado(b, c, d) };
  return cortes[pode.ac && (!pode.bd || escalar(n, soma(a, c)) >= escalar(n, soma(b, d))) ? 'ac' : 'bd'];
}

/** Transforma as faces em malhas, uma por material. Cada face é uma faceta só. */
export function solido(faces) {
  const partes = new Map();
  for (const { p, m } of limpar(faces)) {
    const n = normal(p), u = unitario(dif(p[1], p[0])), v = vetorial(n, u), parte = partes.get(m) || { posicoes: [], normais: [] };
    const cortes = p.length === 4 ? emQuatro(p, n) : THREE.ShapeUtils.triangulateShape(p.map((q) => new THREE.Vector2(escalar(q, u), escalar(q, v))), []);
    for (const t of cortes) for (const i of t) { parte.posicoes.push(...p[i]); parte.normais.push(...n); }
    partes.set(m, parte);
  }
  return grupo([...partes].map(([m, { posicoes, normais }]) => {
    const geometria = new THREE.BufferGeometry();
    geometria.setAttribute('position', new THREE.Float32BufferAttribute(posicoes, 3));
    geometria.setAttribute('normal', new THREE.Float32BufferAttribute(normais, 3));
    return new THREE.Mesh(geometria, m);
  }));
}

/**
 * Liga anéis de pontos, um depois do outro. `material` pode ser uma função (anel, lado).
 * Sem `fechado`, cada anel é uma linha aberta; `dentro` diz para que lado fica o miolo.
 */
export function loft(aneis, material, { fechado = true, tampas = fechado, dentro } = {}) {
  const de = typeof material === 'function' ? material : () => material, n = aneis[0].length, faces = [];
  for (let j = 0; j < aneis.length - 1; j++) {
    const [a, b] = [aneis[j], aneis[j + 1]];
    for (let i = 0; i < (fechado ? n : n - 1); i++) { const k = (i + 1) % n; faces.push({ p: [a[i], a[k], b[k], b[i]], m: de(j, i) }); }
  }
  if (tampas) faces.push({ p: [...aneis[0]].reverse(), m: de(0, 'tampa') }, { p: aneis.at(-1), m: de(aneis.length - 2, 'tampa') });
  return paraFora(limpar(faces), dentro);
}

/** Contorno plano com espessura, de z0 a z1. O material pode variar por 'frente', 'fundo' e 'lado'. */
export function extrusao(contorno, z0, z1, material) {
  const de = typeof material === 'function' ? material : () => material, em = (z) => contorno.map(([x, y]) => [x, y, z]);
  const [a, b] = [em(z0), em(z1)], lados = a.map((p, i) => { const k = (i + 1) % a.length; return { p: [p, a[k], b[k], b[i]], m: de('lado', i) }; });
  return paraFora([{ p: b, m: de('frente') }, { p: [...a].reverse(), m: de('fundo') }, ...lados]);
}

/** Abre um painel rebaixado na face: sobra a moldura em volta, e o fundo leva outro material. */
export function rebaixar({ p, m }, margem, fundura, fundo) {
  const n = normal(p), k = p.length;
  const dentro = p.map((v, i) => { const u = unitario(dif(v, p[(i + k - 1) % k])), w = unitario(dif(p[(i + 1) % k], v)); return soma(soma(v, w, margem / escalar(n, vetorial(u, w))), u, -margem / escalar(n, vetorial(u, w))); });
  const baixo = dentro.map((v) => soma(v, n, -fundura));
  return [...p.flatMap((v, i) => { const j = (i + 1) % k; return [{ p: [v, p[j], dentro[j], dentro[i]], m }, { p: [dentro[i], dentro[j], baixo[j], baixo[i]], m }]; }), { p: baixo, m: fundo }];
}

/**
 * Dá espessura a uma superfície aberta: o avesso acompanha cada dobra e as bordas se fecham.
 * `avesso` é o material dele, e `frente` trabalha as faces de fora, como num painel rebaixado.
 */
export function casca(faces, espessura, { avesso, frente = (f) => [f] } = {}) {
  const fs = limpar(faces).map((f) => ({ ...f, n: normal(f.p), c: f.p.map(chave) })), nos = new Map(), lados = new Set();
  fs.forEach((f) => f.c.forEach((a, i) => { nos.set(a, [...(nos.get(a) || []), f]); lados.add(`${a}|${f.c[(i + 1) % f.c.length]}`); }));
  const recuar = (p, c) => {
    const em = nos.get(c), n = unitario(em.reduce((s, f) => soma(s, f.n), [0, 0, 0])), menor = Math.min(...em.map((f) => escalar(f.n, n)));
    // Numa ponta fina o avesso recua para dentro da placa, senão ele vaza pelo outro lado.
    return menor < 0.3 ? entre(p, centro(em.map((f) => centro(f.p))), 0.3) : soma(p, n, -espessura / Math.max(0.5, menor));
  };
  return fs.flatMap(({ p, m, c }, j) => {
    const q = p.map((v, i) => recuar(v, c[i]));
    const bordas = p.flatMap((_, i) => { const k = (i + 1) % p.length; return lados.has(`${c[k]}|${c[i]}`) ? [] : [{ p: [p[k], p[i], q[i], q[k]], m }]; });
    return [...frente({ p, m }, j), { p: [...q].reverse(), m: avesso || m }, ...bordas];
  });
}

/**
 * Fecha as frestas em volta de um canto. As faces que ficam entre dois cortes param no mesmo
 * ponto. Onde um corte acaba sobra um degrau: a face que passa do canto o mantém na borda, e na
 * que não passa o ponto recuado já cai na borda, que é também da vizinha.
 */
function fechar(roda) {
  const corta = ([f, i]) => f.recuo[i] > 0, ultimo = roda.findLastIndex(corta), leques = [[]], ponto = ([f, i]) => f.q[i];
  if (ultimo < 0) return;
  for (const r of [...roda.slice(ultimo + 1), ...roda.slice(0, ultimo + 1)]) { leques.at(-1).push(r); if (corta(r)) leques.push([]); }
  leques.pop();
  if (leques.length > 1) {
    for (const leque of leques) { const meio = entre(ponto(leque[0]), ponto(leque.at(-1)), 0.5); for (const [f, i] of leque) f.q[i] = meio; }
    return;
  }
  const [primeira, segunda] = leques[0], [penultima, ultima] = leques[0].slice(-2), canto = ultima[0].p[ultima[1]], largura = ultima[0].recuo[ultima[1]];
  const antesDe = ([f, i], p) => f.borda.at(i - 1).push(p), depoisDe = ([f, i], p) => f.borda[i].unshift(p);
  // O corte é o lado que chega ao canto (0) na primeira face e o que sai dele (1) na última.
  const passa = ([f, i], corte) => {
    const lados = [dif(canto, f.p.at(i - 1)), dif(f.p[(i + 1) % f.p.length], canto)];
    if (escalar(...lados) <= 0) return false;
    f.q[i] = soma(canto, vetorial(f.n, unitario(lados[corte])), largura);
    return true;
  };
  if (passa(primeira, 0)) depoisDe(primeira, canto); else antesDe(segunda, ponto(primeira));
  if (passa(ultima, 1)) antesDe(ultima, canto); else depoisDe(penultima, ponto(ultima));
}

/**
 * Corta as quinas salientes com uma faixa estreita, que é onde a luz pega. As quinas bem
 * abertas ficam como estão, e `quina` escolhe o material da faixa. Se `largura` for uma
 * função, é ela que escolhe as arestas: recebe as duas pontas e devolve a largura do corte.
 */
export function chanfrar(faces, largura, { quina = (m) => m } = {}) {
  const fs = limpar(faces).map((f) => ({ ...f, n: normal(f.p), c: f.p.map(chave) })), lados = new Map();
  fs.forEach((f, j) => f.c.forEach((a, i) => lados.set(`${a}|${f.c[(i + 1) % f.c.length]}`, [j, i])));
  const vizinha = (f, i) => lados.get(`${f.c[(i + 1) % f.c.length]}|${f.c[i]}`);
  const escolhida = typeof largura === 'function', corte = escolhida ? largura : (a, b, angulo) => (angulo > 0.35 ? largura : 0);
  for (const f of fs) {
    const k = f.p.length;
    f.borda = f.p.map(() => []);
    f.rodas = [];
    f.recuo = f.p.map((a, i) => {
      const v = vizinha(f, i), n = v && fs[v[0]].n, b = f.p[(i + 1) % k];
      return v && escalar(vetorial(f.n, n), dif(b, a)) > 0 ? corte(a, b, Math.acos(Math.min(1, escalar(f.n, n)))) : 0;
    });
    f.q = f.p.map((p, i) => {
      const antes = dif(p, f.p[(i + k - 1) % k]), depois = dif(f.p[(i + 1) % k], p), [u, v] = [unitario(antes), unitario(depois)];
      const seno = escalar(f.n, vetorial(u, v)), [da, dd] = [f.recuo[(i + k - 1) % k], f.recuo[i]];
      if (Math.abs(seno) < 0.08) return soma(p, vetorial(f.n, v), Math.max(da, dd));
      const teto = (d, lado) => Math.sign(d) * Math.min(Math.abs(d), Math.hypot(...lado) * 0.4);
      return soma(soma(p, v, teto(da / seno, depois)), u, -teto(dd / seno, antes));
    });
  }
  const saida = [], vistos = new Set();
  const juntar = (p, m, n) => limpar([{ p, m }]).forEach((f) => saida.push(escalar(area(f.p), n) < 0 ? { ...f, p: f.p.reverse() } : f));
  fs.forEach((f, j) => f.c.forEach((c, i) => {
    if (vistos.has(c)) return;
    vistos.add(c);
    // As faces em volta do canto, na ordem. Entre uma e a seguinte está a aresta `b` da primeira.
    const roda = [];
    let [a, b] = [j, i];
    do {
      const w = vizinha(fs[a], b);
      roda.push([fs[a], b]);
      if (!w || roda.length > 40) return;
      [a, b] = [w[0], (w[1] + 1) % fs[w[0]].p.length];
    } while (a !== j || b !== i);
    f.rodas[i] = roda;
    if (escolhida) fechar(roda);
  }));
  saida.push(...fs.map(({ q, borda, m }) => ({ p: q.flatMap((v, i) => [v, ...borda[i]]), m })));
  fs.forEach((f, j) => f.p.forEach((_, i) => {
    const v = vizinha(f, i), g = v && fs[v[0]], roda = f.rodas[i];
    if (v && j < v[0] && (f.recuo[i] || !escolhida)) juntar([f.q[(i + 1) % f.p.length], f.q[i], g.q[(v[1] + 1) % g.p.length], g.q[v[1]]], quina(f.m), soma(f.n, g.n));
    if (!roda) return;
    // O canto junta os pontos recuados das faces em volta dele. Só tem o brilho da quina
    // quando todas as arestas que chegam nele foram cortadas.
    const p = roda.map(([h, k]) => h.q[k]), m = roda.every(([h, k]) => h.recuo[k] > 0) ? quina(f.m) : f.m;
    if (escolhida) saida.push(...limpar([{ p: p.reverse(), m }]));
    else juntar(p, m, roda.reduce((n, [h]) => soma(n, h.n), [0, 0, 0]));
  }));
  return saida;
}

const plano = ({ p }) => { const n = normal(p); return { n, d: escalar(n, p[0]) }; };
/** Divide um polígono por um plano: [a parte de dentro, a de fora]. */
function partir(p, { n, d }) {
  const [dentro, fora] = [[], []], s = p.map((q) => escalar(n, q) - d), E = 1e-7;
  if (s.every((v) => v <= E)) return [p, null];
  if (s.every((v) => v >= -E)) return [null, p];
  p.forEach((q, i) => {
    const k = (i + 1) % p.length;
    if (s[i] <= E) dentro.push(q);
    if (s[i] >= -E) fora.push(q);
    if ((s[i] > E && s[k] < -E) || (s[i] < -E && s[k] > E)) { const x = entre(q, p[k], s[i] / (s[i] - s[k])); dentro.push(x); fora.push(x); }
  });
  return [dentro, fora];
}
const recortar = (faces, planos) => limpar(faces.flatMap((f) => { const p = planos.reduce((r, pl) => r && partir(r, pl)[0], f.p); return p ? [{ ...f, p }] : []; }));
function retirar(faces, convexo) {
  const planos = convexo.map(plano);
  return faces.flatMap((f) => {
    if (!recortar([f], planos).length) return [f];
    const sobra = [];
    planos.reduce((r, pl) => { if (!r) return r; const [dentro, fora] = partir(r, pl); if (fora) sobra.push({ ...f, p: fora }); return dentro; }, f.p);
    return sobra;
  });
}

/** Tira do sólido uma ou mais formas convexas. `limites` são as faces planas dele em volta do corte. */
export function cavar(faces, buracos, limites = faces) {
  const planos = limites.map(plano);
  const paredes = buracos.flatMap((b, i) => virar(buracos.reduce((s, outro, j) => (j === i ? s : retirar(s, outro)), recortar(b, planos))));
  return [...buracos.reduce(retirar, faces), ...paredes];
}
/** O que dois sólidos convexos têm em comum. */
export const intersecao = (a, b) => [...recortar(a, b.map(plano)), ...recortar(b, a.map(plano))];
