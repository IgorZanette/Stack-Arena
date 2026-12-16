// Carga em modelo aberto: as requisições chegam numa taxa fixa, mesmo que a API
// atrase. Com clientes fixos, o gerador esperaria a API e esconderia a latência.
//
// O runner chama este script com:
//   CENARIO      S1, S2, S3, S4, S5, S6 ou S8
//   TAXA         requisições por segundo
//   AQUECIMENTO e DURACAO, em segundos
// e, só no S8:
//   BASE         taxa do aquecimento e da recuperação
//   RECUPERACAO  segundos de recuperação depois da sobrecarga
//   JANELA       duração de cada janela da recuperação, em segundos
// e, nas rodadas:
//   LINHA_DO_TEMPO  janela, em segundos, da linha do tempo desde a partida da API
//
// O aquecimento fica no mesmo processo porque abrir centenas de conexões de uma
// vez perde requisições e distorce o p99. Só as fases medidas entram no resultado.
import exec from 'k6/execution';
import http from 'k6/http';
import { Rate } from 'k6/metrics';

const CENARIO = __ENV.CENARIO;
const TAXA = Number(__ENV.TAXA);
const AQUECIMENTO = Number(__ENV.AQUECIMENTO);
const DURACAO = Number(__ENV.DURACAO);
const BASE = Number(__ENV.BASE || 0);
const RECUPERACAO = Number(__ENV.RECUPERACAO || 0);
const JANELA = Number(__ENV.JANELA || 5);
const LINHA_DO_TEMPO = Number(__ENV.LINHA_DO_TEMPO || 0);

// Para calibrar o S6, o k6 pode chamar o LLM falso direto, sem API no meio.
const API = __ENV.API || 'http://api:8080';
const CONTAS = 100000;
// No S3, todas as transações caem em poucas contas e disputam as mesmas linhas.
const CONTAS_DISPUTADAS = 100;

// Se a API parar por um instante, as requisições que chegam precisam de VUs livres;
// sem eles, o k6 as perde. Até 12,5 mil req/s há folga para 120 ms de pausa. Acima
// disso, a folga cai até 50 ms: cada VU é uma conexão, e milhares delas a mais
// pioraram a latência que se quer medir.
//
// No S6, cada conversa prende um VU por ~1 s, então são precisos VUs para 1,5 s
// de chegadas.
const VUS =
  CENARIO === 'S6'
    ? Math.ceil(TAXA * 1.5) + 50
    : Math.ceil(Math.max(TAXA * 0.05, Math.min(TAXA * 0.12, 1500), 200));

// 422 é a resposta certa para um débito além do limite, não um erro.
http.setResponseCallback(http.expectedStatuses(200, 201, 422));

const operacoes = {
  S1: ['health'],
  S2: ['extrato'],
  S3: ['transacao'],
  S4: ['login'],
  S5: ['extrato', 'transacao'],
  S6: ['assistente'],
  S8: ['extrato', 'transacao'],
}[CENARIO];

const vus = { preAllocatedVUs: VUS, maxVUs: VUS };

function aquecimento(alvo) {
  return {
    executor: 'ramping-arrival-rate',
    startRate: Math.ceil(alvo / 20),
    timeUnit: '1s',
    stages: [
      { target: alvo, duration: `${AQUECIMENTO / 2}s` },
      { target: alvo, duration: `${AQUECIMENTO / 2}s` },
    ],
    gracefulStop: '1s',
    ...vus,
  };
}

// Começa depois do gracefulStop da anterior e reaproveita os mesmos VUs e conexões.
function constante(taxa, inicio, duracao, gracefulStop) {
  return {
    executor: 'constant-arrival-rate',
    startTime: `${inicio}s`,
    rate: taxa,
    timeUnit: '1s',
    duration: `${duracao}s`,
    gracefulStop,
    ...vus,
  };
}

/** Nomes das fases que entram no resultado. */
const fases = ['medicao'];
const scenarios = {};
if (CENARIO === 'S8') {
  // Aquecimento na taxa base, sobrecarga e volta à base, medida em janelas curtas
  // para mostrar quanto tempo a API leva para voltar ao SLO.
  scenarios.aquecimento = aquecimento(BASE);
  scenarios.sobrecarga = constante(TAXA, AQUECIMENTO + 1, DURACAO, '0s');
  fases.splice(0, 1, 'sobrecarga');
  for (let i = 0; i < RECUPERACAO / JANELA; i++) {
    const nome = `recuperacao_${i}`;
    scenarios[nome] = constante(BASE, AQUECIMENTO + 1 + DURACAO + i * JANELA, JANELA, '0s');
    fases.push(nome);
  }
} else {
  scenarios.aquecimento = aquecimento(TAXA);
  scenarios.medicao = constante(TAXA, AQUECIMENTO + 1, DURACAO, '5s');
}

// O k6 só separa uma métrica por tag se houver um threshold para ela.
const filtros = {};
const sempreVerdadeiro = {
  http_reqs: 'count>=0',
  http_req_failed: 'rate>=0',
  http_req_duration: 'max>=0',
  dropped_iterations: 'count>=0',
};
for (const fase of fases) {
  for (const [metrica, filtro] of Object.entries(sempreVerdadeiro)) filtros[`${metrica}{scenario:${fase}}`] = [filtro];
  for (const nome of operacoes) filtros[`http_req_duration{scenario:${fase},name:${nome}}`] = ['max>=0'];
  // No S6, o tempo até o primeiro byte é o tempo até o primeiro token.
  if (CENARIO === 'S6') {
    filtros[`http_req_waiting{scenario:${fase}}`] = ['max>=0'];
    filtros[`incompletas{scenario:${fase}}`] = ['rate>=0'];
  }
}

// Linha do tempo: cada requisição leva o número da janela em que saiu, contado desde
// o início do aquecimento, quando a API acabou de subir. Mostra o aquecimento do JIT
// e as pausas da medição sem custo de tempo: são as mesmas requisições da rodada.
// O que sai depois do fim da medição fica na janela "fim", fora da linha.
const JANELAS = LINHA_DO_TEMPO > 0 && CENARIO !== 'S8' ? Math.floor((AQUECIMENTO + 1 + DURACAO) / LINHA_DO_TEMPO) : 0;
for (let i = 0; i < JANELAS; i++) {
  for (const metrica of ['http_reqs', 'http_req_failed', 'http_req_duration']) {
    filtros[`${metrica}{janela:${i}}`] = [sempreVerdadeiro[metrica]];
  }
}

export const options = {
  scenarios,
  thresholds: filtros,
  discardResponseBodies: true,
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'p(99.9)', 'max'],
};

const sortear = (minimo, maximo) => minimo + Math.floor(Math.random() * (maximo - minimo + 1));

// Na sobrecarga, um cliente real desiste depois de alguns segundos; sem limite, uma
// API que enfileira tudo prenderia todos os VUs.
const PARAMETROS = CENARIO === 'S8' ? { timeout: '5s' } : {};
const JSON_HEADERS = { 'Content-Type': 'application/json' };

// Uma conversa que termina sem o [DONE] foi cortada, mesmo com status 200. Só
// as respostas 200 entram aqui, para não contar a mesma falha duas vezes.
const incompletas = new Rate('incompletas');
const FIM_DA_CONVERSA = 'data: [DONE]\n\n';

function assistente() {
  const resposta = http.get(`${API}/assistente/stream`, {
    responseType: 'text',
    tags: { name: 'assistente' },
  });
  if (resposta.status === 200) incompletas.add(!resposta.body.endsWith(FIM_DA_CONVERSA));
}

function health() {
  http.get(`${API}/health`, { ...PARAMETROS, tags: { name: 'health' } });
}

function extrato() {
  http.get(`${API}/contas/${sortear(1, CONTAS)}/extrato`, { ...PARAMETROS, tags: { name: 'extrato' } });
}

function transacao(contas = CONTAS) {
  const tipo = Math.random() < 0.5 ? 'credito' : 'debito';
  http.post(
    `${API}/contas/${sortear(1, contas)}/transacoes`,
    `{"tipo":"${tipo}","valor":${sortear(1, 10000)},"descricao":"Compra"}`,
    { ...PARAMETROS, headers: JSON_HEADERS, tags: { name: 'transacao' } },
  );
}

// A senha do seed é a mesma em todas as contas; o custo do bcrypt é o do hash salvo.
function login() {
  http.post(
    `${API}/auth/login`,
    `{"email":"conta${sortear(1, CONTAS)}@stackarena.test","senha":"senha-arena"}`,
    { ...PARAMETROS, headers: JSON_HEADERS, tags: { name: 'login' } },
  );
}

const misto = () => (Math.random() < 0.75 ? extrato() : transacao());

const cenarios = {
  S1: health,
  S2: extrato,
  S3: () => transacao(CONTAS_DISPUTADAS),
  S4: login,
  S5: misto,
  S6: assistente,
  S8: misto,
};

const operacao = cenarios[CENARIO];

export default function () {
  if (JANELAS) {
    const janela = Math.floor(exec.instance.currentTestRunDuration / 1000 / LINHA_DO_TEMPO);
    exec.vu.metrics.tags.janela = janela < JANELAS ? String(janela) : 'fim';
  }
  operacao();
}

// O resumo vai para a saída padrão, e o runner grava o arquivo.
export function handleSummary(dados) {
  return { stdout: JSON.stringify(dados.metrics) };
}
