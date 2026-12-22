// Tabuleiro final: a medida principal de cada cenário, para todas as stacks.
let ordenadoPor = 'S5';

function montarFinal() {
  // A prévia não tem rodadas para mostrar.
  if (DADOS.meta.simulado) $('.brutos').remove();
  else $('.brutos').href = `https://github.com/IgorZanette/Stack-Arena/tree/${DADOS.meta.commit}/results`;
  aoMudar(() => comLance($('.final'), pintarFinal));
}

function pintarFinal() {
  const principal = (c) => MEDIDAS[c].lista[0], valor = (c, s) => (invalidada(c, s) ? null : principal(c).valor(s));
  const melhorDe = Object.fromEntries(CENARIOS.map((c) => {
    const com = DADOS.stacks.filter((s) => valor(c, s)), sinal = principal(c).melhor === 'maior' ? -1 : 1;
    return [c, com.sort((x, y) => sinal * (valor(c, x).mediana - valor(c, y).mediana))[0]];
  }));
  /** De 0 a 1, o quanto a stack chega perto da melhor do cenário. */
  const perto = (c, s) => { const [v, m] = [valor(c, s)?.mediana, valor(c, melhorDe[c])?.mediana]; return v ? (principal(c).melhor === 'maior' ? v / m : m / v) : 0; };
  const empata = (c, s) => { const [v, m] = [valor(c, s), valor(c, melhorDe[c])]; return v && (s === melhorDe[c] || (v.maximo >= m.minimo && v.minimo <= m.maximo)); };
  const ordem = [...DADOS.stacks].sort((x, y) => perto(ordenadoPor, y) - perto(ordenadoPor, x));
  $('.final').replaceChildren(
    el('caption', { class: 'oculto' }, 'A medida principal de cada cenário, por stack'),
    el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Stack'), CENARIOS.map((c) => el('th', { scope: 'col', 'aria-sort': c === ordenadoPor ? 'descending' : 'none' },
      el('button', { type: 'button', title: `Ordenar por ${DADOS.cenarios[c].nome}`, onclick: () => { ordenadoPor = c; comLance($('.final'), pintarFinal); $('.final [aria-sort=descending] button').focus(); } },
        el('b', {}, c), el('span', {}, DADOS.cenarios[c].nome), el('small', {}, c.match(/S[178]/) ? principal(c).titulo : DADOS.cenarios[c].unidade)))))),
    el('tbody', {}, ordem.map((s) => el('tr', { class: ladoDe(s), 'data-stack': s }, el('th', { scope: 'row' }, peca(s), nome(s)), CENARIOS.map((c) => {
      const v = valor(c, s), m = principal(c);
      return el('td', { class: empata(c, s) ? 'melhor' : null, style: `--perto:${Math.round(perto(c, s) ** 1.6 * 100)}%`, title: v && v.maximo > v.minimo ? `De ${m.formato(v.minimo)} a ${m.formato(v.maximo)}` : null },
        v ? m.formato(v.mediana) : el('span', { class: 'ruim' }, invalidada(c, s) ? 'invalidado' : m.ausente?.(s) || '–'));
    })))));
}
