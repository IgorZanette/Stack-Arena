// Explorar: as sete stacks em qualquer cenário e medida. Divide o cenário com o confronto.
let medidaEscolhida = null, medidaNaTela;

/** Além das medidas do confronto, as que só interessam com todas lado a lado. */
function medidasDe(c) {
  const lista = [...MEDIDAS[c].lista], p99 = lista.findIndex((m) => m.titulo.endsWith('p99'));
  if (DADOS.taxa_comum[c]) lista.splice(p99 < 0 ? lista.length : p99 + 1, 0, naTaxaComum(c, 'p999_ms', 'Latência p99,9', ms));
  return lista;
}

function montarExplorar() {
  $('.filtro-cenarios').replaceChildren(...CENARIOS.map((c) => el('button', { type: 'button', 'data-cenario': c, onclick: () => mudar({ cenario: c }) }, el('b', {}, c), ` ${DADOS.cenarios[c].nome}`)));
  aoMudar(() => comLance($('.exploracao'), pintarExplorar));
}

function pintarExplorar() {
  const c = estado.cenario, lista = medidasDe(c), medida = lista.find((m) => m.titulo === medidaEscolhida) || lista[0], taxa = DADOS.taxa_comum[c]?.todas?.taxa;
  for (const b of $$('.filtro-cenarios button')) b.setAttribute('aria-pressed', String(b.dataset.cenario === c));
  $('.filtro-medidas').replaceChildren(...lista.map((m) => el('button', {
    type: 'button', 'aria-pressed': String(m === medida),
    onclick: () => { medidaEscolhida = m.titulo; comLance($('.exploracao'), pintarExplorar); $('.filtro-medidas [aria-pressed=true]').focus(); },
  }, m.titulo)));
  const unidade = c === 'S6' ? 'conversas/s' : DADOS.cenarios[c].unidade, cauda = caudaDasLatencias(c);
  const nota = [medida.detalhe && `${medida.detalhe[0].toUpperCase()}${medida.detalhe.slice(1)}.`, medida.naTaxa && taxa && `Todas recebendo ${inteiro.format(taxa)} ${unidade}.`, `${medida.melhor === 'maior' ? 'Maior' : 'Menor'} é melhor.`].filter(Boolean).join(' ');
  medidaNaTela = medida;
  $('.exploracao').className = `exploracao${cauda ? '' : ' unica'}`;
  $('.exploracao').replaceChildren(
    el('div', {}, el('h3', {}, medida.titulo), el('p', { class: 'nota' }, nota, el('span', { class: 'referencia', 'aria-hidden': 'true' })), barras(itensDasStacks(medida, c), { ...medida, comparada: true, rotulo: `${medida.titulo} por stack` })),
    ...(cauda ? [cauda] : []));
  compararCom(estado.a);
}

/** Enche a coluna da diferença. A referência é o lado A ou a barra apontada. */
function compararCom(stack) {
  const valor = (s) => (invalidada(estado.cenario, s) ? null : medidaNaTela.valor(s)), base = valor(stack);
  $('.exploracao .referencia').textContent = base ? ` À direita, a diferença para ${nome(stack)}.` : '';
  for (const no of $$('.exploracao .barras li')) $('.dif', no).textContent = base && no.dataset.stack === stack ? 'ref.' : diferenca(valor(no.dataset.stack), base);
}

/** p50, p99 e p99,9 na mesma linha, em escala logarítmica: a distância entre eles é a cauda. */
function caudaDasLatencias(c) {
  const linhas = DADOS.stacks.filter((s) => comum(c, s)?.p50_ms && !invalidada(c, s)).map((s) => ({ s, pontos: ['p50_ms', 'p99_ms', 'p999_ms'].map((campo) => comum(c, s)[campo]?.mediana) })).filter(({ pontos }) => pontos.every((v) => v > 0));
  if (!linhas.length) return null;
  const slo = DADOS.cenarios[c].slo_ms, todos = linhas.flatMap((l) => l.pontos);
  const chao = Math.floor(Math.log10(Math.min(...todos)) * 2) / 2, teto = Math.max(Math.log10(slo) + 0.15, Math.log10(Math.max(...todos)) + 0.1), x = (v) => `${((Math.log10(v) - chao) / (teto - chao)) * 100}%`;
  const marcas = Array.from({ length: 8 }, (_, i) => 10 ** (i - 2)).filter((v) => Math.log10(v) >= chao && Math.log10(v) <= teto && Math.abs(Math.log10(v / slo)) > 0.35);
  linhas.sort((a, b) => a.pontos[1] - b.pontos[1]);
  return el('div', {}, el('h3', {}, 'A cauda'), el('p', { class: 'nota' }, 'Da requisição típica à mais lenta em mil, na mesma carga e em escala logarítmica. Quanto mais curto o traço, mais previsível.'),
    el('div', { class: 'cauda' },
      el('p', { class: 'legenda' }, el('i', { class: 'p50' }), 'p50', el('i', { class: 'p99' }), 'p99', el('i', { class: 'p999' }), 'p99,9'),
      el('ul', { 'aria-label': 'Latências por stack' }, linhas.map(({ s, pontos: [p50, p99, p999] }) => el('li', { class: ladoDe(s), 'data-stack': s, title: `${nome(s)}: p50 ${ms(p50)}, p99 ${ms(p99)}, p99,9 ${ms(p999)}` },
        el('span', { class: 'quem' }, peca(s), nome(s)),
        el('span', { class: 'pista' }, el('s', { style: `left:${x(slo)}` }), el('u', { style: `left:${x(p50)};right:calc(100% - ${x(p999)})` }), el('i', { class: 'p50', style: `left:${x(p50)}` }), el('i', { class: 'p99', style: `left:${x(p99)}` }), el('i', { class: 'p999', style: `left:${x(p999)}` })),
        el('span', { class: 'oculto' }, `p50 ${ms(p50)}, p99 ${ms(p99)}, p99,9 ${ms(p999)}`)))),
      el('div', { class: 'eixo', 'aria-hidden': 'true' }, marcas.map((v) => el('span', { style: `left:${x(v)}` }, ms(v))), el('span', { class: 'slo', style: `left:${x(slo)}` }, `SLO ${ms(slo)}`))));
}
