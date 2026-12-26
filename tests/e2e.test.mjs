import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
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

test('troca câmera e lente, liga o sol, grava um movimento, salva planos e exporta o PDF', async () => {
  const servidor = await servir('site');
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const p = await b.newPage({ bypassCSP: true, locale: 'pt-BR', viewport: { width: 1360, height: 860 } });
    const erros = [];
    p.on('pageerror', (e) => erros.push(e.message));
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.waitForSelector('html[data-pronto]');
    await p.selectOption('#sensor', 'alexa-mini-lf');
    await p.selectOption('#lente', 'master-anamorphic');
    assert.match(await p.textContent('#hud'), /anamórfica 2x/);
    assert.equal(await p.inputValue('#proporcao'), '2.39:1');
    await p.click('[data-painel=sol]');
    await p.check('#solAtivo');
    await p.fill('#hora', '17:45');
    await p.dispatchEvent('#hora', 'input');
    assert.match(await p.textContent('#hud'), /Sol -?\d/);
    await p.click('[data-painel=movimento]');
    await p.click('#marcarInicio');
    await p.fill('#pan', '30'); await p.dispatchEvent('#pan', 'input');
    await p.click('#marcarFim');
    assert.ok(!(await p.isDisabled('#tocar')));
    await p.click('[data-painel=luz]');
    await p.selectOption('#esquema', 'tresPontos');
    await p.click('#montarLuz');
    await p.waitForFunction(() => /Contraste \d/.test(document.querySelector('#hud').textContent));
    const svg = p.waitForEvent('download');
    await p.click('#baixarPlanta');
    let planta = ''; for await (const c of await (await svg).createReadStream()) planta += c;
    assert.match(planta, /^<svg/); assert.match(planta, /Principal/); assert.match(planta, /Contraluz/);
    await p.click('#salvarPlano');
    await p.click('#salvarPlano');
    await p.waitForFunction(() => document.querySelectorAll('#storyboard .cartao').length === 2);
    await p.click('#verOrdem');
    assert.match(await p.textContent('#ordem'), /2 planos em 1 posições/);
    const csv = p.waitForEvent('download');
    await p.click('#exportarCsv');
    let lista = ''; for await (const c of await (await csv).createReadStream()) lista += c;
    assert.match(lista, /Plano;Posição;Escala/);
    const otio = p.waitForEvent('download');
    await p.click('#exportarOtio');
    let linha = ''; for await (const c of await (await otio).createReadStream()) linha += c;
    const clips = JSON.parse(linha).tracks.children[0].children;
    assert.equal(clips.length, 2); assert.equal(clips[0].metadata.lumiere.setup, 1); assert.match(lista, /Principal 3200K/);
    const projeto = JSON.parse(await p.evaluate(() => localStorage.getItem('lumiere:projeto')));
    assert.equal(projeto.planos.length, 2);
    assert.equal(projeto.planos[0].anamorfico, 2);
    assert.ok(projeto.planos[0].luzes.filter((l) => l.tipo === 'contraluz').length >= 1);
    assert.ok(projeto.planos[0].movimento.duracao > 0);
    assert.match(projeto.planos[0].quadro, /^data:image\/jpeg/);
    const download = p.waitForEvent('download');
    await p.click('#exportarPdf');
    const arquivo = await download;
    let dados = Buffer.alloc(0); for await (const c of await arquivo.createReadStream()) dados = Buffer.concat([dados, c]);
    assert.equal(dados.subarray(0, 8).toString('latin1'), '%PDF-1.4');
    await p.click('#lm-idioma');
    assert.equal(await p.textContent('[data-t="salvarPlano"]'), 'Save shot');
    assert.deepEqual(erros, []);
  } finally {
    await b.close();
    servidor.close();
  }
});

test('salvar um plano logo depois de mexer na câmera não perde o plano', { timeout: 60000 }, async () => {
  const servidor = await servir('site');
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const p = await b.newPage({ locale: 'pt-BR', viewport: { width: 1360, height: 860 } });
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.locator('html[data-pronto]').waitFor();
    await p.waitForTimeout(1000);
    await p.evaluate(() => {
      const focal = document.querySelector('#focal');
      focal.value = '50';
      focal.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#salvarPlano').click();
    });
    await p.waitForTimeout(1200);
    const projeto = JSON.parse(await p.evaluate(() => localStorage.getItem('lumiere:projeto')));
    assert.equal(projeto.planos.length, 1);
    assert.equal(projeto.extras.previs.camera.focal, 50);
  } finally { await b.close(); servidor.close(); }
});

test('quadro de referência: aparece ao lado, vai para cima do set, fica salvo e sai', { timeout: 180000 }, async () => {
  const servidor = await servir('site');
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const p = await b.newPage({ locale: 'pt-BR', viewport: { width: 1360, height: 860 } }), erros = [];
    p.on('pageerror', (e) => erros.push(e.message));
    const abrir = async () => { await p.goto(`http://localhost:${servidor.address().port}/`); await p.waitForSelector('html[data-pronto]'); };
    await abrir();
    await p.click('[data-painel=referencia]');
    await p.waitForSelector('#vRef:not([hidden])');
    await p.click('#refRemover');
    await p.setInputFiles('#refArquivo', { name: 'ruim.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nada') });
    await p.waitForSelector('.lm-aviso.on');
    assert.ok(await p.isHidden('#vRef'));
    await p.setInputFiles('#refArquivo', 'docs/tela.png');
    await p.waitForSelector('#vRef:not([hidden])');
    const [ref, cam] = await Promise.all(['#vRef', '#vCam'].map((s) => p.locator(s).boundingBox()));
    assert.ok(ref.x + ref.width <= cam.x + 1);
    await p.click('#trocarVistas');
    const [set, camera] = await Promise.all(['#vSet', '#vCam'].map((s) => p.locator(s).boundingBox()));
    assert.ok(set.width > 1300 && camera.width < 340 && camera.x > set.x, JSON.stringify({ set, camera }));
    await p.click('#trocarVistas');
    await p.selectOption('#refModo', 'sobre');
    assert.ok(await p.isHidden('#vRef') && await p.isVisible('#refSobre'));
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('lumiere:projeto') ?? '{}').extras?.previs?.referencia?.modo === 'sobre');
    await abrir();
    assert.ok(await p.isVisible('#refSobre'));
    await p.click('[data-painel=referencia]');
    await p.click('#refRemover');
    assert.ok(await p.isHidden('#refSobre'));
    assert.deepEqual(erros, []);
  } finally { await b.close(); servidor.close(); }
});

test('sem suporte a 3D, a Previs avisa e o resto continua funcionando', { timeout: 60000 }, async () => {
  const servidor = await servir('site');
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--disable-gpu', '--disable-3d-apis'] });
  try {
    const p = await b.newPage({ locale: 'pt-BR', viewport: { width: 1190, height: 600 } }), erros = [];
    p.on('pageerror', (e) => erros.push(e.message));
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.waitForSelector('html[data-pronto]');
    assert.match(await p.textContent('#sem3d:not([hidden])'), /sem suporte a 3D/);
    assert.match(await p.textContent('#hud'), /HFOV/);
    const [hud, vistas] = await Promise.all(['#hud', '#vistas'].map((s) => p.locator(s).boundingBox()));
    assert.ok(hud.y >= vistas.y + vistas.height - 1);
    assert.deepEqual(erros, []);
  } finally { await b.close(); servidor.close(); }
});
