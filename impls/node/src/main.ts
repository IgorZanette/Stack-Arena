// API do Stack-Arena em Node, com Fastify e pg.
import { servir } from './api.ts';
import { iniciar } from './processos.ts';

await iniciar(servir);
