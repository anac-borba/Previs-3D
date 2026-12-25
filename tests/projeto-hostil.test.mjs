import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';

const PAGINAS = [''];
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const servir = (pasta) => new Promise((ok) => {
  const s = createServer(async (req, res) => {
    const caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html');
    try { const corpo = await readFile(join(pasta, caminho)); res.writeHead(200, { 'content-type': TIPOS[extname(caminho)] ?? 'application/octet-stream' }); res.end(corpo); }
    catch { res.writeHead(404); res.end(); }
  }).listen(0, () => ok(s));
});

const M = `"><img src=x onerror="window.invadiu=1"><svg onload="window.invadiu=1">' onfocus='window.invadiu=1`;
const I = 'x" onerror="window.invadiu=1" y="';
const PROJETO = {
  formato: 'lumiere', versao: 1, titulo: M, criadoEm: M, atualizadoEm: M,
  planos: [
    { id: 'p1' + M, nome: M, camera: M, tipo: M, sujeito: M, notas: M, lente: M, quadro: I, focal: 35, hfov: 40, luzes: [{ id: M, tipo: 'principal', angulo: 10, altura: 2, distancia: 2, intensidade: 1, kelvin: 3200 }] },
    { id: 'p2', nome: M, focal: M, hfov: M, proporcao: M, posicao: [M, M, M], rotacao: [M, M, M] },
  ],
  filmes: [{ id: 'f1' + M, titulo: M, diretor: M, ano: M, fotografia: M, pais: M, notas: M, tags: [M], criadoEm: M }],
  referencias: [{ id: 'r1' + M, filme: 'f1' + M, nome: M, imagem: I, origem: M }, { id: 'r2', nome: M, imagem: I, origem: 'caderno' }],
  analises: [
    { id: 'a1' + M, filme: 'f1' + M, nome: M, ritmo: { planos: M, duracaoMedia: M, mediana: M }, silencio: M, proporcao: M, paleta: [I, M], luz: M, faixaDeCor: [I], exposicao: { media: M, contraste: M, zonas: [M] } },
    { id: 'a2' + M, nome: M, ritmo: { planos: 2, duracaoMedia: 3, mediana: 2 }, paleta: [I] },
  ],
  looks: [{ id: 'l1' + M, nome: M, espacoEntrada: M, espacoSaida: M }],
  comparacoes: [{ id: 'c1' + M, filme: 'f1' + M, takeA: M, takeB: M, diferencas: [{ tipo: M, x: 1, y: 1, largura: 1, altura: 1 }] }],
  extras: { previs: { camera: { sensor: M, focal: M, proporcao: M }, itens: [{ id: 1, tipo: 'ator', nome: M, x: 0, z: 0, rot: 0, cor: I, altura: 1.7 }, { id: M, tipo: 'luz', nome: M, x: M, z: 0 }, null] } },
};

test('um arquivo de projeto hostil não coloca código na página', { timeout: 120000 }, async () => {
  const servidor = await servir('site');
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const pagina of PAGINAS) {
      const p = await b.newPage({ locale: 'pt-BR' });
      const erros = [];
      p.on('pageerror', (e) => erros.push(e.message));
      p.on('console', (m) => { if (/Content Security Policy/.test(m.text())) erros.push(m.text()); });
      await p.addInitScript((t) => localStorage.setItem('lumiere:projeto', t), JSON.stringify(PROJETO));
      await p.goto(`http://localhost:${servidor.address().port}/${pagina}`);
      await p.locator('#lm-contagem', { hasText: 'itens' }).waitFor({ state: 'attached' });
      await p.waitForTimeout(800);
      const marcas = await p.evaluate(() => [window.invadiu ?? 0, document.querySelectorAll('[onerror],[onload],[onfocus]').length]);
      assert.deepEqual(marcas, [0, 0], pagina || 'página inicial');
      assert.deepEqual(erros, [], pagina || 'página inicial');
      await p.close();
    }
  } finally { await b.close(); servidor.close(); }
});
