// Processos, banco e encerramento: iguais nas três versões em Node, com Fastify,
// Express e Hono. Só o framework muda entre elas.
//
// O JavaScript de um processo usa um núcleo só. Para usar os 2 vCPUs, o processo
// principal abre dois iguais, que dividem a porta e as conexões com o banco.
import cluster from 'node:cluster';

import { abrirPool, Banco } from './banco.ts';

/** Sobe a API do framework na porta e devolve a função que a encerra. */
export type Servir = (banco: Banco, llmUrl: string, porta: number) => Promise<() => Promise<void>>;

function numero(nome: string, padrao: number): number {
  const valor = Number(process.env[nome] || padrao);
  if (!Number.isInteger(valor) || valor < 1) throw new Error(`${nome} inválido: ${process.env[nome]}`);
  return valor;
}

export async function iniciar(servir: Servir): Promise<void> {
  const porta = numero('PORT', 8080);
  const processos = numero('PROCESSOS', 2);
  const conexoes = Math.floor(numero('DB_POOL_SIZE', 20) / processos);

  if (cluster.isPrimary) coordenar(processos);
  else await atender(servir, porta, conexoes);
}

function coordenar(processos: number): void {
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

async function atender(servir: Servir, porta: number, conexoes: number): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL não definida');
  const llmUrl = process.env.LLM_URL;
  if (!llmUrl) throw new Error('LLM_URL não definida');

  const pool = await abrirPool(url, conexoes);
  const fechar = await servir(new Banco(pool), llmUrl, porta);

  process.on('SIGTERM', async () => {
    // Termina as requisições em andamento antes de fechar o pool.
    await fechar();
    await pool.end();
    process.exit(0);
  });
  // No terminal, o Ctrl+C chega a todos; quem decide é o principal.
  process.on('SIGINT', () => {});

  console.log(`processo ${process.pid} ouvindo em :${porta}`);
}
