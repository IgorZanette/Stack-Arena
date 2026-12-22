// Movimento e destaque: as linhas andam até o lugar novo e a stack apontada acende na seção inteira.

/** Repinta uma lista de stacks: cada linha sai de onde estava e vai até a posição nova, como um lance. */
function comLance(raiz, pintar) {
  const fotografar = () => {
    const listas = $$('ul, tbody', raiz), { top } = raiz.getBoundingClientRect();
    return new Map($$('li[data-stack], tr[data-stack]', raiz).map((no) => {
      const barra = $('.trilho i', no);
      return [`${listas.indexOf(no.parentNode)} ${no.dataset.stack}`, { no, barra, topo: no.getBoundingClientRect().top - top, largura: barra?.getBoundingClientRect().width }];
    }));
  };
  const antes = fotografar(), focada = [...antes].find(([, { no }]) => no.contains(document.activeElement))?.[0];
  pintar();
  const depois = fotografar();
  // Repintar troca os botões; sem isto, quem usa o teclado voltaria ao começo da página.
  if (focada) $('button', depois.get(focada)?.no)?.focus({ preventScroll: true });
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const opcoes = { duration: 420, easing: 'cubic-bezier(.2, .7, .2, 1)' };
  for (const [chave, { no, barra, topo, largura }] of depois) {
    const velha = antes.get(chave);
    if (!velha) continue;
    if (Math.abs(velha.topo - topo) > 1) no.animate([{ transform: `translateY(${velha.topo - topo}px)` }, { transform: 'none' }], opcoes);
    if (!largura || !velha.largura || velha.largura === largura) continue;
    barra.animate([{ transform: `scaleX(${velha.largura / largura})` }, { transform: 'none' }], opcoes);
    // O traço das repetições espera a barra chegar.
    $('.trilho u', no)?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }], opcoes);
  }
}

/** Com o mouse ou o teclado numa stack, ela acende em todos os gráficos da seção e as outras recuam. */
function montarDestaque() {
  for (const secao of $$('#explorar, #limites, #custo, #experimentos, #final')) {
    let foco;
    const pintar = () => {
      secao.classList.toggle('com-foco', !!foco);
      for (const no of $$('[data-stack]', secao)) no.classList.toggle('acesa', no.dataset.stack === foco);
      if (secao.id === 'explorar') compararCom(foco || estado.a);
    };
    const acender = (stack) => { if (stack !== foco) { foco = stack; pintar(); } };
    const stackDe = (e) => e.target.closest('[data-stack]')?.dataset.stack;
    // O toque não tem "sair de cima": nele, só a escolha do confronto destaca.
    secao.addEventListener('pointerover', (e) => { if (e.pointerType !== 'touch') acender(stackDe(e)); });
    secao.addEventListener('pointerleave', () => acender());
    secao.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) acender(stackDe(e)); });
    secao.addEventListener('focusout', () => acender());
    aoMudar(pintar);
  }
}
