// Ajudantes, formatos e o estado da página.
const $ = (seletor, raiz = document) => raiz.querySelector(seletor);
const $$ = (seletor, raiz = document) => [...raiz.querySelectorAll(seletor)];
const SVG = 'http://www.w3.org/2000/svg';

function criar(no, atributos, filhos) {
  for (const [nome, valor] of Object.entries(atributos || {})) {
    if (nome.startsWith('on')) no.addEventListener(nome.slice(2), valor);
    else if (valor != null && valor !== false) no.setAttribute(nome, valor === true ? '' : valor);
  }
  no.append(...filhos.flat(Infinity).filter((f) => f != null && f !== false));
  return no;
}
const el = (tag, atributos, ...filhos) => criar(document.createElement(tag), atributos, filhos);
const svg = (tag, atributos, ...filhos) => criar(document.createElementNS(SVG, tag), atributos, filhos);

/** A silhueta da peça de uma stack, na cor do texto. */
function peca(stack) {
  return svg('svg', { class: 'peca', viewBox: '18 0 64 100', 'aria-hidden': 'true' }, svg('path', { d: DESENHOS.pecas[stack].d, fill: 'currentColor', 'fill-rule': 'evenodd' }));
}

const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const curto = new Intl.NumberFormat('pt-BR', { maximumSignificantDigits: 3 });
const duasCasas = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const compacto = (v) => (v >= 10_000 ? `${curto.format(v / 1000)} mil` : inteiro.format(v));
const ms = (v) => (v >= 10_000 ? `${curto.format(v / 1000)} s` : `${(v < 10 ? duasCasas : curto).format(v)} ms`);
const mib = (v) => `${inteiro.format(v / 2 ** 20)} MiB`;
const mb = (v) => `${inteiro.format(v / 1e6)} MB`;
const porcento = (v) => `${inteiro.format(v * 100)}%`;
const nome = (stack) => DADOS.nomes[stack];
const corDa = (stack) => `var(--stack-${stack})`;

const mesEAno = (iso) => new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric', timeZone: 'America/Sao_Paulo' }).format(new Date(iso));

/** Duas stacks e um cenário. Fica no endereço, para o link abrir na mesma comparação. */
const estado = { a: null, b: null, cenario: 'S5' };
const ouvintes = [];
const aoMudar = (f) => ouvintes.push(f);

function mudar(novo) {
  const antes = { ...estado };
  Object.assign(estado, novo);
  // Escolher de um lado a stack que está no outro troca as duas.
  if (estado.a === estado.b) Object.assign(estado, novo.a ? { b: antes.a } : { a: antes.b });
  try {
    history.replaceState(null, '', `?${new URLSearchParams(estado)}${location.hash}`);
  } catch { /* aberto como arquivo local: segue sem mudar o endereço */ }
  avisarTodos(antes);
}

// Uma seção que falha não impede as outras de se atualizarem.
function avisarTodos(antes) {
  for (const f of ouvintes) {
    try { f(antes); } catch (erro) { console.error(erro); }
  }
}

function lerEndereco() {
  const pedido = new URLSearchParams(location.search);
  const valida = (s) => (DADOS.stacks.includes(s) ? s : null);
  const s5 = DADOS.capacidade.S5 || {};
  const ordem = [...DADOS.stacks].sort((x, y) => (s5[y]?.mediana || 0) - (s5[x]?.mediana || 0));
  estado.a = valida(pedido.get('a')) || ordem.find((s) => s !== pedido.get('b'));
  estado.b = [valida(pedido.get('b')), ...ordem].find((s) => s && s !== estado.a);
  if (DADOS.cenarios[pedido.get('cenario')]) estado.cenario = pedido.get('cenario');
}
