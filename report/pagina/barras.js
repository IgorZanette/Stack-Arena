// Barras deitadas, com a faixa das repetições, usadas da seção Explorar em diante.

/**
 * `itens` são { stack, nome, icone, medida, ausente, classe, cor, fundo, aoTocar }. A primeira é a melhor;
 * quem tem a faixa encostada na dela leva "≈ 1º". `fundo` é um valor de referência atrás da barra, e
 * `comparada` abre a coluna da diferença, preenchida por compararCom.
 */
function barras(itens, { formato, melhor = 'maior', ordenar = true, comparada, rotulo }) {
  const sinal = melhor === 'maior' ? -1 : 1, com = itens.filter((i) => i.medida), sem = itens.filter((i) => !i.medida);
  const ordem = [...com].sort((x, y) => sinal * (x.medida.mediana - y.medida.mediana)), primeira = ordem[0];
  const maximo = Math.max(...com.flatMap((i) => [i.medida.maximo, i.fundo || 0])) || 1, parte = (v) => `${(v / maximo) * 100}%`;
  const empata = (i) => i !== primeira && i.medida.maximo >= primeira.medida.minimo && i.medida.minimo <= primeira.medida.maximo;
  return el('ul', { class: `barras${comparada ? ' comparada' : ''}`, 'aria-label': rotulo }, (ordenar ? [...ordem, ...sem] : itens).map((i) => {
    const { medida: m } = i;
    const conteudo = [
      el('span', { class: 'quem' }, i.icone, i.nome),
      el('span', { class: 'trilho', title: m && m.maximo > m.minimo ? `De ${formato(m.minimo)} a ${formato(m.maximo)}` : null },
        i.fundo && el('s', { style: `width:${parte(i.fundo)}` }), m && el('i', { style: `width:${parte(m.mediana)}` }),
        m && m.maximo > m.minimo && el('u', { style: `--de:${parte(m.minimo)};--ate:${parte(m.maximo - m.minimo)}` })),
      el('span', { class: `numero${i === primeira ? ' frente' : ''}` }, m ? formato(m.mediana) : i.ausente || 'sem dado', m && empata(i) && el('small', {}, ' ≈ 1º')),
      comparada && el('span', { class: 'dif', 'aria-hidden': 'true' }),
    ];
    return el('li', { class: i.classe, 'data-stack': i.stack, style: i.cor && `--cor: ${i.cor}` }, i.aoTocar ? el('button', { type: 'button', title: i.dica, onclick: i.aoTocar }, conteudo) : conteudo);
  }));
}

/** Quanto uma medida foge da referência. Faixas que se cruzam são empate, como no resto da página. */
function diferenca(medida, referencia) {
  if (!medida?.mediana || !referencia?.mediana) return '';
  if (medida.maximo >= referencia.minimo && medida.minimo <= referencia.maximo) return '≈';
  const razao = medida.mediana / referencia.mediana, sinal = razao > 1 ? '+' : '−';
  if (razao >= 3) return `${curto.format(razao)}×`;
  return Math.abs(razao - 1) < 0.01 ? `${sinal}<1%` : `${sinal}${porcento(Math.abs(razao - 1))}`;
}

/** 'a', 'b' ou nada: quem está no confronto fica com a cor cheia. */
const ladoDe = (s) => ['a', 'b'].find((l) => estado[l] === s) || '';

/** Uma barra por stack; tocar numa delas leva a stack ao confronto. */
const itensDasStacks = (medida, cenario) => DADOS.stacks.map((s) => {
  const invalida = cenario && invalidada(cenario, s);
  return { stack: s, nome: nome(s), icone: peca(s), classe: ladoDe(s), medida: invalida ? null : medida.valor(s), ausente: invalida ? 'invalidado' : medida.ausente?.(s), aoTocar: () => escolher(s), dica: `Levar ${nome(s)} ao confronto` };
});
