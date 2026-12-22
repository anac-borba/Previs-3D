const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../optica.js');
const perto = (a, b, tol = 0.1) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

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
  assert.equal(O.tipoDePlano(0.2), 'Plano detalhe');
  assert.equal(O.tipoDePlano(0.5), 'Close');
  assert.equal(O.tipoDePlano(1.2), 'Plano médio');
  assert.equal(O.tipoDePlano(2.5), 'Plano inteiro');
  assert.equal(O.tipoDePlano(10), 'Plano geral');
  assert.equal(O.tipoDePlano(0), null);
});
test('Super 35 tem fator de corte de ~1,45 na mesma proporção', () => {
  perto(O.focalEquivalenteFF(35, O.SENSORES['Super 35'], 1.85), 35 * 36 / 24.89, 0.01);
});
