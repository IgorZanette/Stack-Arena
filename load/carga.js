// Carga em modelo aberto: as requisições chegam numa taxa fixa, mesmo que a API
// atrase. Com clientes fixos, o gerador esperaria a API e esconderia a latência.
//
// O runner chama este script com:
//   CENARIO  S1, S2 ou S5
//   TAXA     requisições por segundo
//   AQUECIMENTO e DURACAO, em segundos
//
// O aquecimento fica no mesmo processo porque abrir centenas de conexões de uma
// vez perde requisições e distorce o p99. Só a fase "medicao" entra no resultado.
import http from 'k6/http';

const CENARIO = __ENV.CENARIO;
const TAXA = Number(__ENV.TAXA);
const AQUECIMENTO = Number(__ENV.AQUECIMENTO);
const DURACAO = Number(__ENV.DURACAO);

const API = 'http://api:8080';
const CONTAS = 100000;

// Se a API parar por um instante, as requisições que chegam precisam de VUs livres;
// sem eles, o k6 as perde. Até 12,5 mil req/s há folga para 120 ms de pausa. Acima
// disso, a folga cai até 50 ms: cada VU é uma conexão, e milhares delas a mais
// pioraram a latência que se quer medir.
const VUS = Math.ceil(Math.max(TAXA * 0.05, Math.min(TAXA * 0.12, 1500), 200));

// 422 é a resposta certa para um débito além do limite, não um erro.
http.setResponseCallback(http.expectedStatuses(200, 201, 422));

const operacoes = {
  S1: ['health'],
  S2: ['extrato'],
  S5: ['extrato', 'transacao'],
}[CENARIO];

// O k6 só separa uma métrica por tag se houver um threshold para ela.
const filtros = {
  'http_reqs{scenario:medicao}': ['count>=0'],
  'http_req_failed{scenario:medicao}': ['rate>=0'],
  'http_req_duration{scenario:medicao}': ['max>=0'],
  'dropped_iterations{scenario:medicao}': ['count>=0'],
};
for (const nome of operacoes) filtros[`http_req_duration{scenario:medicao,name:${nome}}`] = ['max>=0'];

const vus = { preAllocatedVUs: VUS, maxVUs: VUS };

export const options = {
  scenarios: {
    aquecimento: {
      executor: 'ramping-arrival-rate',
      startRate: Math.ceil(TAXA / 20),
      timeUnit: '1s',
      stages: [
        { target: TAXA, duration: `${AQUECIMENTO / 2}s` },
        { target: TAXA, duration: `${AQUECIMENTO / 2}s` },
      ],
      gracefulStop: '1s',
      ...vus,
    },
    // Começa depois do gracefulStop e reaproveita os mesmos VUs e conexões.
    medicao: {
      executor: 'constant-arrival-rate',
      startTime: `${AQUECIMENTO + 1}s`,
      rate: TAXA,
      timeUnit: '1s',
      duration: `${DURACAO}s`,
      gracefulStop: '5s',
      ...vus,
    },
  },
  thresholds: filtros,
  discardResponseBodies: true,
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'p(99.9)', 'max'],
};

const sortear = (minimo, maximo) => minimo + Math.floor(Math.random() * (maximo - minimo + 1));

function health() {
  http.get(`${API}/health`, { tags: { name: 'health' } });
}

function extrato() {
  http.get(`${API}/contas/${sortear(1, CONTAS)}/extrato`, { tags: { name: 'extrato' } });
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

function transacao() {
  const tipo = Math.random() < 0.5 ? 'credito' : 'debito';
  http.post(
    `${API}/contas/${sortear(1, CONTAS)}/transacoes`,
    `{"tipo":"${tipo}","valor":${sortear(1, 10000)},"descricao":"Compra"}`,
    { headers: JSON_HEADERS, tags: { name: 'transacao' } },
  );
}

const cenarios = {
  S1: health,
  S2: extrato,
  S5: () => (Math.random() < 0.75 ? extrato() : transacao()),
};

export default cenarios[CENARIO];

// O resumo vai para a saída padrão, e o runner grava o arquivo.
export function handleSummary(dados) {
  return { stdout: JSON.stringify(dados.metrics) };
}
