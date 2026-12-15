// API do Stack-Arena em Bun, com Hono e Bun.sql.
//
// O JavaScript de um processo usa um núcleo só. Para usar os 2 vCPUs, o processo
// principal abre dois iguais. Os dois escutam a mesma porta, com reusePort, e o
// Linux distribui as conexões entre eles.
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

async function coordenar(): Promise<void> {
  let parando = false;

  const filhos = Array.from({ length: processos }, () =>
    Bun.spawn([process.execPath, import.meta.path], {
      env: { ...process.env, ATENDER: '1' },
      stdout: 'inherit',
      stderr: 'inherit',
      onExit(filho, codigo) {
        if (parando) return;
        // Seguir com metade da capacidade distorceria a medição em silêncio.
        console.error(`processo ${filho.pid} terminou: ${filho.signalCode ?? `código ${codigo}`}`);
        process.exit(1);
      },
    }),
  );

  // O Docker só avisa o processo principal.
  const parar = () => {
    parando = true;
    for (const filho of filhos) filho.kill('SIGTERM');
  };
  process.on('SIGTERM', parar);
  process.on('SIGINT', parar);

  await Promise.all(filhos.map((filho) => filho.exited));
}

async function atender(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL não definida');
  const llmUrl = process.env.LLM_URL;
  if (!llmUrl) throw new Error('LLM_URL não definida');

  const sql = await abrirPool(url, conexoes);
  const servidor = Bun.serve({
    port: porta,
    reusePort: true,
    maxRequestBodySize: 64 * 1024,
    // Por padrão, o Bun fecha conexões paradas há 10 s; as outras stacks as mantêm.
    idleTimeout: 0,
    fetch: criarApi(new Banco(sql), llmUrl).fetch,
  });
  console.log(`processo ${process.pid} ouvindo em :${porta}`);

  process.on('SIGTERM', async () => {
    // Termina as requisições em andamento antes de fechar o pool.
    await servidor.stop();
    await sql.close({ timeout: 5 });
    process.exit(0);
  });
  // No terminal, o Ctrl+C chega a todos; quem decide é o principal.
  process.on('SIGINT', () => {});
}

if (process.env.ATENDER) await atender();
else await coordenar();
