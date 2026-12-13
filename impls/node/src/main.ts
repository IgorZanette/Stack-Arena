// API do Stack-Arena em Node, com Fastify e pg.
//
// O JavaScript de um processo usa um núcleo só. Para usar os 2 vCPUs, o processo
// principal abre dois iguais, que dividem a porta e as conexões com o banco.
import cluster from 'node:cluster';

import { criarApi } from './api.ts';
import { abrirPool, Banco } from './banco.ts';

function numero(nome: string, padrao: number): number {
  const valor = Number(process.env[nome] || padrao);
  if (!Number.isInteger(valor) || valor < 1) throw new Error(`${nome} inválido: ${process.env[nome]}`);
  return valor;
}

const porta = numero('PORT', 8080);
const processos = numero('PROCESSOS', 2);
const conexoes = Math.floor(numero('DB_POOL_SIZE', 20) / processos);

function coordenar(): void {
  let parando = false;

  for (let i = 0; i < processos; i++) cluster.fork();

  // O Docker só avisa o processo principal.
  const parar = () => {
    parando = true;
    for (const processo of Object.values(cluster.workers ?? {})) processo?.kill('SIGTERM');
  };
  process.on('SIGTERM', parar);
  process.on('SIGINT', parar);

  // Seguir com metade da capacidade distorceria a medição em silêncio.
  cluster.on('exit', (processo, codigo, sinal) => {
    if (parando) return;
    console.error(`processo ${processo.process.pid} terminou: ${sinal ?? `código ${codigo}`}`);
    process.exit(1);
  });
}

async function atender(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL não definida');

  const pool = await abrirPool(url, conexoes);
  const api = criarApi(new Banco(pool));

  process.on('SIGTERM', async () => {
    // Termina as requisições em andamento antes de fechar o pool.
    await api.close();
    await pool.end();
    process.exit(0);
  });
  // No terminal, o Ctrl+C chega a todos; quem decide é o principal.
  process.on('SIGINT', () => {});

  await api.listen({ host: '0.0.0.0', port: porta });
  console.log(`processo ${process.pid} ouvindo em :${porta}`);
}

if (cluster.isPrimary) coordenar();
else await atender();
