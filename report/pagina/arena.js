// As sete casas da arena e o par escolhido.
// Todas as peças na mesma escala: a parte da altura da mais alta, o rei.
const ALTURA = Object.fromEntries(DADOS.stacks.map((s) => [s, DESENHOS.pecas[s].altura / Math.max(...Object.values(DESENHOS.pecas).map((p) => p.altura))]));

function montarArena() {
  $('.casas').replaceChildren(...DADOS.stacks.map((s, i) => el('button', { class: 'casa', type: 'button', 'data-stack': s, 'aria-pressed': 'false', onclick: () => escolher(s) },
    el('span', { class: 'coordenada', 'aria-hidden': 'true' }, `${'abcdefgh'[i]}1`),
    el('span', { class: 'lado' }),
    el('span', { class: 'palco' }, el('img', { src: DESENHOS.pecas[s].imagem, alt: '', style: `--altura: ${ALTURA[s]}` })),
    el('span', {}, el('strong', {}, nome(s)), el('span', { class: 'com' }, DADOS.info[s].bibliotecas)))));
  for (const seletor of $$('.seletor')) {
    seletor.append(...DADOS.stacks.map((s) => el('option', { value: s }, nome(s))));
    seletor.addEventListener('change', () => mudar({ [seletor.dataset.lado]: seletor.value }));
  }
  $('.trocar').addEventListener('click', () => mudar({ a: estado.b, b: estado.a }));
  aoMudar(pintarArena);
}

/** Entra no lado que está há mais tempo sem mudar. */
let proximo = 'a';
function escolher(stack) {
  if (stack === estado.a || stack === estado.b) return;
  const lado = proximo;
  proximo = lado === 'a' ? 'b' : 'a';
  mudar({ [lado]: stack });
  mover(stack, lado);
}

/** A peça sai da casa e vai até a ficha do seu lado. */
function mover(stack, lado) {
  const origem = $(`.casa[data-stack=${stack}] img`), destino = $(`.ficha.${lado} .retrato`);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !origem || !destino) return;
  const de = origem.getBoundingClientRect(), para = destino.getBoundingClientRect();
  if (de.bottom < 0 || para.top > innerHeight) return;
  const voo = el('img', { class: 'voando', src: origem.src, alt: '', style: `left:${de.left}px;top:${de.top}px;height:${de.height}px` });
  document.body.append(voo);
  destino.style.opacity = 0;
  const x = para.left + para.width / 2 - de.left - de.width / 2, y = para.top + para.height / 2 - de.top - de.height / 2, escala = para.height / de.height;
  voo.animate([{ transform: 'none' }, { transform: `translate(${x * 0.35}px, ${y * 0.35 - 40}px) scale(${(1 + escala) / 2})`, offset: 0.4 }, { transform: `translate(${x}px, ${y}px) scale(${escala})` }], { duration: 520, easing: 'cubic-bezier(.4, 0, .2, 1)' })
    .finished.finally(() => { voo.remove(); destino.style.opacity = ''; });
}

function pintarArena() {
  for (const no of $$('.casa, .posto')) {
    const lado = ['a', 'b'].find((l) => estado[l] === no.dataset.stack);
    no.classList.toggle('a', lado === 'a');
    no.classList.toggle('b', lado === 'b');
    if (!no.matches('.casa')) continue;
    no.setAttribute('aria-pressed', String(!!lado));
    $('.lado', no).textContent = lado ? `Lado ${lado.toUpperCase()}` : '';
  }
  for (const seletor of $$('.seletor')) seletor.value = seletor.dataset.stack = estado[seletor.dataset.lado];
}
