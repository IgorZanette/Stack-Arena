// API do Stack-Arena em Node, com Express e pg. Faz parte do experimento que
// compara frameworks: o resto é o mesmo da versão com Fastify, em impls/node.
import { iniciar } from '../../node/src/processos.ts';
import { servir } from './api.ts';

await iniciar(servir);
