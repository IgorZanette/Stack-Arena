// A assinatura dos criadores: o cavalo gira, deita e mostra a gravação embaixo da base.
// São fotos da mesma peça, feitas por `make assinatura`. Elas ficam num arquivo à parte, que
// só é baixado quando alguém chega ao botão.
const PAUSA = 4500; // ms com a gravação à mostra
const ADIANTE = 14; // quadros abertos antes da hora

let pedidoDaAssinatura;
function baixarAssinatura() {
  pedidoDaAssinatura ||= new Promise((pronto, falhou) => {
    window.receberAssinatura = pronto;
    document.head.append(el('script', { src: 'assinatura-quadros.js', onerror: falhou }));
  });
  // Sem rede agora, o próximo toque tenta de novo.
  pedidoDaAssinatura.catch(() => { pedidoDaAssinatura = null; });
  return pedidoDaAssinatura;
}

const quadroDe = (webp) => createImageBitmap(new Blob([Uint8Array.from(atob(webp), (c) => c.charCodeAt(0))], { type: 'image/webp' }));
const suave = (t) => t ** 3 * (t * (t * 6 - 15) + 10);

/** A ordem dos quadros na ida: a volta em velocidade cheia é uma só, repetida três vezes. */
function ordemDaIda({ acelera, volta }, total) {
  const trecho = (de, ate) => Array.from({ length: ate - de }, (_, i) => de + i), giro = trecho(acelera, acelera + volta);
  return [...trecho(0, acelera), ...giro, ...giro, ...giro, ...trecho(acelera + volta, total)];
}

/** O palco cobre a foto da abertura e, na revelação, traz a peça para a frente. */
function montarPalco({ tela, heroi: [hx, hy, hw, hh], assinatura: [ax, ay, aw, ah, imagem] }) {
  const foto = $('.heroi'), canvas = el('canvas', { width: tela[0], height: tela[1] });
  const parada = el('img', { src: `data:image/webp;base64,${imagem}`, alt: '', style: `left:${ax * 100}%;top:${ay * 100}%;width:${aw * 100}%;height:${ah * 100}%` });
  const palco = el('div', { class: 'palco-da-assinatura', 'aria-hidden': 'true' }, canvas, parada);
  $('.abertura').append(palco);
  let frente = 0, destino;
  const medir = () => {
    const w = foto.offsetWidth / hw, h = foto.offsetHeight / hh, x = foto.offsetLeft - hx * w, y = foto.offsetTop - hy * h, { clientWidth: largura } = palco.parentNode;
    Object.assign(palco.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    // A base tem 78% da largura da peça deitada. Ela cresce até dar para ler, sem passar da tela.
    const base = aw * w * 0.78, sobra = 12, livre = innerHeight - $('.topo').offsetHeight - sobra * 2;
    const escala = Math.min(Math.min(432, largura * 0.8) / base, livre / (ah * h));
    const meio = [(ax + aw / 2) * w, (ay + ah / 2) * h], metade = (aw * w * escala) / 2, alto = (ah * h * escala) / 2;
    const cx = metade * 2 + sobra * 2 > largura ? largura / 2 : Math.min(largura - sobra - metade, Math.max(sobra + metade, x + meio[0]));
    const cy = Math.max(sobra + alto, Math.min(sobra + livre - alto, y + meio[1] - (escala - 1) * alto * 0.6));
    destino = { escala, x: cx - x - meio[0], y: cy - y - meio[1] };
    palco.style.transformOrigin = `${meio[0]}px ${meio[1]}px`;
    aproximar(frente);
  };
  const aproximar = (parte) => {
    frente = parte;
    palco.style.transform = `translate(${destino.x * parte}px, ${destino.y * parte}px) scale(${1 + (destino.escala - 1) * parte})`;
    palco.classList.toggle('na-frente', parte > 0);
  };
  medir();
  addEventListener('resize', medir);
  return { palco, parada, aproximar, contexto: canvas.getContext('2d'), tirar: () => { removeEventListener('resize', medir); palco.remove(); } };
}

/** Passa os quadros pelo relógio, a 60 por segundo, abrindo os próximos e soltando os já vistos. */
async function passar(ordem, { tela, quadros }, contexto, aCadaQuadro) {
  const abertos = new Map();
  const abrir = (de) => {
    const perto = new Set(ordem.slice(de, de + ADIANTE));
    for (const [q, aberto] of abertos) if (!perto.has(q)) { abertos.delete(q); aberto.then((b) => b.close()); }
    for (const q of perto) if (!abertos.has(q)) { const aberto = quadroDe(quadros[q][4]); abertos.set(q, aberto); aberto.then((b) => { aberto.imagem = b; }); }
  };
  abrir(0);
  await Promise.all(abertos.values());
  await new Promise((fim) => {
    let posicao = 0, antes;
    const passo = (agora) => {
      // Uma aba que ficou parada continua de onde estava, em vez de pular o movimento.
      posicao = Math.min(ordem.length - 1, posicao + Math.min(100, agora - (antes ?? agora)) * 0.06);
      antes = agora;
      const i = Math.round(posicao), q = ordem[i], imagem = abertos.get(q)?.imagem;
      if (imagem) {
        contexto.clearRect(0, 0, ...tela);
        contexto.drawImage(imagem, Math.round(quadros[q][0] * tela[0]), Math.round(quadros[q][1] * tela[1]));
        aCadaQuadro(q);
      }
      if (i === ordem.length - 1 && imagem) return fim();
      abrir(i);
      requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  });
  for (const aberto of abertos.values()) aberto.then((b) => b.close());
}

const esperar = (tempo) => new Promise((fim) => { setTimeout(fim, tempo); });
const mudarOpacidade = (no, de, para, duration) => no.animate({ opacity: [de, para] }, { duration, fill: 'forwards' }).finished;

async function revelar(dados) {
  const foto = $('.heroi'), { palco, parada, aproximar, contexto, tirar } = montarPalco(dados), aviso = $('.criadores [role=status]');
  const anunciar = () => { aviso.textContent = 'Forged by Igor Zanette and Marco Antônio Santolin, Stack Arena'; return esperar(PAUSA); };
  try {
    await parada.decode();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // Sem movimento: a foto dá lugar à gravação e volta.
      aproximar(1);
      parada.style.opacity = 1;
      await Promise.all([mudarOpacidade(palco, 0, 1, 500), mudarOpacidade(foto, 1, 0, 500)]);
      await anunciar();
      await Promise.all([mudarOpacidade(palco, 1, 0, 500), mudarOpacidade(foto, 0, 1, 500)]);
      return;
    }
    const { ritmo, quadros } = dados, ida = ordemDaIda(ritmo, quadros.length), fim = quadros.length - 1;
    // Ela só cresce depois de baixar a cabeça; antes disso a crina sairia por cima.
    const inicio = fim - ritmo.para * 0.42;
    const aCadaQuadro = (q) => { foto.style.visibility = 'hidden'; aproximar(suave(Math.max(0, (q - inicio) / (fim - inicio)))); };
    await passar(ida, dados, contexto, aCadaQuadro);
    await mudarOpacidade(parada, 0, 1, 180);
    await anunciar();
    // Os primeiros quadros da volta quase não se mexem: dá tempo de a foto nítida sair.
    mudarOpacidade(parada, 1, 0, 180);
    await passar([...ida].reverse(), dados, contexto, aCadaQuadro);
  } finally {
    foto.getAnimations().forEach((a) => a.cancel());
    foto.style.visibility = '';
    aviso.textContent = '';
    tirar();
  }
}

function montarAssinatura() {
  const botao = $('.criadores button');
  let ocupado = false;
  for (const chegada of ['pointerenter', 'focus']) botao.addEventListener(chegada, () => baixarAssinatura().catch(() => {}));
  botao.addEventListener('click', async () => {
    if (ocupado) return;
    ocupado = true;
    botao.setAttribute('aria-busy', 'true');
    try {
      const dados = await baixarAssinatura();
      botao.setAttribute('aria-disabled', 'true');
      botao.classList.add('visto');
      await revelar(dados);
    } catch { /* sem o arquivo dos quadros, a abertura fica como está */ } finally {
      ocupado = false;
      botao.removeAttribute('aria-busy');
      botao.removeAttribute('aria-disabled');
    }
  });
}
