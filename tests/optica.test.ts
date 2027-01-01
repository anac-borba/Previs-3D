import test from 'node:test';
import assert from 'node:assert/strict';
import * as O from '../src/optica.ts';
const perto = (a: number, b: number, tol = 0.1) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

test('50 mm em Full Frame 3:2 tem campo horizontal de ~39,6°', () => {
  perto(O.campoDeVisao(50, O.SENSORES['Full Frame'], 1.5).horizontal, 39.6);
});
test('proporção mais larga que o sensor corta a altura', () => {
  const [w, h] = O.areaUtil([36, 24], 2.39);
  perto(w, 36, 1e-9); perto(h, 36 / 2.39, 1e-9);
});
test('proporção mais alta que o sensor corta a largura', () => {
  const [w, h] = O.areaUtil([36, 24], 4 / 3);
  perto(h, 24, 1e-9); perto(w, 32, 1e-9);
});
test('lente mais longa fecha o campo', () => {
  const s = O.SENSORES['Super 35'];
  assert.ok(O.campoDeVisao(85, s, 1.85).vertical < O.campoDeVisao(35, s, 1.85).vertical);
});
test('altura do quadro cresce com a distância', () => {
  perto(O.alturaDoQuadro(2, 90), 4, 1e-9);
  perto(O.alturaDoQuadro(4, 90), 8, 1e-9);
});
test('classificação dos planos', () => {
  assert.equal(O.tipoDePlano(0.2), 'detalhe');
  assert.equal(O.tipoDePlano(0.5), 'close');
  assert.equal(O.tipoDePlano(1.2), 'medio');
  assert.equal(O.tipoDePlano(2.5), 'inteiro');
  assert.equal(O.tipoDePlano(10), 'geral');
  assert.equal(O.tipoDePlano(0), null);
});
test('Super 35 tem fator de corte de ~1,45 na mesma proporção', () => {
  perto(O.focalEquivalenteFF(35, O.SENSORES['Super 35'], 1.85), 35 * 36 / 24.89, 0.01);
});

test('anamórfica 2x num sensor 4:3 entrega 2,39:1 com o dobro do campo horizontal', () => {
  const s: O.Sensor = [28.25, 21.19];
  const plano = O.campoDeVisao(50, s, 2.39), ana = O.campoDeVisao(50, s, 2.39, 2);
  assert.ok(ana.horizontal > plano.horizontal * 1.6, `${ana.horizontal} vs ${plano.horizontal}`);
});
test('o jogo de lentes arredonda para a focal real mais próxima', () => {
  const sig = O.LENTES.find((l) => l.id === 'signature')!;
  assert.equal(O.focalMaisProxima(sig, 33), 35);
  assert.equal(O.focalMaisProxima(O.LENTES[0], 33), 33);
});
test('movimento de câmera começa e termina nos pontos marcados e é suave no meio', () => {
  assert.deepEqual(O.interpolarMovimento([0, 0], [10, 20], 0), [0, 0]);
  assert.deepEqual(O.interpolarMovimento([0, 0], [10, 20], 1), [10, 20]);
  assert.deepEqual(O.interpolarMovimento([0, 0], [10, 20], 0.5), [5, 10]);
  assert.ok(O.interpolarMovimento([0], [10], 0.1)[0] < 1);
});
test('todas as câmeras do catálogo têm sensor plausível', () => {
  for (const c of O.CAMERAS) assert.ok(c.sensor[0] > 5 && c.sensor[0] < 60 && c.sensor[1] > 4 && c.sensor[1] < 40, c.nome);
});

test('o ângulo medido num quadro volta à mesma focal em qualquer sensor', () => {
  for (const nome of Object.keys(O.SENSORES)) for (const a of Object.values(O.PROPORCOES))
    perto(O.focalDoAngulo(O.campoDeVisao(35, O.SENSORES[nome], a).horizontal, O.SENSORES[nome], a), 35, 1e-6);
  assert.equal(O.proporcaoMaisProxima(1.34), '4:3');
  assert.equal(O.proporcaoMaisProxima(2.2), '2.39:1');
});
