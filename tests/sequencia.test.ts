import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duracaoDe, enquadrar, montarSequencia, trechoEm } from '../src/sequencia';

const plano = (id: string, duracao?: number) => ({ id, nome: id, movimento: duracao === undefined ? null : { posicao: [0, 0, 0] as [number, number, number], rotacao: [0, 0, 0] as [number, number, number], duracao } });

test('a sequência soma as durações, e o tempo cai no plano certo', () => {
  const { trechos, total } = montarSequencia([plano('a'), plano('b', 5), plano('c')], { c: 2 });
  assert.equal(total, 10);
  assert.deepEqual(trechos.map((t) => t.inicio), [0, 3, 8]);
  assert.deepEqual(trechoEm(trechos, 0), { indice: 0, fracao: 0 });
  assert.deepEqual(trechoEm(trechos, 3), { indice: 1, fracao: 0 });
  assert.deepEqual(trechoEm(trechos, 5.5), { indice: 1, fracao: 0.5 });
  assert.deepEqual(trechoEm(trechos, 10), { indice: 2, fracao: 1 });
});

test('duração estranha vinda de um arquivo não quebra a sequência', () => {
  for (const v of ['9', NaN, -2, Infinity, null, {}]) assert.equal(duracaoDe(plano('a'), { a: v }), 3);
  assert.equal(duracaoDe(plano('a'), 'texto'), 3);
  assert.equal(duracaoDe(plano('constructor'), {}), 3);
  assert.equal(duracaoDe(plano('a'), { a: 9999 }), 60);
});

test('o plano entra inteiro na tela, no meio', () => {
  assert.deepEqual(enquadrar(1000, 500, 1), { x: 250, y: 0, w: 500, h: 500 });
  assert.deepEqual(enquadrar(1000, 1000, 2), { x: 0, y: 250, w: 1000, h: 500 });
});
