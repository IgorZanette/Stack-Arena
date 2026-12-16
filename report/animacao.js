// Simulação animada de como a medição funciona, para o site.
//
// Cada quadro é desenhado a partir do tempo t, em segundos, sem estado: o mesmo t
// dá sempre o mesmo desenho. Assim dá para pausar, pular de passo e tirar prints.
// As cores vêm das variáveis CSS do site (--stack-*, --anim-*, --accent...), nos
// temas claro e escuro. Os números são inventados, e o próprio desenho avisa isso.

const AnimacaoMedicao = (() => {
  // --- Roteiro -------------------------------------------------------------------

  const STACKS = [
    ['go', 'Go'], ['rust', 'Rust'], ['zig', 'Zig'], ['java', 'Java'], ['node', 'Node.js'], ['bun', 'Bun'], ['python', 'Python'],
  ];
  const NOME = Object.fromEntries(STACKS);
  const CURTO = { go: 'Go', rust: 'Rs', zig: 'Zg', java: 'Jv', node: 'Nd', bun: 'Bn', python: 'Py' };
  // Números inventados, só para o desenho ter forma.
  const CAPACIDADE = { rust: 33000, go: 27700, zig: 23600, bun: 20200, java: 18400, node: 14400, python: 5850 };
  const CPU_US = { rust: 61, go: 75, zig: 84, bun: 99, java: 111, node: 138, python: 340 };
  const P99_COMUM = { rust: 2.1, go: 2.1, zig: 2.2, bun: 2.3, java: 2.3, node: 2.6, python: 10.3 };
  const PARTIDA_MS = { go: 87, rust: 89, zig: 91, bun: 175, node: 454, python: 890, java: 2349 };
  const TAXA_COMUM = Math.round(CAPACIDADE.python * 0.7);
  const CAP_BUSCA = 26500;

  // Busca: dobra até reprovar, depois divide o intervalo ao meio. Perto do SLO, confirma.
  const PASSOS_DA_BUSCA = [
    [2000, 'ok'], [4000, 'ok'], [8000, 'ok'], [16000, 'ok'], [32000, 'longe'],
    [24000, 'ok'], [28000, 'perto'], [26000, 'ok'], [27000, 'perto'],
  ];

  const CAPITULOS = [
    { nome: 'Preparação', ini: 0, fim: 12, texto: 'Antes de cada medida, o runner restaura o banco a partir de um modelo pronto e sobe a API do zero, nos núcleos dela. Ela abre as 20 conexões com o PostgreSQL antes de responder ao /health.' },
    { nome: 'Busca da capacidade', ini: 12, fim: 47, texto: 'O k6 aplica degraus em taxa constante; cada um aquece e depois mede 15 s. Dentro do SLO, a taxa dobra; fora, o intervalo é dividido ao meio até sobrar menos de 5%. Cada stack faz 3 buscas.' },
    { nome: 'Rodadas na mesma taxa', ini: 47, fim: 71, texto: 'Todas recebem 70% da capacidade da mais lenta do grupo, para comparar latência, CPU e memória com o mesmo trabalho. São 3 rodadas, e quem começa muda a cada uma.' },
    { nome: 'Conferência', ini: 71, fim: 79, texto: 'Depois das rodadas com escrita, o saldo de cada conta tem que bater com a soma das transações, sem passar do limite. Quem errar é desclassificada no cenário.' },
    { nome: 'Sobrecarga', ini: 79, fim: 96, texto: 'A carga sobe a 150% da capacidade da stack por 60 s e volta a 50%. Mede-se quanto ela ainda entrega e em quanto tempo volta ao SLO, em janelas de 5 s.' },
    { nome: 'Partida', ini: 96, fim: 106, texto: 'Sem carga: do início do processo até a primeira resposta do /health, com as conexões abertas. Depois, a memória parada e o tamanho da imagem.' },
    { nome: 'Resultados', ini: 106, fim: 115, texto: 'Cada medida vira um JSON bruto em results/, com o commit, a máquina e as imagens. O site é gerado a partir desses arquivos.' },
  ];
  const DURACAO = 115;

  // Tempo de cada degrau: aquecer, medir (duas vezes perto do SLO) e mostrar o veredito.
  const DEGRAUS = (() => {
    let ini = CAPITULOS[1].ini + 0.4;
    return PASSOS_DA_BUSCA.map(([taxa, resultado]) => {
      const repete = resultado === 'perto';
      const d = { taxa, resultado, repete, ini, aquece: 1.0, mede: 1.5, veredito: 0.7 };
      d.fim = ini + d.aquece + d.mede * (repete ? 2 : 1) + d.veredito;
      ini = d.fim;
      return d;
    });
  })();
  const FIM_DA_BUSCA = DEGRAUS[DEGRAUS.length - 1].fim;

  const alternar = (repeticao) => {
    const ids = STACKS.map(([s]) => s);
    const k = repeticao % ids.length;
    return [...ids.slice(k), ...ids.slice(0, k)];
  };

  // Rodadas: a primeira passo a passo, as outras duas mais depressa.
  const RODADAS = (() => {
    let ini = CAPITULOS[2].ini + 4;
    const vagas = [];
    for (let rodada = 1; rodada <= 3; rodada++) {
      const duracao = rodada === 1 ? 1.9 : 0.45;
      alternar(rodada - 1).forEach((stack, posicao) => {
        vagas.push({ rodada, posicao, stack, ini, fim: ini + duracao });
        ini += duracao;
      });
    }
    vagas[vagas.length - 1].fim = CAPITULOS[2].fim;
    return vagas;
  })();

  const COR = {
    texto: 'var(--text-primary)', fraco: 'var(--text-secondary)', terceiro: 'var(--text-tertiary)',
    grade: 'var(--grid)', eixo: 'var(--axis)', cartao: 'var(--surface-1)', cartao2: 'var(--surface-2)', cartao3: 'var(--surface-3)',
    fundo: 'var(--anim-fundo)', borda: 'var(--anim-borda)', destaque: 'var(--accent)', marca: 'var(--brand)',
    req: 'var(--anim-req)', resp: 'var(--anim-resp)', token: 'var(--anim-token)', metrica: 'var(--anim-metrica)',
    controle: 'var(--anim-controle)', ok: 'var(--anim-ok)', erro: 'var(--anim-erro)', aviso: 'var(--warning)',
    stack: (s) => `var(--stack-${s})`,
  };
  // As do site: IBM Plex Sans nos títulos e textos, IBM Plex Mono nos números.
  const FONTE = {
    marca: "'IBM Plex Sans', system-ui, sans-serif",
    texto: "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', sans-serif",
    mono: "'IBM Plex Mono', ui-monospace, Consolas, monospace",
  };

  // --- Utilidades ------------------------------------------------------------------

  const limitar = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const suave = (x) => { x = limitar(x); return x * x * (3 - 2 * x); };
  const entre = (t, a, b) => suave((t - a) / (b - a));
  const ruido = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const fmt = (n) => Math.round(n).toLocaleString('pt-BR');
  const dec = (n, c = 1) => n.toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
  const ms = (v) => (v >= 1000 ? `${dec(v / 1000)} s` : `${dec(v)} ms`);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

  function txt(x, y, conteudo, { tam = 13, cor = COR.texto, peso = 400, ancora = 'start', fonte = 'texto', opac = 1, espaco = 0 } = {}) {
    const pre = fonte === 'mono' ? 'white-space:pre;' : '';
    const letra = espaco ? ` letter-spacing="${espaco}"` : '';
    return `<text x="${x}" y="${y}" font-size="${tam}" font-weight="${peso}" text-anchor="${ancora}" font-family="${FONTE[fonte]}"${letra} style="${pre}fill:${cor}" opacity="${opac}">${esc(conteudo)}</text>`;
  }
  const ret = (x, y, w, h, { rx = 10, fill = COR.cartao, stroke = COR.borda, sw = 1, opac = 1, tracejado = '' } = {}) =>
    `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${Math.max(0, h)}" rx="${rx}" style="fill:${fill};stroke:${stroke}" stroke-width="${sw}" opacity="${opac}" ${tracejado ? `stroke-dasharray="${tracejado}"` : ''}/>`;
  const linha = (x1, y1, x2, y2, { cor = COR.eixo, sw = 1, tracejado = '', opac = 1 } = {}) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" style="stroke:${cor}" stroke-width="${sw}" opacity="${opac}" stroke-linecap="round" ${tracejado ? `stroke-dasharray="${tracejado}"` : ''}/>`;
  const circ = (x, y, r, cor, opac = 1) => `<circle cx="${x}" cy="${y}" r="${r}" style="fill:${cor}" opacity="${opac}"/>`;
  const caminho = (d, { cor = COR.texto, sw = 2, fill = 'none', opac = 1, tracejado = '' } = {}) =>
    `<path d="${d}" style="fill:${fill};stroke:${cor}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${opac}" ${tracejado ? `stroke-dasharray="${tracejado}"` : ''}/>`;
  const poli = (pontos, cor, sw = 2) => (pontos.length < 2 ? '' :
    `<polyline points="${pontos.map((p) => p.join(',')).join(' ')}" fill="none" style="stroke:${cor}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`);

  function quebrar(texto, largura) {
    const linhas = [''];
    for (const palavra of texto.split(' ')) {
      const atual = linhas[linhas.length - 1];
      if (atual && (atual + ' ' + palavra).length > largura) linhas.push(palavra);
      else linhas[linhas.length - 1] = atual ? `${atual} ${palavra}` : palavra;
    }
    return linhas;
  }

  /** Selo da stack: a cor dela com as letras. */
  function selo(x, y, stack, tam = 22) {
    return ret(x, y, tam * 1.25, tam, { rx: tam * 0.3, fill: COR.stack(stack), stroke: 'none' }) +
      txt(x + tam * 0.625, y + tam * 0.68, CURTO[stack], { tam: tam * 0.42, peso: 600, fonte: 'mono', ancora: 'middle', cor: 'var(--selo-texto)' });
  }

  /** Ícones de linha, 20×20, desenhados a partir de (x, y). */
  const ICONES = {
    terminal: 'M3 5h14v10H3zM6 9l2 2-2 2M10 13h4',
    raio: 'M11 2 4 11h5l-1 7 7-9h-5z',
    servidor: 'M3 4h14v5H3zM3 11h14v5H3zM6 6.5h.01M6 13.5h.01',
    banco: 'M3 5c0-1.4 3.1-2.5 7-2.5s7 1.1 7 2.5-3.1 2.5-7 2.5S3 6.4 3 5zM3 5v10c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V5M3 10c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5',
    faisca: 'M10 2v4M10 14v4M2 10h4M14 10h4M4.5 4.5l2.5 2.5M13 13l2.5 2.5M15.5 4.5 13 7M7 13l-2.5 2.5',
    grafico: 'M3 17h14M5 14l3-4 3 2 4-6',
  };
  const icone = (nome, x, y, cor) => `<g transform="translate(${x} ${y})">${caminho(ICONES[nome], { cor, sw: 1.7 })}</g>`;

  function cartao(x, y, w, h, { titulo, sub, icone: nomeIcone, ativo = 0, cor = COR.req, tamTitulo = 14.5 }) {
    let s = '';
    if (ativo > 0) s += ret(x - 5, y - 5, w + 10, h + 10, { rx: 18, fill: 'none', stroke: cor, sw: 6, opac: 0.22 * ativo });
    s += ret(x, y, w, h, { rx: 14, fill: COR.cartao, stroke: ativo > 0 ? cor : COR.borda, sw: ativo > 0 ? 1.8 : 1 });
    if (nomeIcone) {
      s += ret(x + 12, y + 12, 30, 30, { rx: 9, fill: COR.cartao3, stroke: 'none' });
      s += icone(nomeIcone, x + 17, y + 17, ativo > 0 ? cor : COR.fraco);
    }
    const tx = nomeIcone ? x + 52 : x + 14;
    s += txt(tx, y + 26, titulo, { tam: tamTitulo, peso: 700, fonte: 'marca' });
    if (sub) s += txt(tx, y + 42, sub, { tam: 11.5, cor: COR.fraco });
    return s;
  }

  /** Partículas em fila, com densidade proporcional à taxa: cada vaga aparece ou não. */
  function fila(t, [x1, y1], [x2, y2], densidade, { cor = COR.req, vel = 0.8, vagas = 12, r = 3.4, erro = 0, semente = 0 } = {}) {
    let s = '';
    for (let k = 0; k < vagas; k++) {
      const posicao = t * vel + k / vagas;
      const volta = Math.floor(posicao);
      const f = posicao - volta;
      if (ruido(k * 31 + volta * 7 + semente) > densidade) continue;
      const x = x1 + (x2 - x1) * f;
      const y = y1 + (y2 - y1) * f;
      const falha = ruido(k * 17 + volta * 3 + semente + 5) < erro;
      const opac = Math.min(1, f * 8, (1 - f) * 8);
      s += circ(x, y, r, falha ? COR.erro : cor, opac);
    }
    return s;
  }

  // --- O que acontece em cada instante ---------------------------------------------

  function p99Busca(taxa) {
    const uso = taxa / CAP_BUSCA;
    return uso <= 1 ? 1.8 + 30 * uso ** 8 : 120 + (uso - 1) * 3000;
  }

  function degrauEm(t) {
    const i = DEGRAUS.findIndex((d) => t >= d.ini && t < d.fim);
    if (i < 0) return null;
    const d = DEGRAUS[i];
    const dentro = t - d.ini;
    const medindoAte = d.aquece + d.mede * (d.repete ? 2 : 1);
    let fase;
    if (dentro < d.aquece) fase = 'aquecendo';
    else if (dentro < medindoAte) fase = 'medindo';
    else fase = 'veredito';
    const medida = fase === 'medindo' ? (d.repete && dentro >= d.aquece + d.mede ? 2 : 1) : 0;
    const progressoMedida = fase === 'medindo' ? ((dentro - d.aquece) % d.mede) / d.mede : 0;
    return { i, d, fase, dentro, medida, progressoMedida };
  }

  /** Quantos degraus já têm veredito no instante t. */
  function decididosEm(t) {
    if (t < DEGRAUS[0].ini) return 0;
    const g = degrauEm(t);
    return g ? g.i + (g.fase === 'veredito' ? 1 : 0) : DEGRAUS.length;
  }

  /** O intervalo onde a capacidade está, depois dos degraus já decididos. */
  function intervalo(ate) {
    let baixo = 0;
    let alto = null;
    for (const d of DEGRAUS.slice(0, ate)) {
      if (d.resultado === 'ok') baixo = Math.max(baixo, d.taxa);
      else alto = alto == null ? d.taxa : Math.min(alto, d.taxa);
    }
    return { baixo, alto };
  }

  function rodadaAtual(t) {
    const vaga = RODADAS.find((v) => t >= v.ini && t < v.fim);
    return vaga ? { ...vaga, dentro: (t - vaga.ini) / (vaga.fim - vaga.ini) } : null;
  }

  /** S8 em 180 s simulados, comprimidos no capítulo depois de 1 s de abertura. */
  function segundoDaSaturacao(t) {
    const c = CAPITULOS[4];
    return limitar((t - c.ini - 1) / (c.fim - c.ini - 2.5)) * 180;
  }

  function saturacaoEm(s) {
    const cap = CAP_BUSCA;
    const oferecida = s < 60 ? cap * 0.5 : s < 120 ? cap * 1.5 : cap * 0.5;
    const util = s < 60 ? oferecida : s < 120 ? cap * (0.97 - 0.12 * suave((s - 60) / 20)) : oferecida * (s < 130 ? 0.9 : 1);
    const fila = s < 60 ? 0 : s < 120 ? suave((s - 60) / 15) : Math.max(0, 1 - (s - 120) / 10);
    const p99 = s < 60 ? 3 : s < 120 ? 3 + 4997 * fila : s < 130 ? 3 + 1500 * fila : 3.2;
    const erros = s < 60 ? 0 : s < 120 ? 0.09 * fila : s < 130 ? 0.03 * fila : 0;
    const fase = s < 60 ? 'aquecendo a 50%' : s < 120 ? 'sobrecarga a 150%' : 'recuperação a 50%';
    return { oferecida, util, p99, erros, fase, fila };
  }

  function estado(t) {
    const capitulo = CAPITULOS.findIndex((c) => t >= c.ini && t < c.fim);
    const c = CAPITULOS[capitulo];
    const e = {
      capitulo, stack: 'go', taxa: 0, p99: null, erros: 0, cpuApi: 0, cpuPg: 0, cpuK6: 0,
      fase: '', api: 'no ar', conexoes: 20, fila: 0, banco: '', cronometro: null, narracao: '',
    };
    const local = t - c.ini;
    if (capitulo === 0) {
      e.api = local < 4 ? 'parada' : local < 8 ? 'subindo' : 'no ar';
      e.conexoes = local < 6 ? 0 : Math.min(20, Math.floor((local - 6) / 1.6 * 20));
      e.banco = local < 4 ? 'restaurando' : '';
      e.narracao = local < 4
        ? 'O banco volta ao estado inicial: 100 mil contas, copiadas de um modelo pronto. Toda medida começa dos mesmos dados.'
        : local < 8
          ? 'A API sobe num container novo, presa a 2 núcleos e 1 GB. Nenhum cache sobra da medida anterior.'
          : local < 10
            ? 'Ela abre as 20 conexões com o PostgreSQL antes de atender, para não abrir nenhuma no meio da medida.'
            : 'O /health respondeu: a API está pronta. Só agora o k6 entra em cena.';
    } else if (capitulo === 1) {
      const g = degrauEm(t);
      if (g) {
        const { d, fase } = g;
        e.fase = fase;
        e.taxa = fase === 'aquecendo' ? d.taxa * suave(g.dentro / d.aquece) : fase === 'medindo' ? d.taxa : d.taxa * (1 - suave((g.dentro - d.aquece - d.mede * (d.repete ? 2 : 1)) / 0.3));
        e.p99 = fase === 'aquecendo' ? null : p99Busca(d.taxa) * (1 + 0.04 * Math.sin(t * 9));
        e.erros = fase === 'aquecendo' ? 0 : d.resultado === 'longe' ? 0.12 : d.resultado === 'perto' ? 0.004 : 0;
        e.cronometro = fase === 'medindo' ? g.progressoMedida * 15 : fase === 'aquecendo' ? (g.dentro / d.aquece) * (g.i === 0 ? 30 : 10) : null;
        const taxa = fmt(d.taxa);
        if (fase === 'aquecendo') {
          e.narracao = g.i === 0
            ? `Degrau 1: o k6 sobe a carga até ${taxa} req/s. Os primeiros 30 s só aquecem a API (e o JIT, nas que têm); essa parte não conta.`
            : `Degrau ${g.i + 1}: rampa até ${taxa} req/s e 10 s de aquecimento, fora da medida.`;
        } else if (fase === 'medindo') {
          e.narracao = d.repete && g.medida === 2
            ? `Ficou perto do limite: o runner mede ${taxa} req/s de novo antes de decidir. Um acaso não reprova ninguém.`
            : `Agora vale: 15 s medindo a ${taxa} req/s. As requisições chegam no ritmo do relógio, mesmo que a API atrase.`;
        } else {
          const p = ms(p99Busca(d.taxa));
          e.narracao = d.resultado === 'ok'
            ? `p99 de ${p} e nenhum erro: dentro do SLO. ${g.i < 4 ? 'A próxima taxa é o dobro.' : 'O intervalo fica entre esta taxa e a última que reprovou.'}`
            : d.resultado === 'longe'
              ? `p99 de ${p}, muito acima dos 100 ms: reprovado na hora, sem repetir. Agora a busca divide o intervalo ao meio.`
              : `Reprovado nas duas medidas (p99 de ${p}). A capacidade está abaixo de ${taxa} req/s.`;
        }
      } else if (t < DEGRAUS[0].ini) {
        e.narracao = 'Começa a busca 1 de 3 da capacidade de Go no cenário S5.';
      } else {
        e.narracao = 'O intervalo ficou menor que 5%: a capacidade desta busca é 26.000 req/s. As buscas 2 e 3 partem daí, e vale a mediana das três.';
      }
      e.cpuApi = Math.min(1.97, (2 * e.taxa) / CAP_BUSCA * 0.93);
      e.cpuPg = Math.min(0.72, (0.55 * e.taxa) / CAP_BUSCA);
      e.cpuK6 = (0.48 * e.taxa) / 32000;
    } else if (capitulo === 2) {
      const r = rodadaAtual(t);
      if (r) {
        e.stack = r.stack;
        const novo = r.dentro < 0.14;
        e.api = novo ? 'subindo' : 'no ar';
        e.conexoes = novo ? 0 : 20;
        const dentro = (r.dentro - 0.14) / 0.86;
        e.taxa = novo ? 0 : TAXA_COMUM * suave(dentro / 0.4);
        e.fase = novo ? '' : dentro < 0.45 ? 'aquecendo' : 'medindo';
        e.cronometro = e.fase === 'medindo' ? ((dentro - 0.45) / 0.55) * 60 : e.fase === 'aquecendo' ? (dentro / 0.45) * 60 : null;
        e.p99 = e.fase === 'medindo' ? P99_COMUM[r.stack] * (1 + 0.05 * Math.sin(t * 8)) : null;
        e.cpuApi = (CPU_US[r.stack] * e.taxa) / 1e6;
        e.cpuPg = 0.1 * e.taxa / TAXA_COMUM;
        e.cpuK6 = 0.06 * e.taxa / TAXA_COMUM;
        if (r.rodada > 1) {
          e.narracao = `Rodada ${r.rodada} de 3: tudo de novo, agora começando por ${NOME[alternar(r.rodada - 1)[0]]}. Vale a mediana das três.`;
        } else {
          e.narracao = novo
            ? `Rodada 1 de 3 · ${NOME[r.stack]}: banco restaurado e API nova, como na preparação.`
            : `Rodada 1 de 3 · ${NOME[r.stack]} a ${fmt(TAXA_COMUM)} req/s: 60 s aquecendo e 60 s medindo latência, CPU e memória (aqui, acelerado).`;
        }
      } else {
        e.api = 'parada';
        e.narracao = `Com as capacidades medidas, sai a taxa comum: 70% da mais lenta do grupo. Todas recebem o mesmo trabalho, ${fmt(TAXA_COMUM)} req/s, e nenhuma está no limite.`;
      }
    } else if (capitulo === 3) {
      e.api = 'parada';
      e.banco = 'conferindo';
      e.narracao = local < 4.5
        ? 'Com a API parada, o runner confere no banco cada conta: o saldo tem que ser a soma exata das transações gravadas.'
        : 'Tudo bateu e nenhum saldo passou do limite. Uma stack rápida que perdesse uma transação seria desclassificada aqui.';
    } else if (capitulo === 4) {
      const s = segundoDaSaturacao(t);
      const m = saturacaoEm(s);
      e.taxa = local < 1 ? 0 : m.oferecida;
      e.erros = m.erros;
      e.p99 = local < 1 ? null : m.p99;
      e.fase = local < 1 ? '' : m.fase;
      e.fila = m.fila;
      e.cronometro = local < 1 ? null : s;
      e.cpuApi = Math.min(1.98, 2 * e.taxa / CAP_BUSCA * 0.93);
      e.cpuPg = Math.min(0.75, 0.55 * Math.min(e.taxa, CAP_BUSCA) / CAP_BUSCA);
      e.cpuK6 = 0.48 * e.taxa / 32000;
      e.narracao = s < 60
        ? `Primeiro, 60 s a 50% da capacidade (${fmt(CAP_BUSCA * 0.5)} req/s): a API trabalha folgada.`
        : s < 120
          ? `Sobrecarga: ${fmt(CAP_BUSCA * 1.5)} req/s, 150% do que ela aguenta. A fila cresce, o p99 vai a segundos, e o k6 desiste de quem espera mais de 5 s.`
          : s < 135
            ? 'A carga volta a 50%. Agora a pergunta é quanto tempo a API leva para esvaziar a fila e voltar ao SLO.'
            : 'Voltou ao SLO em 10 s. Quem não voltar em 60 s fica marcado no gráfico; quem cair, também.';
    } else if (capitulo === 5) {
      e.api = local < 1.2 ? 'parada' : local < 4 ? 'subindo' : 'no ar';
      e.conexoes = local < 2.6 ? 0 : Math.min(20, Math.floor((local - 2.6) / 1.2 * 20));
      e.cronometro = local < 1.2 ? 0 : Math.min(PARTIDA_MS.go, ((local - 1.2) / 2.8) * PARTIDA_MS.go);
      e.narracao = local < 4
        ? 'Sem carga nenhuma: o cronômetro começa quando o Docker inicia o processo e para na primeira resposta do /health.'
        : local < 7
          ? 'Go respondeu em 87 ms, com as 20 conexões abertas. Java, com a JVM e o Spring, passa de 2 s.'
          : 'Depois, a memória com a API parada e o tamanho da imagem: o que pesa em serverless e em autoscaling.';
    } else {
      e.api = 'parada';
      e.narracao = local < 4.5
        ? 'Tudo vira arquivo: cada degrau, cada rodada e cada partida, com o commit e a máquina. Nada é editado à mão.'
        : 'O site lê esses arquivos e desenha os gráficos. Os dados brutos ficam públicos para quem quiser conferir.';
    }
    return e;
  }

  // --- Terminal do runner ------------------------------------------------------------

  const LOG = (() => {
    const linhas = [];
    const em = (t, texto, tipo = '') => linhas.push({ t, texto, tipo });
    const c = CAPITULOS;
    em(c[0].ini + 0.3, '$ make medir STACKS=go CENARIOS=S5', 'comando');
    em(c[0].ini + 1.2, 'restaurando o banco a partir do modelo…');
    em(c[0].ini + 3.6, 'banco pronto: 100.000 contas', 'ok');
    em(c[0].ini + 4.4, 'subindo api-go · núcleos 2 e 4 · 1 GB');
    em(c[0].ini + 8.2, 'api-go: 20 conexões abertas', 'ok');
    em(c[0].ini + 10, 'GET /health → 200', 'ok');
    em(c[1].ini + 0.2, 'go S5: busca 1 de 3', 'titulo');
    DEGRAUS.forEach((d, i) => {
      em(d.ini + 0.1, `  degrau ${i + 1}: ${fmt(d.taxa)} req/s · aquecendo`);
      const fim = d.ini + d.aquece + d.mede * (d.repete ? 2 : 1);
      const p = ms(p99Busca(d.taxa));
      if (d.resultado === 'ok') em(fim, `    p99 ${p} · erros 0% → dentro do SLO`, 'ok');
      else if (d.resultado === 'longe') em(fim, `    p99 ${p} · erros 12% → longe do SLO, não repete`, 'erro');
      else {
        em(d.ini + d.aquece + d.mede, `    p99 ${p} · perto do SLO → repetindo`, 'aviso');
        em(fim, `    p99 ${p} de novo → fora do SLO`, 'erro');
      }
    });
    em(FIM_DA_BUSCA + 0.2, '  capacidade: 26.000 req/s', 'titulo');
    em(c[2].ini + 0.4, `S5: taxa comum ${fmt(TAXA_COMUM)} req/s (70% de Python)`, 'titulo');
    for (const v of RODADAS.filter((r) => r.rodada === 1)) {
      em(v.fim - 0.05, `  ${v.stack} rodada 1: ${fmt(TAXA_COMUM)} req/s  p99 ${dec(P99_COMUM[v.stack], 2)} ms  perdidas 0`);
    }
    for (const rodada of [2, 3]) {
      const ultima = RODADAS.filter((r) => r.rodada === rodada).pop();
      em(Math.min(ultima.fim, c[2].fim) - 0.05, `  rodada ${rodada}: 7 stacks medidas, começando por ${alternar(rodada - 1)[0]}`, 'ok');
    }
    em(c[3].ini + 0.4, 'conferindo saldos e limites de 100.000 contas…');
    em(c[3].ini + 4.4, 'saldo = soma das transações em todas', 'ok');
    em(c[3].ini + 5.4, 'nenhum saldo abaixo do limite', 'ok');
    const sat = (s) => c[4].ini + 1 + (s / 180) * (c[4].fim - c[4].ini - 2.5);
    em(c[4].ini + 0.3, 'go S8: 50% → 150% → 50% da capacidade', 'titulo');
    em(sat(1), `  aquece a ${fmt(CAP_BUSCA * 0.5)} req/s`);
    em(sat(60), `  sobrecarga: ${fmt(CAP_BUSCA * 1.5)} req/s por 60 s`, 'aviso');
    em(sat(100), '    p99 5,0 s · 9% de falhas (desistência em 5 s)', 'erro');
    em(sat(120), `  volta a ${fmt(CAP_BUSCA * 0.5)} req/s`);
    em(sat(125), '    janela 1: fora do SLO', 'erro');
    em(sat(130), '    janela 2: fora do SLO', 'erro');
    em(sat(135), '    janela 3: dentro → voltou em 10 s', 'ok');
    em(c[5].ini + 0.3, 'go S7: partida 1 de 3', 'titulo');
    em(c[5].ini + 1.2, '  docker start api-go');
    em(c[5].ini + 3.9, '  1ª resposta do /health em 87 ms', 'ok');
    em(c[5].ini + 6.5, '  memória parada após 10 s: 9 MiB');
    em(c[5].ini + 7.5, '  imagem: 18 MB');
    em(c[6].ini + 0.3, 'gravado results/2027-01-10/go/S5/busca-1.json');
    em(c[6].ini + 1.4, 'gravado …/S5/rodadas-4095/rodada-3.json');
    em(c[6].ini + 2.5, 'gravado …/S5/resumo.json · mediana e dispersão');
    em(c[6].ini + 4.4, '$ make site PASTA=2027-01-10', 'comando');
    em(c[6].ini + 5.6, 'site em report/site/index.html', 'ok');
    return linhas.sort((a, b) => a.t - b.t);
  })();

  function terminal(t, x, y, w, h) {
    let s = ret(x, y, w, h, { rx: 14, fill: COR.cartao, stroke: COR.borda });
    s += `<path d="M${x} ${y + 30}h${w}" style="stroke:${COR.borda}" stroke-width="1"/>`;
    for (const [i, cor] of [[0, COR.erro], [1, COR.aviso], [2, COR.ok]]) s += circ(x + 18 + i * 15, y + 15, 4.5, cor, 0.8);
    s += txt(x + 70, y + 19.5, 'runner · medir.py', { tam: 11, cor: COR.terceiro, fonte: 'mono' });
    s += txt(x + w - 14, y + 19.5, 'log', { tam: 11, cor: COR.terceiro, fonte: 'mono', ancora: 'end' });
    const visiveis = LOG.filter((l) => l.t <= t).slice(-7);
    const altura = 20;
    visiveis.forEach((l, i) => {
      const novo = i === visiveis.length - 1;
      const digitado = novo ? Math.floor(limitar((t - l.t) / 0.5) * l.texto.length) : l.texto.length;
      const cor = { ok: COR.ok, erro: COR.erro, aviso: COR.aviso, titulo: COR.destaque, comando: COR.marca }[l.tipo] || COR.fraco;
      const marca = { ok: '✓ ', erro: '✗ ', aviso: '! ' }[l.tipo] || '';
      const texto = (marca + l.texto).slice(0, digitado + marca.length);
      s += txt(x + 16, y + 52 + i * altura, texto, { tam: 12, cor, fonte: 'mono', opac: novo ? 1 : 0.5 + 0.5 * (i / visiveis.length) });
      if (novo && Math.floor(t * 2) % 2 === 0) s += ret(x + 18 + texto.length * 7.2, y + 41 + i * altura, 7, 14, { rx: 1, fill: COR.destaque, stroke: 'none', opac: 0.8 });
    });
    return s;
  }

  // --- Diagrama ------------------------------------------------------------------------

  function diagrama(t, e) {
    let s = '';
    const cap = e.capitulo;
    const densidade = e.taxa > 0 ? limitar(e.taxa / 30000) * 0.85 + 0.15 : 0;
    const local = t - CAPITULOS[cap].ini;

    // Controle do runner: tracejado, aceso quando ele age.
    const naBase = (cap === 0 && local < 4) || cap === 3;
    const naApi = (cap === 0 && local >= 4 && local < 8) || (cap === 2 && e.api === 'subindo') || (cap === 5 && local < 4);
    const noK6 = (cap === 1 || cap === 2 || cap === 4) && e.taxa > 0;
    const controle = (d, ativo) => caminho(d, { cor: ativo ? COR.controle : COR.eixo, sw: ativo ? 2 : 1.2, opac: ativo ? 1 : 0.55, tracejado: '5 5' });
    s += controle('M232 170H540', naBase);
    s += controle('M232 190H390V222', naApi);
    s += controle('M130 204V250', noK6);
    if (naBase) s += fila(t, [232, 170], [540, 170], 0.7, { cor: COR.controle, vagas: 6, r: 3, vel: 0.9, semente: 21 });
    if (naApi) s += fila(t, [390, 190], [390, 222], 0.8, { cor: COR.controle, vagas: 3, r: 3, vel: 1.4, semente: 22 });
    if (noK6) s += fila(t, [130, 204], [130, 250], 0.5, { cor: COR.controle, vagas: 3, r: 2.6, vel: 0.6, semente: 23 });

    // Ligações de dados.
    for (const d of ['M232 296H290', 'M232 322H290', 'M490 262 540 206', 'M540 222 490 278', 'M490 360 540 368']) {
      s += caminho(d, { cor: COR.grade, sw: 1.5 });
    }

    // Runner.
    s += cartao(30, 140, 202, 64, { titulo: 'Runner', sub: 'orquestra tudo', icone: 'terminal', ativo: naBase || naApi ? 1 : 0.35, cor: COR.controle });

    // k6, com a fase e o cronômetro.
    s += cartao(30, 250, 202, 132, { titulo: 'k6', sub: 'gerador de carga', icone: 'raio', ativo: noK6 ? 1 : 0, cor: COR.req });
    s += txt(44, 328, e.taxa ? `${fmt(e.taxa)}` : '—', { tam: 22, peso: 700, fonte: 'mono' });
    s += txt(44, 345, 'req/s, taxa constante', { tam: 11, cor: COR.fraco });
    if (e.fase) {
      const aquecendo = e.fase.startsWith('aquec');
      const sobre = e.fase.startsWith('sobre');
      const cor = aquecendo ? COR.aviso : sobre ? COR.erro : COR.destaque;
      const rotulo = aquecendo ? 'AQUECENDO' : e.fase === 'medindo' ? 'MEDINDO' : sobre ? 'SOBRECARGA' : e.fase.startsWith('recup') ? 'RECUPERAÇÃO' : '';
      if (rotulo) {
        const w = rotulo.length * 7.4 + 16;
        s += ret(44, 355, w, 18, { rx: 9, fill: cor, stroke: 'none', opac: 0.18 });
        s += txt(44 + w / 2, 368, rotulo, { tam: 10, peso: 700, fonte: 'mono', cor, ancora: 'middle' });
        if (e.cronometro != null) s += txt(44 + w + 8, 368, `${fmt(e.cronometro)} s`, { tam: 11, fonte: 'mono', cor: COR.fraco });
      }
    }

    // A API em teste, na cor da stack.
    const subindo = e.api === 'subindo';
    const noAr = e.api === 'no ar';
    const corApi = COR.stack(e.stack);
    s += cartao(290, 222, 200, 176, { titulo: 'API em teste', sub: '2 vCPU · 1 GB', icone: 'servidor', ativo: noAr && (e.taxa > 0 || cap === 0 || cap === 5) ? 1 : subindo ? 0.6 : 0, cor: corApi });
    const opacApi = e.api === 'parada' ? 0.35 : 1;
    s += `<g opacity="${opacApi}">${selo(304, 280, e.stack, 26)}</g>`;
    s += txt(346, 299, NOME[e.stack], { tam: 20, peso: 700, fonte: 'marca', opac: opacApi });
    const estadoApi = e.api === 'parada' ? '○ parada' : subindo ? '◌ subindo…' : '● no ar';
    s += txt(304, 326, estadoApi, { tam: 11.5, cor: noAr ? COR.ok : COR.fraco, peso: 600 });
    s += txt(304, 352, 'p99', { tam: 10.5, cor: COR.terceiro, fonte: 'mono' });
    const p99Texto = e.p99 == null ? '—' : ms(e.p99);
    s += txt(304, 372, p99Texto, { tam: 15, peso: 700, fonte: 'mono', cor: e.p99 != null && e.p99 > 100 ? COR.erro : COR.texto });
    s += txt(400, 352, 'erros', { tam: 10.5, cor: COR.terceiro, fonte: 'mono' });
    s += txt(400, 372, `${dec(e.erros * 100, 1)}%`, { tam: 15, peso: 700, fonte: 'mono', cor: e.erros >= 0.001 ? COR.erro : COR.texto });
    // A fila, que só aparece na sobrecarga.
    if (cap === 4 && e.fila > 0.01) {
      s += ret(304, 382, 172, 8, { rx: 4, fill: COR.grade, stroke: 'none' });
      s += ret(304, 382, 172 * e.fila, 8, { rx: 4, fill: COR.erro, stroke: 'none' });
      s += txt(476, 326, `fila ${fmt(e.fila * 12000)}`, { tam: 11, cor: COR.erro, fonte: 'mono', ancora: 'end', peso: 700 });
    }
    if (cap === 5) {
      s += txt(476, 326, `⏱ ${fmt(e.cronometro || 0)} ms`, { tam: 12, fonte: 'mono', peso: 700, ancora: 'end', cor: noAr ? COR.ok : COR.texto });
    }

    // PostgreSQL, com as 20 conexões do pool.
    const bancoAtivo = e.banco ? 1 : e.taxa > 0 ? 0.5 : 0;
    s += cartao(540, 140, 150, 96, { tamTitulo: 12.5, titulo: 'PostgreSQL', sub: e.banco === 'restaurando' ? 'restaurando…' : e.banco === 'conferindo' ? 'conferindo…' : 'pool de 20', icone: 'banco', ativo: bancoAtivo, cor: COR.controle });
    for (let i = 0; i < 20; i++) {
      const cx = 558 + (i % 10) * 12.2;
      const cy = 206 + Math.floor(i / 10) * 12;
      const aberta = i < e.conexoes;
      const ocupada = aberta && e.taxa > 0 && ruido(i * 7 + Math.floor(t * 6)) < Math.min(0.95, e.taxa / 30000 + 0.15);
      s += circ(cx, cy, 3.6, aberta ? (ocupada ? COR.resp : COR.destaque) : COR.grade, aberta ? (ocupada ? 1 : 0.45) : 1);
    }
    s += cartao(540, 262, 150, 56, { tamTitulo: 12.5, titulo: 'LLM falso', sub: 'só no S6', icone: 'faisca', ativo: 0, cor: COR.token });
    s += cartao(540, 342, 150, 56, { tamTitulo: 12.5, titulo: 'Prometheus', sub: 'CPU e memória', icone: 'grafico', ativo: e.taxa > 0 ? 0.6 : 0, cor: COR.metrica });

    // Partículas: requisições, respostas, consultas e métricas.
    if (e.taxa > 0) {
      const erro = e.erros > 0.01 ? Math.min(0.5, e.erros * 3) : 0;
      s += fila(t, [232, 296], [290, 296], densidade, { cor: COR.req, semente: 1 });
      s += fila(t + 0.3, [290, 322], [232, 322], densidade * (1 - e.fila * 0.35), { cor: COR.resp, semente: 2, erro });
      s += fila(t, [490, 262], [540, 206], densidade * 0.8, { cor: COR.resp, vel: 1.1, vagas: 7, r: 2.8, semente: 3 });
      s += fila(t + 0.5, [540, 222], [490, 278], densidade * 0.8, { cor: COR.resp, vel: 1.1, vagas: 7, r: 2.8, semente: 4 });
      s += fila(t, [490, 360], [540, 368], 0.6, { cor: COR.metrica, vel: 0.5, vagas: 4, r: 2.6, semente: 9 });
    }

    // CPU de cada parte, com o limite que invalida a medida.
    const medidor = (x, nome, valor, maximo, limite, rotulo, cor) => {
      let m = txt(x, 424, nome, { tam: 11.5, cor: COR.fraco });
      m += txt(x + 196, 424, rotulo, { tam: 11.5, fonte: 'mono', ancora: 'end' });
      m += ret(x, 432, 196, 9, { rx: 4.5, fill: COR.grade, stroke: 'none' });
      const f = limitar(valor / maximo);
      const acima = limite != null && f > limite;
      m += ret(x, 432, 196 * f, 9, { rx: 4.5, fill: acima ? COR.erro : cor, stroke: 'none' });
      if (limite != null) m += linha(x + 196 * limite, 428, x + 196 * limite, 445, { cor: COR.texto, sw: 1.5, opac: 0.7 });
      return m;
    };
    s += medidor(30, 'CPU da API', e.cpuApi, 2, null, `${dec(e.cpuApi, 2)} de 2`, corApi);
    s += medidor(254, 'PostgreSQL · limite 80%', e.cpuPg, 1, 0.8, `${fmt(e.cpuPg * 100)}%`, COR.controle);
    s += medidor(478, 'k6 · limite 60%', e.cpuK6, 1, 0.6, `${fmt(e.cpuK6 * 100)}%`, COR.req);
    return s;
  }

  // --- Painel da direita ----------------------------------------------------------------

  function painel(t, e) {
    const x0 = 712;
    const largura = 462;
    const s = ret(x0 - 12, 140, largura + 24, 520, { rx: 16, fill: COR.cartao, stroke: COR.borda });
    const desenhar = [painelPreparo, painelBusca, painelRodadas, painelConferencia, painelSaturacao, painelPartida, painelResultados][e.capitulo];
    return s + desenhar(t, e, x0 + 6, largura - 12);
  }

  function tituloDoPainel(x, w, titulo, extra) {
    let s = txt(x, 172, titulo, { tam: 14, peso: 700, fonte: 'marca' });
    if (extra) s += txt(x + w, 172, extra, { tam: 11, cor: COR.terceiro, ancora: 'end', fonte: 'mono' });
    return s;
  }

  function lista(x, y, itens, t, ini, passo) {
    let s = '';
    itens.forEach((item, i) => {
      const f = entre(t, ini + i * passo, ini + i * passo + 0.5);
      const feito = t > ini + (i + 1) * passo;
      const atual = !feito && t > ini + i * passo;
      s += circ(x + 11, y + i * 58 - 4, 11, feito ? COR.ok : atual ? COR.destaque : COR.grade, Math.max(f, 0.35));
      if (feito) s += txt(x + 11, y + i * 58, '✓', { tam: 12, ancora: 'middle', cor: COR.cartao, peso: 700 });
      if (atual) s += circ(x + 11, y + i * 58 - 4, 4, COR.cartao, f);
      s += txt(x + 34, y + i * 58, item[0], { tam: 14, peso: 600, opac: Math.max(f, 0.35) });
      s += txt(x + 34, y + i * 58 + 19, item[1], { tam: 12, cor: COR.fraco, opac: Math.max(f, 0.35) });
    });
    return s;
  }

  function painelPreparo(t, e, x, w) {
    const c = CAPITULOS[0];
    return tituloDoPainel(x, w, 'Checklist antes da carga', 'go · S5') + lista(x, 220, [
      ['Banco restaurado', 'cópia de um modelo: os mesmos dados em toda medida'],
      ['API recriada do zero', 'container novo, nos núcleos dela: 2 vCPUs e 1 GB'],
      ['20 conexões abertas', 'abertas antes, para não pesar durante a medida'],
      ['/health respondeu 200', 'a carga só começa com a API pronta'],
      ['k6 a postos', 'modelo aberto: a taxa não espera a API'],
      ['Prometheus coletando', 'CPU e memória de cada parte, a cada segundo'],
    ], t, c.ini + 0.4, 1.8);
  }

  function painelBusca(t, e, x, w) {
    const topo = 200;
    const base = 520;
    const esquerda = x + 44;
    const direita = x + w - 8;
    const px = (taxa) => esquerda + (taxa / 34000) * (direita - esquerda);
    const py = (v) => base - (Math.log10(limitar(v, 1, 1000)) / 3) * (base - topo);
    let s = tituloDoPainel(x, w, 'p99 a cada degrau', 'busca 1 de 3');
    for (const v of [1, 10, 100, 1000]) {
      s += linha(esquerda, py(v), direita, py(v), { cor: COR.grade });
      s += txt(esquerda - 8, py(v) + 4, v === 1000 ? '1 s' : `${v} ms`, { tam: 10.5, cor: COR.terceiro, ancora: 'end', fonte: 'mono' });
    }
    for (const taxa of [0, 10000, 20000, 30000]) s += txt(px(taxa), base + 18, taxa ? `${taxa / 1000} mil` : '0', { tam: 10.5, cor: COR.terceiro, ancora: 'middle', fonte: 'mono' });
    s += txt(direita, base + 34, 'req/s →', { tam: 10.5, cor: COR.terceiro, ancora: 'end', fonte: 'mono' });
    s += ret(esquerda, topo, direita - esquerda, py(100) - topo, { rx: 0, fill: COR.erro, stroke: 'none', opac: 0.06 });
    s += linha(esquerda, py(100), direita, py(100), { cor: COR.erro, sw: 1.5, tracejado: '6 4' });
    s += txt(esquerda + 6, py(100) - 7, 'SLO: p99 < 100 ms', { tam: 11, cor: COR.erro, peso: 600, fonte: 'mono' });

    const g = degrauEm(t);
    const decididos = decididosEm(t);
    // O intervalo da busca binária, que se estreita a cada degrau decidido.
    const { baixo, alto } = intervalo(decididos);
    if (alto != null) {
      const a = px(baixo);
      const b = px(alto);
      s += ret(a, topo, b - a, base - topo, { rx: 0, fill: COR.destaque, stroke: 'none', opac: 0.1 });
      s += linha(a, base + 4, b, base + 4, { cor: COR.destaque, sw: 3 });
      s += txt((a + b) / 2, topo - 6, decididos >= DEGRAUS.length ? 'capacidade' : 'está aqui', { tam: 10.5, cor: COR.destaque, ancora: 'middle', peso: 700, fonte: 'mono' });
    }
    const feitos = DEGRAUS.slice(0, decididos);
    const curva = feitos.map((d) => d.taxa).sort((a, b) => a - b).map((taxa) => [px(taxa), py(p99Busca(taxa))]);
    s += poli(curva, COR.eixo, 1.3);
    feitos.forEach((d) => {
      const x1 = px(d.taxa);
      const y1 = py(p99Busca(d.taxa));
      if (d.resultado === 'ok') s += circ(x1, y1, 6.5, COR.ok);
      else s += caminho(`M${x1 - 5},${y1 - 5}L${x1 + 5},${y1 + 5}M${x1 + 5},${y1 - 5}L${x1 - 5},${y1 + 5}`, { cor: COR.erro, sw: 2.8 });
      if (d.repete) s += txt(x1, y1 - 12, '2×', { tam: 10.5, cor: COR.erro, ancora: 'middle', peso: 700, fonte: 'mono' });
    });
    if (g && g.fase !== 'veredito') {
      const { d } = g;
      const corFase = g.fase === 'aquecendo' ? COR.aviso : COR.destaque;
      s += linha(px(d.taxa), topo, px(d.taxa), base, { cor: corFase, sw: 1.5, tracejado: '3 3' });
      if (g.fase === 'medindo') {
        const y1 = py(p99Busca(d.taxa) * (1 + 0.05 * Math.sin(t * 9)));
        s += circ(px(d.taxa), y1, 10, corFase, 0.25 + 0.15 * Math.sin(t * 8));
        s += circ(px(d.taxa), y1, 4, corFase);
      }
    }
    const fim = decididos >= DEGRAUS.length;
    const rodape = fim
      ? ['Capacidade desta busca: 26.000 req/s.', 'Vale a mediana de 3 buscas; a linha fina dos gráficos mostra a faixa.']
      : ['Verde passou, X reprovou. A faixa ciano é onde a capacidade pode estar:', 'a cada veredito ela encolhe, até a diferença cair abaixo de 5%.'];
    s += txt(x, 572, rodape[0], { tam: 12.5, peso: 600, cor: fim ? COR.ok : COR.texto });
    s += txt(x, 592, rodape[1], { tam: 12, cor: COR.fraco });
    s += txt(x, 630, 'Cada degrau: aquecimento + 15 s medindo.', { tam: 11, cor: COR.terceiro, fonte: 'mono' });
    return s;
  }

  function painelRodadas(t, e, x, w) {
    const c = CAPITULOS[2];
    let s = tituloDoPainel(x, w, 'Capacidades e taxa comum', `S5 · ${fmt(TAXA_COMUM)} req/s`);
    const ordem = Object.entries(CAPACIDADE).sort((a, b) => b[1] - a[1]);
    const esquerda = x + 92;
    const escala = (v) => (v / 34000) * (x + w - 56 - esquerda);
    ordem.forEach(([stack, cap], i) => {
      const y = 194 + i * 24;
      const f = entre(t, c.ini + i * 0.25, c.ini + i * 0.25 + 0.7);
      s += selo(x, y, stack, 16);
      s += txt(x + 26, y + 12, NOME[stack], { tam: 12 });
      s += ret(esquerda, y + 2, escala(cap) * f, 12, { rx: 3, fill: COR.stack(stack), stroke: 'none' });
      s += txt(esquerda + 6 + escala(cap) * f, y + 12, fmt(cap), { tam: 11, cor: COR.fraco, fonte: 'mono', opac: f });
    });
    const linhaComum = entre(t, c.ini + 2.2, c.ini + 3.2);
    const xc = esquerda + escala(TAXA_COMUM);
    s += linha(xc, 188, xc, 364, { cor: COR.destaque, sw: 2, tracejado: '4 3', opac: linhaComum });
    s += txt(xc + 6, 378, `70% da mais lenta = ${fmt(TAXA_COMUM)} req/s para todas`, { tam: 11.5, peso: 600, cor: COR.destaque, opac: linhaComum, fonte: 'mono' });

    const r = rodadaAtual(t);
    for (let rodada = 1; rodada <= 3; rodada++) {
      const y = 404 + (rodada - 1) * 50;
      const atualRodada = r && r.rodada === rodada;
      s += txt(x, y + 19, `Rodada ${rodada}`, { tam: 12, peso: 700, cor: atualRodada ? COR.texto : COR.fraco });
      alternar(rodada - 1).forEach((stack, i) => {
        const cx = x + 78 + i * 53;
        const atual = atualRodada && r.posicao === i;
        const feito = r && (r.rodada > rodada || (atualRodada && r.posicao > i));
        const cor = COR.stack(stack);
        s += ret(cx, y, 48, 28, { rx: 14, fill: atual || feito ? cor : COR.cartao2, stroke: atual ? cor : COR.borda, opac: feito ? 0.55 : 1, sw: atual ? 2 : 1 });
        s += txt(cx + 24, y + 18, CURTO[stack], { tam: 10.5, ancora: 'middle', peso: 700, fonte: 'marca', cor: atual || feito ? 'var(--selo-texto)' : COR.fraco });
        if (atual) s += ret(cx, y + 32, 48 * limitar(r.dentro), 3, { rx: 1.5, fill: cor, stroke: 'none' });
      });
    }
    s += txt(x, 572, 'Cada rodada: banco restaurado, API nova, 60 s aquecendo e 60 s medindo.', { tam: 12, cor: COR.fraco });
    s += txt(x, 592, 'Quem começa muda a cada rodada: o calor da máquina não favorece ninguém.', { tam: 12, cor: COR.fraco });
    if (r) s += txt(x, 630, `${NOME[r.stack]}: ${dec((CPU_US[r.stack] * TAXA_COMUM) / 1e6, 2)} vCPU para ${fmt(TAXA_COMUM)} req/s (${CPU_US[r.stack]} µs por requisição)`, { tam: 11.5, peso: 600, fonte: 'mono', cor: COR.texto });
    return s;
  }

  function painelConferencia(t, e, x, w) {
    const c = CAPITULOS[3];
    const contas = [[1, -9100, 100000], [2, 40510, 300000], [3, 12007, 50000], [4, -48200, 50000], [5, 3150, 80000], [6, 75320, 120000]];
    let s = tituloDoPainel(x, w, 'Saldos depois das rodadas', '100.000 contas');
    const colunas = [['conta', 0], ['saldo', 64], ['soma das transações', 170], ['limite', 330]];
    for (const [nome, dx] of colunas) s += txt(x + dx, 208, nome, { tam: 11, cor: COR.terceiro, fonte: 'mono' });
    contas.forEach(([id, saldo, limite], i) => {
      const y = 244 + i * 40;
      const f = entre(t, c.ini + 0.4 + i * 0.55, c.ini + 0.8 + i * 0.55);
      if (f > 0 && f < 1) s += ret(x - 6, y - 20, w + 12, 32, { rx: 8, fill: COR.destaque, stroke: 'none', opac: 0.1 });
      s += linha(x, y + 12, x + w, y + 12, { cor: COR.grade });
      s += txt(x, y, `#${id}`, { tam: 13, fonte: 'mono' });
      s += txt(x + 64, y, fmt(saldo), { tam: 13, fonte: 'mono' });
      s += txt(x + 170, y, fmt(saldo), { tam: 13, fonte: 'mono', opac: f });
      s += txt(x + 330, y, `-${fmt(limite)}`, { tam: 13, fonte: 'mono', cor: COR.fraco });
      s += txt(x + w - 4, y, '✓', { tam: 16, cor: COR.ok, ancora: 'end', peso: 700, opac: f });
    });
    const fim = entre(t, c.ini + 4.4, c.ini + 4.9);
    s += ret(x, 520, w, 70, { rx: 12, fill: COR.cartao2, stroke: COR.ok, opac: fim });
    s += txt(x + 16, 548, '✓ Dados consistentes: a stack segue no cenário', { tam: 13.5, peso: 700, cor: COR.ok, opac: fim });
    s += txt(x + 16, 570, 'Um saldo errado desclassifica, mesmo que ela seja a mais rápida.', { tam: 12, cor: COR.fraco, opac: fim });
    return s;
  }

  function painelSaturacao(t, e, x, w) {
    const agora = segundoDaSaturacao(t);
    const esquerda = x + 44;
    const direita = x + w - 8;
    const px = (s) => esquerda + (s / 180) * (direita - esquerda);
    let d = tituloDoPainel(x, w, 'Oferecido × atendido', 'go · S8');
    const t1 = 210;
    const b1 = 340;
    const py1 = (v) => b1 - (v / 42000) * (b1 - t1);
    for (const v of [0, 20000, 40000]) {
      d += linha(esquerda, py1(v), direita, py1(v), { cor: COR.grade });
      d += txt(esquerda - 8, py1(v) + 4, v ? `${v / 1000} mil` : '0', { tam: 10.5, cor: COR.terceiro, ancora: 'end', fonte: 'mono' });
    }
    d += ret(px(60), t1, px(120) - px(60), b1 - t1, { rx: 0, fill: COR.erro, stroke: 'none', opac: 0.08 });
    const amostras = [];
    for (let s = 0; s <= agora; s += 1) amostras.push(s);
    d += poli(amostras.map((s) => [px(s), py1(saturacaoEm(s).oferecida)]), COR.eixo, 2);
    d += poli(amostras.map((s) => [px(s), py1(saturacaoEm(s).util)]), COR.req, 2.4);
    d += linha(x + 150, 192, x + 168, 192, { cor: COR.eixo, sw: 2.5 }) + txt(x + 172, 196, 'oferecido', { tam: 11, cor: COR.fraco });
    d += linha(x + 250, 192, x + 268, 192, { cor: COR.req, sw: 2.5 }) + txt(x + 272, 196, 'atendido no prazo', { tam: 11, cor: COR.fraco });

    const t2 = 380;
    const b2 = 500;
    const py2 = (v) => b2 - (Math.log10(limitar(v, 1, 10000)) / 4) * (b2 - t2);
    d += txt(x, t2 - 10, 'p99', { tam: 11, cor: COR.terceiro, fonte: 'mono' });
    for (const v of [1, 100, 10000]) {
      d += linha(esquerda, py2(v), direita, py2(v), { cor: COR.grade });
      d += txt(esquerda - 8, py2(v) + 4, v === 10000 ? '10 s' : `${v} ms`, { tam: 10.5, cor: COR.terceiro, ancora: 'end', fonte: 'mono' });
    }
    d += linha(esquerda, py2(100), direita, py2(100), { cor: COR.erro, sw: 1.2, tracejado: '6 4' });
    d += poli(amostras.map((s) => [px(s), py2(saturacaoEm(s).p99)]), COR.metrica, 2.4);
    for (let j = 0; j < 12; j++) {
      const s = 120 + j * 5;
      if (agora < s + 5) break;
      const ok = saturacaoEm(s + 4).p99 < 100;
      d += ret(px(s) + 1, b2 + 8, px(s + 5) - px(s) - 2, 9, { rx: 2, fill: ok ? COR.ok : COR.erro, stroke: 'none' });
    }
    for (const [s, nome] of [[30, '50%'], [90, '150%'], [150, '50%']]) d += txt(px(s), b2 + 34, nome, { tam: 11, cor: COR.fraco, ancora: 'middle', fonte: 'mono' });
    d += linha(px(agora), t1, px(agora), b2 + 18, { cor: COR.texto, sw: 1, opac: 0.45 });
    if (agora > 136) {
      d += ret(x, 560, w, 60, { rx: 12, fill: COR.cartao2, stroke: COR.ok });
      d += txt(x + 16, 586, '✓ Voltou ao SLO em 10 s', { tam: 13.5, peso: 700, cor: COR.ok });
      d += txt(x + 16, 606, 'Quadrados: janelas de 5 s da recuperação, até a primeira dentro do SLO.', { tam: 11.5, cor: COR.fraco });
    }
    return d;
  }

  function painelPartida(t, e, x, w) {
    const c = CAPITULOS[5];
    let s = tituloDoPainel(x, w, 'Do processo à 1ª resposta', 'go · S7');
    const passos = [['processo iniciado', 0], ['runtime carregado', 0.35], ['20 conexões', 0.75], ['/health 200', 1]];
    const x1 = x + 12;
    const x2 = x + w - 12;
    const progresso = limitar((t - c.ini - 1.2) / 2.8);
    s += linha(x1, 232, x2, 232, { cor: COR.grade, sw: 4 });
    s += linha(x1, 232, x1 + (x2 - x1) * progresso, 232, { cor: COR.ok, sw: 4 });
    passos.forEach(([nome, f], i) => {
      const pxx = x1 + (x2 - x1) * f;
      const feito = progresso >= f && t > c.ini + 1.2;
      s += circ(pxx, 232, 7, feito ? COR.ok : COR.grade);
      s += txt(pxx, i % 2 ? 262 : 212, nome, { tam: 11, cor: feito ? COR.texto : COR.fraco, ancora: i === 0 ? 'start' : i === 3 ? 'end' : 'middle' });
    });
    s += txt(x, 300, 'Tempo até a 1ª resposta, em ms. Menor é melhor.', { tam: 12, peso: 600 });
    const ordem = Object.entries(PARTIDA_MS).sort((a, b) => a[1] - b[1]);
    ordem.forEach(([stack, valor], i) => {
      const y = 318 + i * 30;
      const f = entre(t, c.ini + 4.2 + i * 0.3, c.ini + 4.8 + i * 0.3);
      const largura = (valor / 2400) * (w - 150) * f;
      s += selo(x, y, stack, 18);
      s += txt(x + 30, y + 13, NOME[stack], { tam: 12 });
      s += ret(x + 96, y + 3, largura, 13, { rx: 3, fill: COR.stack(stack), stroke: 'none' });
      s += txt(x + 102 + largura, y + 14, fmt(valor), { tam: 11, fonte: 'mono', cor: COR.fraco, opac: f });
    });
    s += txt(x, 560, 'JIT e frameworks grandes pagam na partida o que ganham depois.', { tam: 12, cor: COR.fraco });
    s += txt(x, 580, 'Em serverless, isso aparece em cada requisição que acorda uma máquina.', { tam: 12, cor: COR.fraco });
    return s;
  }

  function painelResultados(t, e, x, w) {
    const c = CAPITULOS[6];
    const linhas = [
      'results/2027-01-10/',
      '├─ metadata.json      commit, máquina, imagens',
      '├─ taxa-S5.json       taxa comum de cada grupo',
      '├─ go/S5/',
      '│  ├─ busca-1.json    todos os degraus',
      '│  ├─ rodadas-4095/   rodada-1…3.json',
      '│  └─ resumo.json     mediana e dispersão',
      '└─ … 7 stacks × 8 cenários',
    ];
    let s = tituloDoPainel(x, w, 'Arquivos → site', 'dados brutos públicos');
    linhas.forEach((l, i) => {
      const f = entre(t, c.ini + i * 0.35, c.ini + i * 0.35 + 0.3);
      s += txt(x, 206 + i * 22, l, { tam: 12, fonte: 'mono', opac: f, cor: i === 0 ? COR.texto : COR.fraco });
    });
    // Uma miniatura do site, montada a partir dos arquivos.
    const f = entre(t, c.ini + 4.4, c.ini + 5.2);
    const y0 = 404;
    s += `<g opacity="${f}">`;
    s += ret(x, y0, w, 222, { rx: 12, fill: COR.fundo, stroke: COR.borda });
    s += circ(x + 14, y0 + 14, 3.5, COR.erro, 0.7) + circ(x + 26, y0 + 14, 3.5, COR.aviso, 0.7) + circ(x + 38, y0 + 14, 3.5, COR.ok, 0.7);
    s += txt(x + 54, y0 + 18, 'stack-arena · resultados', { tam: 10.5, fonte: 'mono', cor: COR.terceiro });
    s += txt(x + 16, y0 + 50, 'Quem aguenta mais?', { tam: 15, peso: 700, fonte: 'marca' });
    const ordem = Object.entries(CAPACIDADE).sort((a, b) => b[1] - a[1]);
    ordem.forEach(([stack, cap], i) => {
      const y = y0 + 66 + i * 20;
      const crescer = entre(t, c.ini + 5 + i * 0.15, c.ini + 5.6 + i * 0.15);
      s += selo(x + 16, y, stack, 13);
      s += ret(x + 40, y + 2, ((cap / 34000) * (w - 110)) * crescer, 10, { rx: 3, fill: COR.stack(stack), stroke: 'none' });
    });
    s += '</g>';
    return s;
  }

  // --- Quadro -------------------------------------------------------------------------------

  function quadro(t) {
    t = ((t % DURACAO) + DURACAO) % DURACAO;
    const e = estado(t);
    const c = CAPITULOS[e.capitulo];
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 724" role="img" aria-label="Simulação da medição, passo ${e.capitulo + 1}: ${esc(c.nome)}. ${esc(e.narracao)}">`;
    s += ret(0, 0, 1200, 724, { rx: 16, fill: COR.fundo, stroke: 'none' });
    // Cabeçalho: o passo, o nome e o que está acontecendo agora.
    s += txt(28, 40, `PASSO ${String(e.capitulo + 1).padStart(2, '0')} / ${String(CAPITULOS.length).padStart(2, '0')}`, { tam: 12, cor: COR.destaque, fonte: 'mono', peso: 600, espaco: 1.5 });
    s += txt(28, 74, c.nome, { tam: 26, peso: 700, fonte: 'marca' });
    quebrar(e.narracao, 118).slice(0, 2).forEach((parte, i) => { s += txt(28, 104 + i * 20, parte, { tam: 15, cor: COR.fraco }); });
    s += ret(950, 26, 222, 24, { rx: 12, fill: COR.cartao2, stroke: COR.borda });
    s += txt(1061, 42, 'números inventados · acelerado', { tam: 10.5, cor: COR.terceiro, ancora: 'middle', fonte: 'mono' });
    s += diagrama(t, e);
    s += terminal(t, 24, 468, 656, 192);
    s += painel(t, e);
    // Legenda das partículas.
    const legenda = [[COR.req, 'requisição'], [COR.resp, 'resposta ou consulta'], [COR.erro, 'falha'], [COR.metrica, 'métrica'], [COR.controle, 'comando do runner']];
    let lx = 28;
    for (const [cor, nome] of legenda) {
      s += circ(lx + 5, 686, 4.5, cor) + txt(lx + 15, 690, nome, { tam: 11.5, cor: COR.fraco });
      lx += 32 + nome.length * 6.4;
    }
    // Progresso de cada passo.
    CAPITULOS.forEach((cap, i) => {
      const xa = 28 + (cap.ini / DURACAO) * 1144;
      const xb = 28 + (cap.fim / DURACAO) * 1144;
      const f = limitar((t - cap.ini) / (cap.fim - cap.ini));
      s += ret(xa + 2, 706, xb - xa - 4, 5, { rx: 2.5, fill: COR.grade, stroke: 'none' });
      s += ret(xa + 2, 706, (xb - xa - 4) * f, 5, { rx: 2.5, fill: i === e.capitulo ? COR.destaque : COR.eixo, stroke: 'none' });
    });
    return s + '</svg>';
  }

  return { CAPITULOS, DURACAO, quadro };
})();
