// Método: a animação da bancada, a ficha da medição e a idade dela.
function montarMetodo() {
  const { meta } = DADOS, { maquina: m = {}, inicio, fim = inicio, commit, simulado } = meta;
  const meses = fim ? mesesDesde(new Date(fim)) : -1;
  const linhas = [
    ['Quando', fim ? periodo(new Date(inicio), new Date(fim)) : 'ainda não medida', simulado ? 'Datas da prévia, inventadas' : idade(meses)],
    ['Máquina', (m.cpu || 'não informada').replace(/\((R|TM)\)/g, ''), [m.cpus_logicas && `${m.cpus_logicas} threads`, m.memoria_bytes && `${inteiro.format(m.memoria_bytes / 2 ** 30)} GB`, m.sistema].filter(Boolean).join(', ')],
    ['Cada API', '2 vCPUs e 1 GB', '20 conexões com o PostgreSQL 18'],
    ['Critério', 'p99 abaixo de 100 ms', 'Menos de 0,1% de erros; login e IA têm prazos próprios'],
    ['Código', simulado ? 'Prévia, sem commit' : `Commit ${(commit || '').slice(0, 7)}`, 'Licença MIT'],
  ];
  $('.ficha-da-medicao').replaceChildren(...linhas.map(([t, d, nota]) => el('div', {}, el('dt', {}, t), el('dd', {}, d, nota && el('small', {}, nota)))));
  // Um benchmark envelhece: depois de um ano, a página avisa antes de mostrar os números.
  if (!simulado && meses >= 12) $('.abertura').after(el('p', { class: 'aviso' }, `Esta medição foi feita ${idade(meses)}. As versões mudaram desde então: rode de novo antes de decidir com ela.`));
  montarBancada();
}

const NO_FUSO = { timeZone: 'America/Sao_Paulo' };
/** "8 a 11 de janeiro de 2027": só repete o que muda entre o começo e o fim. */
const periodo = (de, ate) => new Intl.DateTimeFormat('pt-BR', { ...NO_FUSO, day: 'numeric', month: 'long', year: 'numeric' }).formatRange(de, ate).replace(/\s?–\s?/, ' a ');
function mesesDesde(data, agora = new Date()) {
  return (agora.getFullYear() - data.getFullYear()) * 12 + agora.getMonth() - data.getMonth() - (agora.getDate() < data.getDate());
}
function idade(meses) {
  if (meses < 1) return 'há menos de um mês';
  const contar = (n, um, varios) => n > 0 && `${n} ${n === 1 ? um : varios}`;
  return `há ${[contar(Math.floor(meses / 12), 'ano', 'anos'), contar(meses % 12, 'mês', 'meses')].filter(Boolean).join(' e ')}`;
}

/** Toca a simulação em loop, só enquanto ela está na tela. */
function montarBancada() {
  const { CAPITULOS, DURACAO, quadro } = AnimacaoMedicao, area = $('.bancada .tela'), botao = $('.bancada .tocar');
  const passos = CAPITULOS.map((c) => el('button', { type: 'button', onclick: () => { t = c.ini + 0.001; desenhar(); } }, c.nome));
  $('.bancada .passos').append(...passos);
  let t = 0, tocando = !matchMedia('(prefers-reduced-motion: reduce)').matches, visivel = false, antes = null, mostrado = -1, marcado = false;
  const desenhar = () => {
    area.innerHTML = quadro(t);
    const i = CAPITULOS.findIndex((c) => t >= c.ini && t < c.fim);
    if (i === mostrado) return;
    mostrado = i;
    passos.forEach((p, j) => p.setAttribute('aria-pressed', String(i === j)));
    $('.bancada .explicacao').textContent = CAPITULOS[i].texto;
  };
  const passo = (agora) => {
    marcado = false;
    if (!tocando || !visivel) { antes = null; return; }
    // Trinta quadros por segundo bastam e poupam o processador de quem lê.
    if (antes === null || agora - antes >= 32) { if (antes !== null) t = (t + Math.min(0.1, (agora - antes) / 1000)) % DURACAO; antes = agora; desenhar(); }
    seguir();
  };
  const seguir = () => { if (!marcado && tocando && visivel) { marcado = true; requestAnimationFrame(passo); } };
  const rotular = () => { botao.textContent = tocando ? 'Pausar' : 'Tocar'; };
  botao.addEventListener('click', () => { tocando = !tocando; rotular(); seguir(); });
  new IntersectionObserver(([e]) => { visivel = e.isIntersecting; seguir(); }).observe(area);
  rotular();
  desenhar();
}
