import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.map': 'application/json' };
const servir = (pasta) => new Promise((ok) => {
  const s = createServer(async (req, res) => {
    const caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html');
    try { const corpo = await readFile(join(pasta, caminho)); res.writeHead(200, { 'content-type': TIPOS[extname(caminho)] ?? 'application/octet-stream' }); res.end(corpo); }
    catch { res.writeHead(404); res.end(); }
  }).listen(0, () => ok(s));
});
const REGRAS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'];
const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

const PAGINAS = [
  {
    nome: 'a Previs',
    endereco: '',
    passos: [
      ['com um plano salvo', async (p) => { await p.click('#salvarPlano'); await p.waitForFunction(() => !document.querySelector('#exportarPdf').disabled); }],
      ['menu do projeto', async (p) => { await p.click('#lm-menu-botao'); }],
    ],
  },
];

for (const { nome, endereco, passos } of PAGINAS) {
  test(`acessibilidade: ${nome} passa no axe, no celular e no computador, no claro e no escuro`, { timeout: 180000 }, async () => {
    const servidor = await servir('site');
    const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
    const problemas = new Set();
    try {
      for (const viewport of [{ width: 390, height: 844 }, { width: 1360, height: 860 }]) {
        for (const colorScheme of ['light', 'dark']) {
          const p = await b.newPage({ bypassCSP: true, locale: 'pt-BR', viewport, colorScheme });
          await p.goto(`http://localhost:${servidor.address().port}/${endereco}`);
          await p.waitForSelector('html[data-pronto]');
          await p.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' });
          await p.addScriptTag({ content: axe });
          const conferir = async (estado) => {
            const achados = await p.evaluate(async (values) => (await window.axe.run(document, { runOnly: { type: 'tag', values } })).violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} (${n.failureSummary.split('\n')[1].trim()})`)), REGRAS);
            achados.forEach((a) => problemas.add(`${estado}, ${viewport.width}px, ${colorScheme}: ${a}`));
            const sobra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
            if (sobra > 1) problemas.add(`${estado}, ${viewport.width}px: a página rola ${sobra}px para o lado`);
          };
          await conferir('ao abrir');
          for (const [estado, passo] of passos) { await passo(p); await conferir(estado); }
          await p.close();
        }
      }
    } finally { await b.close(); servidor.close(); }
    assert.deepEqual([...problemas], []);
  });
}
