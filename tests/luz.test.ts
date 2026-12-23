import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ESQUEMAS, posicionar, iluminancia, razaoDeContraste, diagramaSvg } from '../src/luz.ts';

const sujeito = { x: 0, z: 0 }, camera = { x: 0, z: 4 }, rosto = { x: 0, y: 1.6, z: 0 };

test('posiciona a luz pelo ângulo em relação ao eixo da câmera', () => {
  assert.deepEqual(posicionar({ ...ESQUEMAS.tresPontos[0], angulo: 0, distancia: 2 }, sujeito, camera), { x: 0, z: 2 });
  const p = posicionar({ ...ESQUEMAS.tresPontos[0], angulo: 90, distancia: 2 }, sujeito, camera);
  assert.ok(Math.abs(p.x - 2) < 0.01 && Math.abs(p.z) < 0.01);
});

test('contraluz não ilumina o rosto visto pela câmera', () => {
  const pos = posicionar(ESQUEMAS.tresPontos[2], sujeito, camera);
  assert.equal(iluminancia({ ...pos, altura: 2.8, intensidade: 2, kelvin: 3200 }, rosto, camera), 0);
});

test('três pontos dá uma razão de contraste entre 2:1 e 8:1', () => {
  const luzes = ESQUEMAS.tresPontos.map((d) => ({ ...posicionar(d, sujeito, camera), altura: d.altura, intensidade: d.intensidade, kelvin: d.kelvin }));
  const r = razaoDeContraste(luzes, rosto, camera)!;
  assert.ok(r.razao > 2 && r.razao < 8, String(r.razao));
  const rembrandt = ESQUEMAS.rembrandt.map((d) => ({ ...posicionar(d, sujeito, camera), altura: d.altura, intensidade: d.intensidade, kelvin: d.kelvin }));
  assert.ok(razaoDeContraste(rembrandt, rosto, camera)!.razao > r.razao);
  assert.equal(razaoDeContraste([], rosto, camera), null);
});

test('diagrama em SVG com câmera, ator e luzes', () => {
  const svg = diagramaSvg([
    { tipo: 'ator', nome: 'Isak', x: 0, z: 0, rot: 0, cor: '#c96' },
    { tipo: 'luz', nome: 'Principal', x: 1.5, z: 1.5, rot: 0, corLuz: '#ffb', mira: [0, 1.6, 0] },
  ], { x: 0, z: 4, pan: 0, hfov: 40, rotulo: '50 mm' }, 'Planta de luz', (i) => i.nome);
  assert.match(svg, /^<svg/);
  assert.match(svg, /Isak/);
  assert.match(svg, /Principal/);
  assert.equal((svg.match(/<circle/g) ?? []).length, 2);
});
