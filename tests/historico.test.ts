import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarHistorico } from '../src/historico';

function montar() {
  let v = { n: 0, lista: [] as number[] };
  const h = criarHistorico(() => v, (x) => { v = x; }, () => {}, 3);
  return { h, mudar: (n: number) => { v = { ...v, n }; h.registrar(); }, ver: () => v.n, sujar: (n: number) => { v = { ...v, n }; } };
}

test('desfaz e refaz na ordem, e um passo novo apaga o que dava para refazer', () => {
  const { h, mudar, ver } = montar();
  mudar(1); mudar(2);
  assert.ok(h.desfazer()); assert.equal(ver(), 1);
  assert.ok(h.desfazer()); assert.equal(ver(), 0);
  assert.equal(h.desfazer(), false);
  assert.ok(h.refazer()); assert.equal(ver(), 1);
  mudar(9);
  assert.equal(h.podeRefazer(), false);
  h.desfazer(); assert.equal(ver(), 1);
});

test('mudança ainda não registrada entra antes de desfazer, e mudança igual não vira passo', () => {
  const { h, mudar, ver, sujar } = montar();
  mudar(1); mudar(1); sujar(5);
  h.desfazer(); assert.equal(ver(), 1);
  h.desfazer(); assert.equal(ver(), 0);
  assert.equal(h.podeDesfazer(), false);
});

test('guarda só os últimos passos', () => {
  const { h, mudar, ver } = montar();
  for (let i = 1; i <= 10; i++) mudar(i);
  while (h.desfazer());
  assert.equal(ver(), 7);
});
