// Topo, abertura e a régua com as peças paradas na sua capacidade do S5.
function montarAbertura() {
  const { versao, simulado, inicio, commit, maquina } = DADOS.meta;
  const data = inicio ? mesEAno(inicio) : 'sem data';
  $('.logo').srcset = DESENHOS.logo.map((src, i) => `${src} ${i + 1}x`).join(', ');
  $('.heroi').src = DESENHOS.heroi;
  $('.versao').textContent = `v${versao}`;
  // A 1.0.0 é a primeira medição oficial; até lá, a abertura avisa que o projeto está em construção.
  if (!versao.startsWith('0.')) $('.etapa').remove();
  $('.estado').textContent = simulado ? 'Simulação' : `Medição oficial, ${data}`;
  $('.estado').classList.toggle('simulado', simulado);
  const repeticoes = Object.values(comumDeQualquer())[0]?.rodadas ?? 0;
  const indicadores = { stacks: DADOS.stacks.length, cenarios: Object.keys(DADOS.cenarios).length, repeticoes, data: simulado ? 'pendente' : data };
  for (const [chave, valor] of Object.entries(indicadores)) $(`[data-indicador=${chave}]`).textContent = valor;
  $('[data-rodape]').textContent = simulado
    ? 'Prévia com números inventados. A medição oficial ainda não foi feita.'
    : `Medição de ${data}, ${maquina.cpu || 'máquina não informada'}, commit ${(commit || '').slice(0, 7)}.`;
  // O par escolhido aparece no topo quando a abertura sai da tela.
  new IntersectionObserver(([e]) => $('.topo').classList.toggle('descolado', !e.isIntersecting), { rootMargin: '-35% 0px 0px' }).observe($('.abertura'));
  const menu = $('.menu'), abrir = $('.abrir-menu');
  const alternar = (aberto) => { menu.classList.toggle('aberto', aberto); abrir.setAttribute('aria-expanded', String(aberto)); };
  abrir.addEventListener('click', () => alternar(!menu.classList.contains('aberto')));
  menu.addEventListener('click', () => alternar(false));
  // Fechado pelo Esc, o foco volta ao botão, e não para o começo da página.
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.classList.contains('aberto')) { alternar(false); abrir.focus(); } });
  // O menu acompanha a seção que está no meio da tela.
  const visiveis = new IntersectionObserver((es) => es.forEach((e) => $(`.menu [href="#${e.target.id}"]`)?.toggleAttribute('data-aqui', e.isIntersecting)), { rootMargin: '-45% 0px -54%' });
  $$('main > section').forEach((secao) => visiveis.observe(secao));
  montarRegua();
}
const comumDeQualquer = () => Object.values(DADOS.taxa_comum)[0]?.todas.stacks || {};

function montarRegua() {
  const s5 = DADOS.capacidade.S5 || {};
  const ordem = DADOS.stacks.filter((s) => s5[s]?.mediana).sort((x, y) => s5[y].mediana - s5[x].mediana);
  if (ordem.length < 2) return $('.fileira').remove();
  const maximo = s5[ordem[0]].mediana, ultima = ordem.at(-1);
  $('.fileira strong').textContent = `${DADOS.meta.simulado ? 'Números inventados: ' : ''}${nome(ordem[0])} chega a ${compacto(maximo)} req/s, ${curto.format(maximo / s5[ultima].mediana)}× ${nome(ultima)}`;
  const fora = DADOS.stacks.filter((s) => !ordem.includes(s));
  if (fora.length) $('.fileira figcaption').append(el('span', {}, `Sem capacidade no SLO: ${fora.map(nome).join(', ')}`));
  const regua = $('.regua');
  const fios = svg('svg', { class: 'fios', 'aria-hidden': 'true' });
  const postos = ordem.map((s) => el('button', { class: 'posto', type: 'button', 'data-stack': s, style: `--parte: ${s5[s].mediana / maximo}`, title: `Levar ${nome(s)} ao confronto`, onclick: () => escolher(s) },
    peca(s), el('b', {}, nome(s)), el('span', { class: 'valor' }, compacto(s5[s].mediana))));
  regua.replaceChildren(fios, ...postos);

  const posicionar = () => {
    const largura = regua.clientWidth, margem = 45, distancia = 92;
    const real = ordem.map((s) => margem + (s5[s].mediana / maximo) * (largura - 2 * margem));
    // Afasta os rótulos que se encostam; o fio liga cada um ao seu ponto na régua.
    const x = [...real];
    for (let volta = 0; volta < 60; volta++) {
      for (let i = 1; i < x.length; i++) {
        const falta = distancia - (x[i - 1] - x[i]);
        if (falta > 0) { x[i - 1] += falta / 2; x[i] -= falta / 2; }
      }
      x[0] = Math.min(x[0], largura - margem);
    }
    postos.forEach((p, i) => { p.style.left = `${x[i]}px`; });
    const base = regua.clientHeight - 6;
    fios.replaceChildren(svg('line', { x1: margem, x2: largura - margem, y1: base, y2: base, stroke: '#4a4e55' }), svg('text', { x: 0, y: base + 4, fill: '#a0a4aa', 'font-size': 12, 'font-family': 'JetBrains Mono' }, '0'),
      ...real.map((r, i) => svg('path', { d: `M${x[i]} ${base - 14}L${r} ${base}`, stroke: '#777c83', fill: 'none' })),
      ...real.map((r) => svg('circle', { cx: r, cy: base, r: 3.5, fill: '#d8d5ce' })));
  };
  new ResizeObserver(posicionar).observe(regua);
}
