// Duas fichas, o tabuleiro de cenários e o resultado do cenário escolhido.
const CENARIOS = Object.keys(DADOS.cenarios).sort();

function montarConfronto() {
  $('.tabuleiro').replaceChildren(el('span', { class: 'marcador' }), ...CENARIOS.map((c) => el('button', { class: 'cenario', type: 'button', 'data-cenario': c, onclick: () => mudar({ cenario: c }) },
    el('span', { class: 'codigo' }, c), el('span', { class: 'quem' }), el('span', { class: 'chamado' }, DADOS.cenarios[c].nome))));
  aoMudar(pintarFichas);
  aoMudar(pintarTabuleiro);
  aoMudar(pintarPartida);
}

function pintarFichas(antes) {
  for (const lado of ['a', 'b']) {
    const s = estado[lado], ficha = $(`.ficha.${lado}`);
    if (antes?.[lado] === s && ficha.childElementCount) continue;
    ficha.dataset.stack = s;
    const info = DADOS.info[s], codigo = DADOS.codigo[s];
    const linhas = [['Versão', info.versao], ['Bibliotecas', info.bibliotecas], ['Execução', info.execucao], ['Modelo', info.modelo], codigo && ['Código', `${inteiro.format(codigo.linhas)} linhas`], codigo && ['Dependências', codigo.dependencias]].filter(Boolean);
    ficha.replaceChildren(
      el('div', { class: 'cabeca', style: `--altura: ${ALTURA[s]}` },
        el('div', {}, el('span', { class: 'lado' }, `Lado ${lado.toUpperCase()}`), el('h3', { class: 'nome' }, nome(s)), el('p', { class: 'apelido' }, `Peça: ${DESENHOS.pecas[s].nome.toLowerCase()}`)),
        el('img', { class: 'retrato', src: DESENHOS.pecas[s].imagem, alt: '' })),
      el('dl', {}, linhas.flatMap(([t, d]) => [el('dt', {}, t), el('dd', {}, d)])));
  }
}

function pintarTabuleiro() {
  $('.marcador').style.setProperty('--casa', CENARIOS.indexOf(estado.cenario));
  for (const no of $$('.cenario')) {
    const c = no.dataset.cenario, quem = aFrente(c), marca = $('.quem', no);
    no.setAttribute('aria-pressed', String(c === estado.cenario));
    marca.dataset.stack = estado[quem] || '';
    marca.replaceChildren(quem === 'empate' ? '≈' : quem ? peca(estado[quem]) : '–');
    no.setAttribute('aria-label', `${c}, ${DADOS.cenarios[c].nome}: ${quem === 'empate' ? 'empate técnico' : quem ? `${nome(estado[quem])} à frente` : 'sem comparação'}`);
  }
}

function veredito(cenario) {
  const { lista, frase = frasePadrao } = MEDIDAS[cenario], medida = lista[0], quem = aFrente(cenario);
  const x = medida.valor(estado.a), y = medida.valor(estado.b);
  const de = (l) => el('span', { class: 'de', 'data-stack': estado[l] }, peca(estado[l]), nome(estado[l]));
  const ruins = ['a', 'b'].filter((l) => invalidada(cenario, estado[l]));
  if (ruins.length) return ['Sem comparação: os saldos de ', de(ruins[0]), ruins[1] && [' e ', de(ruins[1])], ' não fecharam.'];
  if (!quem) {
    const faltam = ['a', 'b'].filter((l) => !medida.valor(estado[l]));
    return faltam.every((l) => medida.ausente?.(estado[l])) ? ['Nenhuma das duas cumpriu o SLO.'] : ['Sem resultado de ', de(faltam[0]), faltam[1] && [' e ', de(faltam[1])], ' neste cenário.'];
  }
  if (quem === 'empate') return [de('a'), ' e ', de('b'), ' empatam: as faixas das repetições se cruzam.'];
  const outro = quem === 'a' ? 'b' : 'a';
  if (!x || !y) return [de(quem), ' cumpre o SLO; ', de(outro), ' não cumpriu nem na menor taxa.'];
  const [v, p] = quem === 'a' ? [x.mediana, y.mediana] : [y.mediana, x.mediana];
  const quanto = frase === frasePadrao || cenario === 'S7' ? `${curto.format(Math.max(v / p, p / v))}${cenario === 'S7' ? ' vezes' : '×'}` : porcento(Math.abs(1 - v / p));
  return [de(quem), ` ${frase(quanto)} `, de(outro), '.'];
}

function pintarPartida() {
  const c = estado.cenario, { pergunta, lista } = MEDIDAS[c], taxa = DADOS.taxa_comum[c]?.todas?.taxa;
  const grafico = curva(c);
  $('.partida').replaceChildren(
    el('div', { class: 'veredito' },
      el('p', { class: 'contexto' }, DADOS.meta.simulado && el('span', { class: 'selo ruim' }, 'Simulação'), `${c}, ${DADOS.cenarios[c].nome}. ${pergunta}`),
      el('h3', {}, veredito(c)),
      el('p', { class: 'contexto' }, ['a', 'b'].flatMap((l) => selos(c, estado[l]).map(([texto, tipo]) => el('span', { class: `selo ${tipo}` }, `${nome(estado[l])}: ${texto}`))))),
    el('div', { class: `analise${grafico ? '' : ' unica'}` },
      el('div', {}, el('h4', {}, 'Lado a lado'),
        el('p', { class: 'nota' }, `Barra: mediana. Traço claro: da menor à maior repetição. Em negrito, quem está à frente fora do empate.`), tabela(lista, taxa && `Com a mesma carga para todas: ${inteiro.format(taxa)} ${c === 'S6' ? 'conversas/s' : DADOS.cenarios[c].unidade}`)),
      grafico));
}

function tabela(lista, daTaxa) {
  const primeira = lista.find((m) => m.naTaxa);
  return el('table', { class: 'medidas' },
    el('thead', {}, el('tr', {}, el('th', { class: 'do-a', scope: 'col' }, nome(estado.a)), el('th', { class: 'meio', scope: 'col' }, el('span', { class: 'oculto' }, 'Medida')), el('th', { class: 'do-b', scope: 'col' }, nome(estado.b)))),
    el('tbody', {}, lista.map((m) => {
      const valores = { a: m.valor(estado.a), b: m.valor(estado.b) }, quem = ['a', 'b'].some((l) => invalidada(estado.cenario, estado[l])) ? null : comparar(m);
      const maximo = Math.max(...Object.values(valores).map((v) => v?.maximo || 0)) || 1;
      const lado = (l) => {
        const v = valores[l];
        const faixa = v && v.maximo > v.minimo ? `--de:${(v.minimo / maximo) * 100}%;--ate:${((v.maximo - v.minimo) / maximo) * 100}%` : null;
        return el('td', { class: `do-${l}`, 'data-stack': estado[l] }, el('span', { class: `numero${quem === l ? ' frente' : ''}` }, v ? m.formato(v.mediana) : m.ausente?.(estado[l]) || 'sem dado'),
          el('span', { class: 'trilho', title: v && faixa ? `De ${m.formato(v.minimo)} a ${m.formato(v.maximo)}` : null }, v && el('i', { style: `width:${(v.mediana / maximo) * 100}%` }), faixa && el('u', { style: faixa })));
      };
      const linha = el('tr', {}, lado('a'), el('th', { class: 'meio', scope: 'row' }, m.titulo, el('small', {}, m.detalhe || `${m.melhor} é melhor`)), lado('b'));
      return m === primeira && daTaxa ? [el('tr', { class: 'grupo' }, el('th', { colspan: 3, scope: 'colgroup' }, daTaxa)), linha] : linha;
    })));
}

/** Curva de latência nos cenários de capacidade; no S1, o p99 desde a partida da API. */
function curva(c) {
  const dados = DADOS.curvas[c] || {}, temCurva = ['a', 'b'].every((l) => dados[estado[l]]?.length);
  const slo = DADOS.cenarios[c].slo_ms;
  const montar = (pontosDe, resto) => linhas({
    series: ['a', 'b'].map((l) => ({ nome: nome(estado[l]), cor: corDa(estado[l]), pontos: pontosDe(estado[l]) })),
    fundo: DADOS.stacks.filter((s) => s !== estado.a && s !== estado.b && pontosDe(s)?.length).map((s) => ({ cor: corDa(s), pontos: pontosDe(s) })),
    y: { titulo: 'latência p99', formato: ms }, ...resto,
  });
  if (temCurva) {
    const unidade = c === 'S6' ? 'conversas/s' : DADOS.cenarios[c].unidade;
    return el('div', {}, el('h4', {}, 'Até onde a latência aguenta'), el('p', { class: 'nota' }, `p99 em escala logarítmica por ${unidade}. A capacidade é onde a curva cruza o SLO. As linhas finas são as outras stacks.`),
      montar((s) => dados[s], { x: { titulo: unidade, formato: compacto }, limite: slo, rotuloDoLimite: `SLO ${ms(slo)}`, dica: (v) => `${compacto(v)} ${unidade}` }));
  }
  const tempo = (s) => comum(c, s)?.linha_do_tempo?.filter((p) => p.p99_ms > 0).map((p) => [p.inicio_s, p.p99_ms]);
  if (!['a', 'b'].every((l) => tempo(estado[l])?.length)) return null;
  return el('div', {}, el('h4', {}, 'Da partida ao regime'), el('p', { class: 'nota' }, 'p99 a cada 5 s, em escala logarítmica, desde que a API subiu. Os primeiros 60 s são aquecimento e não contam.'),
    montar(tempo, { x: { titulo: 'segundos desde a partida', formato: (v) => `${inteiro.format(v)} s` }, dica: (v) => `${inteiro.format(v)} s` }));
}
