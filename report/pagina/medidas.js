// O que cada cenário mede e quem ficou à frente. Toda medida é {mediana, minimo, maximo}.
const comum = (cenario, stack) => {
  const grupos = DADOS.taxa_comum[cenario] || {};
  return grupos.todas?.stacks[stack];
};
const fixo = (v) => (v == null ? null : { mediana: v, minimo: v, maximo: v });

const naTaxaComum = (cenario, campo, titulo, formato) => ({ titulo, formato, melhor: 'menor', naTaxa: true, valor: (s) => comum(cenario, s)?.[campo] });
const latencias = (c) => [
  naTaxaComum(c, 'p50_ms', 'Latência p50', ms),
  naTaxaComum(c, 'p95_ms', 'Latência p95', ms),
  naTaxaComum(c, 'p99_ms', 'Latência p99', ms),
];
const recursos = (c) => [
  naTaxaComum(c, 'cpu_us_por_requisicao', 'CPU por requisição', (v) => `${curto.format(v)} µs`),
  naTaxaComum(c, 'memoria_maxima_bytes', 'Pico de memória', mib),
];
const capacidade = (c, unidade) => ({
  titulo: 'Capacidade', detalhe: `${unidade} no SLO`, formato: compacto, melhor: 'maior',
  // Zero é não ter cumprido o SLO nem na menor taxa, o que é diferente de não ter dado.
  ausente: (s) => DADOS.capacidade[c]?.[s] && 'fora do SLO',
  valor: (s) => (DADOS.capacidade[c]?.[s]?.mediana ? DADOS.capacidade[c][s] : null),
});

// A primeira medida de cada cenário decide quem ficou à frente.
const MEDIDAS = {
  S1: { pergunta: 'Quanto custa só responder, sem banco e sem regra de negócio?', lista: [recursos('S1')[0], ...latencias('S1'), recursos('S1')[1]], frase: (v) => `gasta ${v} menos CPU por requisição que` },
  S2: { pergunta: 'Quantos extratos por segundo, lidos do banco?', lista: [capacidade('S2', 'req/s'), ...latencias('S2'), ...recursos('S2')] },
  S3: { pergunta: 'Quantas transações por segundo, disputando 100 contas?', lista: [capacidade('S3', 'req/s'), ...latencias('S3'), ...recursos('S3')] },
  S4: { pergunta: 'Quantos logins por segundo, com bcrypt de custo 10?', lista: [capacidade('S4', 'logins/s'), ...latencias('S4'), recursos('S4')[1]] },
  S5: { pergunta: 'Quanta carga com 75% de extratos e 25% de transações?', lista: [capacidade('S5', 'req/s'), ...latencias('S5'), ...recursos('S5')] },
  S6: { pergunta: 'Quantas conversas de IA ao mesmo tempo, em streaming?', lista: [capacidade('S6', 'conversas'), naTaxaComum('S6', 'primeiro_byte_p99_ms', 'Primeiro token p99', ms), ...recursos('S6')] },
  S7: {
    pergunta: 'Quanto tempo e quanto espaço para começar a atender?',
    frase: (v) => `sobe ${v} mais rápido que`,
    lista: [
      { titulo: 'Até a 1ª resposta', formato: ms, melhor: 'menor', valor: (s) => DADOS.partida[s]?.tempo_ate_1a_resposta_ms },
      { titulo: 'Memória ociosa', formato: mib, melhor: 'menor', valor: (s) => DADOS.partida[s]?.memoria_ociosa_bytes },
      { titulo: 'Imagem Docker', formato: mb, melhor: 'menor', valor: (s) => fixo(DADOS.partida[s]?.imagem_bytes) },
    ],
  },
  S8: {
    pergunta: 'E se chegar 50% mais carga do que a stack aguenta?',
    frase: (v) => `preserva ${v} mais da própria capacidade que`,
    lista: [
      { titulo: 'Capacidade mantida', detalhe: 'vazão útil a 150%', formato: porcento, melhor: 'maior', valor: (s) => dividir(DADOS.saturacao[s]?.goodput_na_sobrecarga, DADOS.capacidade.S5?.[s]?.mediana) },
      { titulo: 'Volta ao SLO', detalhe: 'depois do pico', formato: (v) => `${curto.format(v)} s`, melhor: 'menor', ausente: (s) => DADOS.saturacao[s] && 'não voltou', valor: (s) => DADOS.saturacao[s]?.tempo_de_recuperacao_s },
      { titulo: 'Latência p99', detalhe: 'no pico', formato: ms, melhor: 'menor', valor: (s) => DADOS.saturacao[s]?.p99_na_sobrecarga_ms },
      { titulo: 'Pico de memória', formato: mib, melhor: 'menor', valor: (s) => DADOS.saturacao[s]?.memoria_maxima_bytes },
    ],
  },
};
const frasePadrao = (v) => `sustenta ${v} a carga de`;

function dividir(medida, por) {
  if (!medida || !por) return null;
  return { mediana: medida.mediana / por, minimo: medida.minimo / por, maximo: medida.maximo / por };
}

/** 'a', 'b', 'empate' (as faixas das repetições se cruzam) ou null, sem como comparar. */
function comparar(medida, a = estado.a, b = estado.b) {
  const x = medida.valor(a), y = medida.valor(b);
  if (!x && !y) return null;
  // Só perde quem foi medido e não conseguiu; sem dado, não há comparação.
  if (!x || !y) return medida.ausente?.(x ? b : a) ? (x ? 'a' : 'b') : null;
  if (x.maximo >= y.minimo && y.maximo >= x.minimo) return 'empate';
  return x.mediana > y.mediana === (medida.melhor === 'maior') ? 'a' : 'b';
}

/** Com os saldos divergentes, o número não vale nada: a API perdeu ou duplicou dinheiro. */
function invalidada(cenario, stack) {
  const resultados = cenario === 'S8' ? [DADOS.saturacao[stack]] : [comum(cenario, stack), DADOS.capacidade[cenario]?.[stack]];
  return resultados.some((r) => r?.consistente === false);
}

/** Quem ficou à frente no cenário, pela medida principal. */
const aFrente = (cenario) => (invalidada(cenario, estado.a) || invalidada(cenario, estado.b) ? null : comparar(MEDIDAS[cenario].lista[0]));

/** Selos de uma stack num cenário: o que confirma ou põe em dúvida o número. */
function selos(cenario, stack) {
  const lista = [], medida = comum(cenario, stack), limite = DADOS.capacidade[cenario]?.[stack];
  if (invalidada(cenario, stack)) return [['Invalidado: saldos divergentes', 'ruim']];
  if (limite && !limite.mediana) lista.push(['Fora do SLO', 'ruim']);
  else if (medida) lista.push(medida.dentro_do_slo === medida.rodadas ? ['SLO cumprido', 'bom'] : [`SLO em ${medida.dentro_do_slo} de ${medida.rodadas}`, 'ruim']);
  if (limite?.gerador) lista.push(['Limite do gerador de carga', '']);
  if (limite?.banco) lista.push(['Limite do banco', '']);
  if (cenario === 'S8' && DADOS.saturacao[stack]) {
    const { sobreviveu, rodadas } = DADOS.saturacao[stack];
    lista.push(sobreviveu === rodadas ? ['Sobreviveu ao pico', 'bom'] : [`Caiu em ${rodadas - sobreviveu} de ${rodadas}`, 'ruim']);
  }
  return lista;
}
