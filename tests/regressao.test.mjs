import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const servir = (pasta) => new Promise((ok) => {
  const s = createServer(async (req, res) => {
    const caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html');
    try { const corpo = await readFile(join(pasta, caminho)); res.writeHead(200, { 'content-type': TIPOS[extname(caminho)] ?? 'application/octet-stream' }); res.end(corpo); }
    catch { res.writeHead(404); res.end(); }
  }).listen(0, () => ok(s));
});
const BASE = 'tests/referencia-visual.json';
const grade = (seletor) => (sel) => {
  const fonte = document.querySelector(sel);
  const cv = document.createElement('canvas'); cv.width = 12; cv.height = 6;
  const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(fonte, 0, 0, 12, 6);
  return Array.from(g.getImageData(0, 0, 12, 6).data).filter((_, i) => i % 4 !== 3);
};

test('regressão visual: a cena de exemplo vista pela câmera, com e sem a luz do sol, continua igual (grade 12×6, tolerância 12/255)', async () => {
  const servidor = await servir('site');
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const p = await b.newPage({ bypassCSP: true, locale: 'pt-BR', viewport: { width: 1360, height: 860 }, colorScheme: 'dark' });
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.waitForSelector('html[data-pronto]');
    const medir = async (seletor) => {
      let antes = '';
      for (let i = 0; i < 60; i++) {
        await p.waitForTimeout(400);
        const agora = await p.evaluate(grade(), seletor);
        if (JSON.stringify(agora) === antes && new Set(agora).size > 1) return agora;
        antes = JSON.stringify(agora);
      }
      throw new Error('a cena não parou de mudar em 24 s');
    };
    const atual = {};
    atual.camera = await medir('#cCam');
    await p.click('[data-painel=sol]');
    await p.check('#solAtivo');
    await p.fill('#data', '2026-12-21'); await p.dispatchEvent('#data', 'input');
    await p.fill('#hora', '17:40'); await p.dispatchEvent('#hora', 'input');
    atual.sol = await medir('#cCam');
    if (!existsSync(BASE) || process.env.ATUALIZAR_REFERENCIA) { await writeFile(BASE, JSON.stringify(atual)); return; }
    const ref = JSON.parse(await readFile(BASE, 'utf8'));
    for (const k of Object.keys(ref)) {
      const pior = Math.max(...ref[k].map((v, i) => Math.abs(v - atual[k][i])));
      assert.ok(pior <= 12, `${k}: diferença máxima ${pior}/255`);
    }
  } finally {
    await b.close();
    servidor.close();
  }
});
