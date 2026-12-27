// Custo: quantas máquinas para a mesma carga e o que cada stack pede para ficar no ar.
const CARGA = 100_000;

function montarCusto() {
  aoMudar(pintarMaquinas);
  aoMudar(() => comLance($('.pegada'), pintarPegada));
}

function pintarMaquinas() {
  const linhas = DADOS.stacks.filter((s) => DADOS.capacidade.S5?.[s]?.mediana && !invalidada('S5', s) && !DADOS.capacidade.S5[s].banco)
    .map((s) => ({ s, n: Math.ceil(CARGA / DADOS.capacidade.S5[s].mediana) })).sort((a, b) => a.n - b.n);
  // Sem o S5, o bloco sai na primeira pintura; nas seguintes, já não existe.
  if (!linhas.length) return $('.maquinas')?.remove();
  $('.maquinas ul').style.setProperty('--mais', linhas.at(-1).n);
  $('.maquinas ul').replaceChildren(...linhas.map(({ s, n }) => el('li', { class: ladoDe(s), 'data-stack': s },
    el('span', { class: 'quem' }, nome(s)), el('span', { class: 'fila-de-pecas', 'aria-hidden': 'true' }, Array.from({ length: n }, () => peca(s))), el('span', { class: 'numero' }, n, el('span', { class: 'oculto' }, ' máquinas')))));
}

function pintarPegada() {
  const doCodigo = (campo, titulo, detalhe) => ({ titulo, detalhe, formato: (v) => inteiro.format(v), melhor: 'menor', valor: (s) => fixo(DADOS.codigo[s]?.[campo]) });
  const [partida, memoria, imagem] = MEDIDAS.S7.lista;
  const medidas = [
    { ...partida, detalhe: 'Do processo ao primeiro /health, já com 20 conexões abertas' }, { ...memoria, detalhe: 'Dez segundos depois de subir, sem carga' }, { ...imagem, detalhe: 'O que cada máquina nova baixa, descompactado' },
    doCodigo('linhas', 'Linhas de código', 'Sem testes, comentários e linhas em branco'), doCodigo('dependencias', 'Dependências', 'Diretas e de produção'),
  ];
  $('.pegada').replaceChildren(...medidas.filter((m) => DADOS.stacks.some((s) => m.valor(s))).map((m) => el('div', {}, el('h3', {}, m.titulo), el('p', { class: 'nota' }, `${m.detalhe}.`), barras(itensDasStacks(m), { ...m, rotulo: m.titulo }))));
}
