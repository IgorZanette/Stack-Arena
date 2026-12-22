// Experimentos: em cada um muda uma coisa só. A versão de sempre é cinza e a que mudou tem a cor da stack.
function montarExperimentos() {
  const { 'frameworks-node': frameworks, 'java-nativo': nativo, 'banco-remoto': banco } = DADOS.experimentos;
  const blocos = [frameworks && experimentoDosFrameworks(frameworks), nativo && experimentoDoJava(nativo), banco && experimentoDoBanco(banco)].filter(Boolean);
  if (!blocos.length) { $('#experimentos').remove(); return $('.menu [href="#experimentos"]').remove(); }
  $('.experimentos').replaceChildren(...blocos);
}

const valida = (m) => (m?.mediana && m.consistente !== false ? m : null);
const vezes = (a, b) => `${curto.format(Math.max(a / b, b / a))}×`;

function experimento(muda, titulo, texto, conclusao, graficos) {
  return el('article', {}, el('header', {}, el('p', { class: 'muda' }, 'Muda ', el('b', {}, muda)), el('h3', {}, titulo), el('p', {}, texto), conclusao && el('p', { class: 'conclusao' }, conclusao)),
    el('div', { class: 'graficos' }, graficos.map(([nomeDaMedida, nota, lista]) => el('div', {}, el('h4', {}, nomeDaMedida), el('p', { class: 'nota' }, nota), lista))));
}

/** As barras de um experimento: `de` devolve a medida de cada versão. A primeira dá nome à stack. */
const versoes = (e, de, opcoes) => barras(e.stacks.map((s, i) => ({ nome: e.nomes[s], classe: i ? 'mudou' : '', cor: corDa(e.stacks[0]), medida: valida(de(s)) })), { ordenar: false, ...opcoes });
const porCpu = (e) => ['CPU por requisição', 'Sem banco (S1). Menor é melhor.', versoes(e, (s) => e.taxa_comum.S1?.todas?.stacks[s]?.cpu_us_por_requisicao, { formato: (v) => `${curto.format(v)} µs`, melhor: 'menor' })];
const porCapacidade = (e, c, titulo) => [titulo, `Em ${DADOS.cenarios[c].unidade}, dentro do SLO (${c}). Maior é melhor.`, versoes(e, (s) => e.capacidade[c]?.[s], { formato: compacto })];

function experimentoDosFrameworks(e) {
  const s5 = e.stacks.map((s) => [e.nomes[s], valida(e.capacidade.S5?.[s])]).filter(([, m]) => m).sort((a, b) => b[1].mediana - a[1].mediana);
  const [primeira, ultima] = [s5[0], s5.at(-1)];
  const conclusao = s5.length > 1 && (primeira[1].minimo > ultima[1].maximo ? `No mix realista, o ${primeira[0]} sustenta ${vezes(primeira[1].mediana, ultima[1].mediana)} a carga do ${ultima[0]}.` : 'No mix realista, os frameworks empatam: as faixas das repetições se cruzam.');
  return experimento('o framework', 'Express, Fastify ou Hono?', 'O mesmo Node, o mesmo driver e o mesmo código fora das rotas. O Fastify é a versão do Node no resto da página.', conclusao,
    [porCpu(e), porCapacidade(e, 'S2', 'Leitura'), porCapacidade(e, 'S5', 'Mix realista')]);
}

function experimentoDoJava(e) {
  const [jvm, nativo] = e.stacks, sobe = (s) => e.partida[s]?.tempo_ate_1a_resposta_ms, cap = (s) => valida(e.capacidade.S5?.[s]);
  const conclusao = nativo && sobe(jvm) && sobe(nativo) && cap(jvm) && cap(nativo)
    && `O binário nativo ${sobe(nativo).mediana < sobe(jvm).mediana ? 'sobe' : 'demora'} ${vezes(sobe(jvm).mediana, sobe(nativo).mediana)} mais ${sobe(nativo).mediana < sobe(jvm).mediana ? 'rápido' : 'para subir'} e sustenta ${porcento(cap(nativo).mediana / cap(jvm).mediana)} da carga da JVM.`;
  return experimento('a compilação', 'Java na JVM ou nativo?', 'O mesmo código, compilado com o GraalVM para um binário: sem JVM e sem JIT. Sobe rápido e gasta pouca memória; a pergunta é quanto isso custa sob carga.', conclusao, [
    ['Partida', 'Até a primeira resposta (S7). Menor é melhor.', versoes(e, sobe, { formato: ms, melhor: 'menor' })],
    ['Memória ociosa', 'Sem carga (S7). Menor é melhor.', versoes(e, (s) => e.partida[s]?.memoria_ociosa_bytes, { formato: mib, melhor: 'menor' })],
    porCapacidade(e, 'S5', 'Mix realista'), porCpu(e)]);
}

function experimentoDoBanco(e) {
  const perto = (s) => valida(DADOS.capacidade.S5?.[s]), longe = (s) => valida(e.capacidade.S5?.[s]), as2 = e.stacks.filter((s) => perto(s) && longe(s));
  const razao = (de) => { const v = as2.map((s) => de(s).mediana); return Math.max(...v) / Math.min(...v); };
  const conclusao = as2.length > 1 && `Com o banco ao lado, a stack de maior capacidade entrega ${curto.format(razao(perto))}× a de menor. Com 1 ms de rede, ${curto.format(razao(longe))}×.`;
  const itens = (de, fundo) => e.stacks.map((s) => ({ stack: s, nome: nome(s), icone: peca(s), classe: 'mudou', medida: de(s), fundo: fundo?.(s)?.mediana }));
  return experimento('a rede', 'E se o banco estivesse em outra máquina?', 'No resto da página, o banco fica na mesma máquina que a API. Aqui, cada pacote até ele espera 1 ms a mais, e a conexão fica presa ao pool de 20 por mais tempo.', conclusao, [
    ['Capacidade no mix realista', 'Colorido: banco a 1 ms. Cinza: banco ao lado.', barras(itens(longe, perto), { formato: compacto })],
    ['Quanto da capacidade sobra', 'Em relação ao banco ao lado. Maior é melhor.', barras(itens((s) => (perto(s) && longe(s) ? fixo(longe(s).mediana / perto(s).mediana) : null)), { formato: porcento })]]);
}
