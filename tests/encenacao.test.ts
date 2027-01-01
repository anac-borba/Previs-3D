import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as O from '../src/optica';
import { borrao, circuloDeConfusao, hiperfocal, zonaNitida } from '../src/foco';
import { equipamento, interpolarRota } from '../src/rota';
import { cobertura, ladoDoEixo } from '../src/dialogo';
import { orientacao, volta } from '../src/visor';

const perto = (a: number, b: number, tol: number, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} ${a} ≠ ${b}`);

test('foco: 50 mm T2.8 a 3 m em full frame dá a zona das tabelas', () => {
  const z = zonaNitida(50, 2.8, 3, 0.03);
  perto(z.perto, 2.73, 0.02); perto(z.longe, 3.33, 0.02);
  const h = hiperfocal(50, 2.8, 0.03) / 1000;
  perto(h, 29.81, 0.02);
  assert.equal(zonaNitida(50, 2.8, h + 0.01, 0.03).longe, Infinity);
  perto(zonaNitida(50, 2.8, h, 0.03).perto, h / 2, 0.05);
});

test('foco: o borrão na beira da zona nítida é o círculo de confusão', () => {
  const coc = circuloDeConfusao(O.SENSORES['Super 35']), z = zonaNitida(75, 2, 2.4, coc);
  perto(borrao(75, 2, 2.4, z.perto), coc, 1e-4); perto(borrao(75, 2, 2.4, z.longe), coc, 1e-4);
  assert.equal(borrao(75, 2, 2.4, 2.4), 0);
});

test('rota: passa pelos pontos marcados e, com dois, é igual ao movimento antigo', () => {
  const a = [0, 1.5, 4, 0, 0, 0, 35], b = [2, 1.5, 2, 30, -5, 0, 50], c = [3, 2, -1, 80, 0, 0, 50];
  for (const t of [0, 0.2, 0.5, 0.9, 1]) interpolarRota([a, b], t).forEach((v, i) => perto(v, O.interpolarMovimento(a, b, t)[i], 1e-9));
  const am = Array.from({ length: 2001 }, (_, i) => interpolarRota([a, b, c], i / 2000));
  assert.deepEqual(am[0], a);
  c.forEach((v, i) => perto(am[2000][i], v, 1e-9));
  assert.ok(Math.min(...am.map((p) => Math.hypot(p[0] - b[0], p[2] - b[2]))) < 0.01);
  assert.ok(am.every((p, i) => !i || Math.hypot(p[0] - am[i - 1][0], p[2] - am[i - 1][2]) < 0.01), 'sem saltos');
});

test('equipamento: reconhece tripé, trilho, grua e zoom, e mede a folga até a parede', () => {
  const p = (x: number, y: number, z: number, pan = 0, f = 35) => [x, y, z, pan, 0, 0, f];
  assert.equal(equipamento([p(0, 1.5, 0), p(0, 1.5, 0, 40)], 3, null).tipo, 'tripe');
  assert.equal(equipamento([p(0, 1.5, 0), p(0, 1.5, 0, 0, 80)], 3, null).tipo, 'zoom');
  const t = equipamento([p(-1.5, 1.5, 0), p(1.5, 1.5, 0)], 3, { largura: 4, profundidade: 4, altura: 2.6 });
  assert.equal(t.tipo, 'trilho'); assert.equal(t.trilho, 4); perto(t.percurso, 3, 1e-6); perto(t.velocidade, 1.5, 0.02); perto(t.folga!, 0.5, 1e-6);
  const g = equipamento([p(0, 1, 0), p(0, 3, 1)], 4, { largura: 4, profundidade: 4, altura: 2.6 });
  assert.equal(g.tipo, 'grua'); assert.ok(g.folga! < 0);
});

test('diálogo: a cobertura fica toda de um lado e enquadra quem deve', () => {
  const a = { x: -0.8, z: 0.3, olhos: 1.6 }, b = { x: 0.9, z: -0.4, olhos: 1.7 }, s = O.CAMERAS[0].sensor;
  for (const lado of [1, -1]) for (const serie of O.LENTES.slice(0, 3)) {
    const planos = cobertura(a, b, lado, s, 2.39, serie);
    assert.equal(planos.length, 5);
    for (const p of planos) {
      assert.equal(ladoDoEixo(a, b, p), lado, p.tipo);
      const cam = new THREE.PerspectiveCamera(O.campoDeVisao(p.focal, s, 2.39).vertical, 2.39, 0.05, 100);
      cam.position.set(p.x, p.altura, p.z);
      cam.rotation.set((p.tilt * Math.PI) / 180, (p.pan * Math.PI) / 180, 0, 'YXZ');
      cam.updateMatrixWorld(); (cam as any).matrixWorldInverse.copy(cam.matrixWorld).invert();
      const ver = (q: typeof a) => { const v = new THREE.Vector3(q.x, q.olhos, q.z).project(cam); return Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95 && v.z < 1; };
      const quem = { geral: [a, b], ombroA: [b], closeB: [b], ombroB: [a], closeA: [a] }[p.tipo];
      assert.ok(quem.every(ver), `${p.tipo} ${serie.id}`);
    }
  }
  assert.equal(ladoDoEixo(a, b, a), 0);
});

test('visor: o celular em pé aponta para a frente e acompanha o giro', () => {
  const o = orientacao(0, 90, 0);
  perto(o.pan, 0, 1e-6); perto(o.tilt, 0, 1e-6); perto(o.roll, 0, 1e-6);
  perto(orientacao(30, 90, 0).pan, 30, 1e-6);
  perto(orientacao(0, 110, 0).tilt, 20, 1e-6);
  assert.equal(volta(190), -170); assert.equal(volta(-190), 170);
});
