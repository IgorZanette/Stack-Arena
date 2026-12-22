// Limites: o que cada stack ainda entrega recebendo 150% da própria capacidade (S8).
function montarLimites() {
  if (!DADOS.stacks.some((s) => MEDIDAS.S8.lista[0].valor(s))) { $('#limites').remove(); return $('.menu [href="#limites"]').remove(); }
  aoMudar(pintarLimites);
}

function pintarLimites() {
  const [mantida, volta, p99] = MEDIDAS.S8.lista, validas = DADOS.stacks.filter((s) => mantida.valor(s) && !invalidada('S8', s));
  const ordem = validas.sort((x, y) => mantida.valor(y).mediana - mantida.valor(x).mediana), teto = 1.5;
  const naoVoltaram = ordem.filter((s) => !volta.valor(s));
  const [melhor, pior] = [ordem[0], ordem.at(-1)];
  $('#limites .conclusao').textContent = ordem.length < 2 ? '' : `${nome(melhor)} mantém ${porcento(mantida.valor(melhor).mediana)} da própria capacidade no pico; ${nome(pior)}, ${porcento(mantida.valor(pior).mediana)}. ${naoVoltaram.length ? `${naoVoltaram.map(nome).join(' e ')} não ${naoVoltaram.length > 1 ? 'voltaram' : 'voltou'} ao SLO em 60 s.` : 'Todas voltaram ao SLO depois do pico.'}`;
  $('.colunas').replaceChildren(...ordem.map((s) => {
    const m = mantida.valor(s), { sobreviveu, rodadas } = DADOS.saturacao[s], v = volta.valor(s);
    return el('li', { class: ladoDe(s), 'data-stack': s },
      el('div', { class: 'torre', 'aria-hidden': 'true' }, el('div', { class: 'coluna', style: `--mantida:${(Math.min(m.mediana, teto) / teto) * 100}%;height:var(--mantida)` }, peca(s))),
      el('strong', {}, nome(s)), el('span', { class: 'numero' }, porcento(m.mediana)),
      el('dl', {}, el('dt', {}, 'volta'), el('dd', { class: v ? null : 'ruim' }, v ? volta.formato(v.mediana) : '> 60 s'), el('dt', {}, 'p99'), el('dd', {}, p99.valor(s) ? ms(p99.valor(s).mediana) : '–'),
        sobreviveu < rodadas && [el('dt', {}, 'quedas'), el('dd', { class: 'ruim' }, `${rodadas - sobreviveu} de ${rodadas}`)]));
  }));
}
