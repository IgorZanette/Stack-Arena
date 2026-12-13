// Muitas transações disputando poucas contas. Aqui só se confere a resposta; quem
// encontra saldo errado é spec/db/consistencia.sql, que roda logo depois.
import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const CONTAS = 20;
const PRIMEIRA_CONTA = 101; // longe das contas usadas nos testes de contrato

const aceitas = new Counter('transacoes_aceitas');
const recusadas = new Counter('transacoes_recusadas');

export const options = {
  vus: 50,
  duration: '10s',
  thresholds: {
    checks: ['rate==1'],
    // Sem os dois resultados, o teste não exercitou o limite.
    transacoes_aceitas: ['count>0'],
    transacoes_recusadas: ['count>0'],
  },
};

const sortear = (minimo, maximo) => minimo + Math.floor(Math.random() * (maximo - minimo + 1));

export default function () {
  const conta = PRIMEIRA_CONTA + sortear(0, CONTAS - 1);
  // Débitos maiores que os créditos mantêm as contas perto do limite.
  const debito = Math.random() < 0.5;
  const corpo = {
    tipo: debito ? 'debito' : 'credito',
    valor: debito ? sortear(1, 150000) : sortear(1, 100000),
    descricao: 'concorrencia',
  };
  const r = http.post(`http://api:8080/contas/${conta}/transacoes`, JSON.stringify(corpo), {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'transacoes' },
  });
  check(r, { '201, ou 422 em débito': () => r.status === 201 || (debito && r.status === 422) });
  if (r.status === 201) aceitas.add(1);
  if (r.status === 422) recusadas.add(1);
}
