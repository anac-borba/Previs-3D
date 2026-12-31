import test from 'node:test';
import assert from 'node:assert/strict';
import { ALCANCE, QUEDA, corLinear, gerarUsda, nomeador, radiancia, type CameraUsd } from '../src/usd';

const camera = (nome: string, quadros: number, dx = 0): CameraUsd => ({
  nome, rotulo: nome, janela: [24.89, 10.41], dados: { plano: 'a"b', setup: 1 },
  amostras: Array.from({ length: quadros }, (_, i) => ({ posicao: [i * dx, 1.5, 4], rotacao: [i * dx, -5, 0], focal: 35 })),
});
const cena = (cameras: CameraUsd[]) => gerarUsda({ titulo: 'Minha "cena"\ncom quebra', fps: 24, grupos: [], luzes: [], sol: null, cameras });

test('nomes viram identificadores válidos e não se repetem', () => {
  const nome = nomeador();
  assert.deepEqual(['Robô', 'robo', 'Plano 1', '1 · Close', '🎬', '', 'Ação/São_João'].map(nome), ['Robo', 'robo_2', 'Plano_1', '_1_Close', 'item', 'item_2', 'Acao_Sao_Joao']);
});

test('os planos vêm em sequência, sem buraco e sem sobrepor', () => {
  const u = cena([camera('a', 48), camera('b', 24, 0.1), camera('c', 1)]);
  assert.match(u, /endTimeCode = 73/);
  assert.deepEqual([...u.matchAll(/int (inicio|fim) = (\d+)/g)].map((m) => +m[2]), [1, 48, 49, 72, 73, 73]);
  assert.match(u, /49: \(0, 1\.5, 4\)/);
  assert.match(u, /72: \(2\.3, 1\.5, 4\)/);
});

test('câmera parada não repete o mesmo valor em cada quadro', () => {
  const u = cena([camera('a', 48)]);
  assert.doesNotMatch(u, /timeSamples/);
  assert.match(u, /float focalLength = 0\.35/);
  assert.match(u, /rotateZXY = \(-5, 0, 0\)/);
});

test('texto do projeto não escapa das aspas, e número inválido vira zero', () => {
  const u = cena([{ ...camera('a', 1), amostras: [{ posicao: [NaN, Infinity, 1], rotacao: [0, 0, 0], focal: 35 }] }]);
  assert.match(u, /doc = "Minha \\"cena\\" com quebra/);
  assert.match(u, /string plano = "a\\"b"/);
  assert.match(u, /xformOp:translate = \(0, 0, 1\)/);
});

test('a cor vai na escala linear', () => {
  assert.deepEqual(corLinear('#ffffff'), [1, 1, 1]);
  assert.equal(corLinear('#808080')[0].toFixed(3), '0.216');
});

test('a luz chega ao ponto de mira com a mesma força da página, perto ou longe e com qualquer tamanho de refletor', () => {
  for (const d of [1, 3.4, 8]) for (const raio of [0.12, 0.36]) {
    const noUsd = radiancia(1.6, d, raio) * (raio / d) ** 2, naPagina = 1.6 * (1 - d / ALCANCE) ** QUEDA;
    assert.ok(Math.abs(noUsd - naPagina) < 1e-9);
  }
  const u = gerarUsda({ titulo: '', fps: 24, grupos: [], cameras: [], luzes: [], sol: { direcao: [0, 1, 0], kelvin: 5600, intensidade: 2 }, ambiente: { cor: [0.4, 0.4, 0.5], intensidade: 0.07 } });
  assert.match(u, /intensity = 6\.28319/);
  assert.match(u, /def DomeLight "Ambiente"/);
});
