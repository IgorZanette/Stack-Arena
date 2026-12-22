const passoRedondo = (v) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 5, 10].find((n) => n * p >= v) * p; };

/** Linhas das duas stacks, com as outras apagadas ao fundo e o y em escala logarítmica. */
function linhas({ series, fundo = [], x, y, limite, rotuloDoLimite, dica }) {
  const caixa = el('div', { class: 'grafico' });
  const desenhar = () => {
    const largura = Math.max(caixa.clientWidth, 280), altura = 300, m = { cima: 14, direita: 82, baixo: 34, esquerda: 52 };
    const todos = [...series, ...fundo].flatMap((s) => s.pontos);
    const maxX = Math.max(...todos.map((p) => p[0])), ys = todos.map((p) => p[1]).concat(limite || []);
    const [chao, teto] = [Math.floor(Math.log10(Math.min(...ys))), Math.ceil(Math.log10(Math.max(...ys)))];
    const px = (v) => m.esquerda + (v / maxX) * (largura - m.esquerda - m.direita);
    const py = (v) => altura - m.baixo - ((Math.log10(v) - chao) / (teto - chao)) * (altura - m.cima - m.baixo);
    const caminho = (pontos) => `M${pontos.map(([a, b]) => `${px(a).toFixed(1)} ${py(b).toFixed(1)}`).join('L')}`;
    const no = svg('svg', { viewBox: `0 0 ${largura} ${altura}`, height: altura, role: 'img', 'aria-label': `${y.titulo} por ${x.titulo}: ${series.map((s) => s.nome).join(' e ')}. Os valores estão na tabela ao lado.` });
    for (let e = chao; e <= teto; e++) no.append(svg('line', { class: 'grade', x1: m.esquerda, x2: largura - m.direita, y1: py(10 ** e), y2: py(10 ** e) }), svg('text', { x: m.esquerda - 8, y: py(10 ** e) + 4, 'text-anchor': 'end' }, y.formato(10 ** e)));
    for (let v = 0, passo = passoRedondo(maxX / (largura < 480 ? 3 : 5)); v <= maxX; v += passo) no.append(svg('text', { x: px(v), y: altura - 10, 'text-anchor': v ? 'middle' : 'start' }, x.formato(v)));
    no.append(...fundo.map((s) => svg('path', { class: 'outra', style: `stroke: color-mix(in oklab, ${s.cor} 60%, var(--carvao))`, d: caminho(s.pontos) })));
    if (limite) no.append(svg('line', { class: 'slo', x1: m.esquerda, x2: largura - m.direita, y1: py(limite), y2: py(limite) }), svg('text', { x: largura - m.direita + 7, y: py(limite) + 4 }, rotuloDoLimite));
    const fins = series.map((s) => py(s.pontos.at(-1)[1]));
    if (Math.abs(fins[0] - fins[1]) < 16) { const meio = (fins[0] + fins[1]) / 2, sobe = fins[0] <= fins[1] ? 1 : -1; fins[0] = meio - 8 * sobe; fins[1] = meio + 8 * sobe; }
    series.forEach((s, i) => no.append(svg('path', { class: 'linha', style: `stroke: ${s.cor}`, d: caminho(s.pontos) }), svg('text', { class: 'serie', x: px(s.pontos.at(-1)[0]) + 7, y: Math.max(12, fins[i] + 4) }, s.nome)));

    const guia = svg('line', { class: 'grade', y1: m.cima, y2: altura - m.baixo, visibility: 'hidden' });
    const bolas = series.map((s) => svg('circle', { r: 4.5, style: `fill: ${s.cor}`, stroke: '#15171b', 'stroke-width': 2, visibility: 'hidden' }));
    const balao = el('div', { class: 'dica', hidden: true });
    no.append(guia, ...bolas);
    no.addEventListener('pointermove', (e) => {
      const alvo = ((e.clientX - no.getBoundingClientRect().left) / no.clientWidth) * largura;
      const perto = series.map((s) => s.pontos.reduce((m1, p) => (Math.abs(px(p[0]) - alvo) < Math.abs(px(m1[0]) - alvo) ? p : m1)));
      guia.setAttribute('x1', alvo); guia.setAttribute('x2', alvo); guia.setAttribute('visibility', 'visible');
      bolas.forEach((b, i) => { b.setAttribute('cx', px(perto[i][0])); b.setAttribute('cy', py(perto[i][1])); b.setAttribute('visibility', 'visible'); });
      balao.replaceChildren(...perto.map((p, i) => el('div', {}, el('i', { style: `background: ${series[i].cor}` }), `${series[i].nome}, ${dica(p[0])}`, el('b', {}, y.formato(p[1])))));
      balao.hidden = false;
      balao.style.left = `${Math.min(Math.max(alvo + 14, 0), largura - balao.offsetWidth)}px`;
      if (alvo > largura / 2) balao.style.left = `${Math.max(0, alvo - balao.offsetWidth - 14)}px`;
    });
    no.addEventListener('pointerleave', () => { balao.hidden = true; [guia, ...bolas].forEach((n) => n.setAttribute('visibility', 'hidden')); });
    caixa.replaceChildren(no, balao);
  };
  let antes = 0;
  new ResizeObserver(() => { if (caixa.clientWidth !== antes) { antes = caixa.clientWidth; desenhar(); } }).observe(caixa);
  return caixa;
}
