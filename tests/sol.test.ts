import test from 'node:test';
import assert from 'node:assert/strict';
import { posicaoDoSol, faseDaLuz, direcaoNaCena } from '../src/sol.ts';

const REFERENCIA: [number, number, string, number, number][] = [
  [-16.6869, -49.2648, '2026-12-21T15:00:00Z', 82.372, 152.808],
  [-16.6869, -49.2648, '2026-06-21T21:00:00Z', -2.391, 293.771],
  [51.48, 0, '2026-06-21T12:00:00Z', 61.964, 179.124],
  [40.7, -74, '2026-03-20T13:30:00Z', 26.924, 115.898],
  [35.68, 139.69, '2026-10-01T23:00:00Z', 27.167, 116.873],
];

test('posição do sol bate com o pysolar em 5 lugares e datas (erro < 0,5°)', () => {
  for (const [lat, lon, quando, el, az] of REFERENCIA) {
    const p = posicaoDoSol(new Date(quando), lat, lon);
    assert.ok(Math.abs(p.elevacao - el) < 0.5, `${quando} elevação ${p.elevacao} vs ${el}`);
    assert.ok(Math.abs(p.azimute - az) < 0.5, `${quando} azimute ${p.azimute} vs ${az}`);
  }
});

test('fases da luz', () => {
  assert.equal(faseDaLuz(-10), 'noite');
  assert.equal(faseDaLuz(-3), 'hora-azul');
  assert.equal(faseDaLuz(3), 'hora-dourada');
  assert.equal(faseDaLuz(40), 'dia');
});

test('sol a pino aponta para cima; sol a leste no horizonte aponta para +x', () => {
  const cima = direcaoNaCena({ azimute: 0, elevacao: 90 });
  assert.ok(Math.abs(cima[1] - 1) < 1e-9);
  const leste = direcaoNaCena({ azimute: 90, elevacao: 0 });
  assert.ok(Math.abs(leste[0] - 1) < 1e-9 && Math.abs(leste[1]) < 1e-9);
});
