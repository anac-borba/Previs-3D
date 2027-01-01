import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import * as pw from 'playwright-core';

const NAVEGADOR = process.env.NAVEGADOR ?? 'chromium';
const CHROMIUM = { executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] };
const abrirNavegador = () => pw[NAVEGADOR].launch(NAVEGADOR === 'chromium' ? CHROMIUM : {});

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
  const b = await abrirNavegador();
  try {
    const p = await b.newPage({ bypassCSP: true, locale: 'pt-BR', viewport: { width: 1360, height: 860 } });
    const erros = [];
    p.on('pageerror', (e) => !/^ResizeObserver loop/.test(e.message) && erros.push(e.message));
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
    const usd = p.waitForEvent('download');
    await p.click('#exportarUsd');
    let cena = ''; for await (const c of await (await usd).createReadStream()) cena += c;
    assert.match(cena, /^#usda 1\.0/); assert.match(cena, /def Camera "plano_2"/); assert.match(cena, /SphereLight/);
    if (process.env.USD_SAIDA) { await writeFile(process.env.USD_SAIDA, cena); await writeFile(process.env.USD_SAIDA + '.json', JSON.stringify(await p.evaluate(() => { for (const k of Object.keys(localStorage)) { const v = localStorage.getItem(k); if (v?.includes('"planos"')) return JSON.parse(v); } return null; }))); }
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
  const b = await abrirNavegador();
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
  const b = await abrirNavegador();
  try {
    const p = await b.newPage({ locale: 'pt-BR', viewport: { width: 1360, height: 860 } }), erros = [];
    p.on('pageerror', (e) => !/^ResizeObserver loop/.test(e.message) && erros.push(e.message));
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

test('sem suporte a 3D, a Previs avisa e o resto continua funcionando', { timeout: 60000, skip: NAVEGADOR !== 'chromium' }, async () => {
  const servidor = await servir('site');
  const b = await pw[NAVEGADOR].launch(NAVEGADOR === 'chromium' ? { ...CHROMIUM, args: ['--disable-gpu', '--disable-3d-apis'] } : {});
  try {
    const p = await b.newPage({ locale: 'pt-BR', viewport: { width: 1190, height: 600 } }), erros = [];
    p.on('pageerror', (e) => !/^ResizeObserver loop/.test(e.message) && erros.push(e.message));
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.waitForSelector('html[data-pronto]');
    assert.match(await p.textContent('#sem3d:not([hidden])'), /sem suporte a 3D/);
    assert.match(await p.textContent('#hud'), /HFOV/);
    const [hud, vistas] = await Promise.all(['#hud', '#vistas'].map((s) => p.locator(s).boundingBox()));
    assert.ok(hud.y >= vistas.y + vistas.height - 1);
    assert.deepEqual(erros, []);
  } finally { await b.close(); servidor.close(); }
});

test('réguas da câmera: arrastar, soltar com impulso, limite, toque, teclado e lente fixa', { timeout: 180000 }, async () => {
  const servidor = await servir('site');
  const b = await pw[NAVEGADOR].launch(NAVEGADOR === 'chromium' ? { ...CHROMIUM, args: ['--disable-gpu', '--disable-3d-apis'] } : {});
  try {
    const p = await b.newPage({ locale: 'pt-BR', viewport: { width: 1300, height: 700 } }), erros = [];
    p.on('pageerror', (e) => !/^ResizeObserver loop/.test(e.message) && erros.push(e.message));
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.waitForSelector('html[data-pronto]');
    const valor = (id) => p.evaluate((i) => +document.getElementById(i).value, id);
    const arrastar = async (id, dx, { passos = 10, parar = true } = {}) => {
      const r = await p.locator(`.regua:has(#${id})`).boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      await p.mouse.move(x, y); await p.mouse.down();
      await p.mouse.move(x + dx, y, { steps: passos });
      if (parar) await p.waitForTimeout(120);
      const preso = await valor(id);
      await p.mouse.up();
      return preso;
    };
    const parado = async (id) => { let v = await valor(id); for (;;) { await p.waitForTimeout(250); const n = await valor(id); if (n === v) return n; v = n; } };

    await arrastar('roll', -80);
    assert.ok(Math.abs(await parado('roll') - 10) <= 1, `rolagem ${await valor('roll')}`);
    assert.equal(await p.textContent('#oRoll'), `${await valor('roll')}°`);

    const aoSoltar = await arrastar('pan', -60, { passos: 4, parar: false });
    assert.ok(await parado('pan') > aoSoltar, 'o impulso continua o giro');

    await arrastar('roll', -420);
    assert.equal(await parado('roll'), 30);

    const r = await p.locator('.regua:has(#tilt)').boundingBox();
    await p.mouse.click(r.x + r.width / 2 + 20, r.y + r.height / 2);
    assert.ok(Math.abs(await parado('tilt') + 8) <= 1, `inclinação ${await valor('tilt')}`);
    await p.keyboard.press('ArrowRight');
    assert.ok(Math.abs(await parado('tilt') + 7) <= 1);

    await p.selectOption('#lente', 'cne');
    await arrastar('focal', -90);
    assert.ok([14, 20, 24, 35, 50, 85, 135].includes(await parado('focal')) && await valor('focal') > 35);
    assert.equal(await p.textContent('#oFocal'), `${await valor('focal')} mm`);
    assert.deepEqual(erros, []);
  } finally { await b.close(); servidor.close(); }
});

test('desfazer, refazer, duplicar e cena vazia, com botão e com teclado', { timeout: 120000 }, async () => {
  const servidor = await servir('site');
  const b = await pw[NAVEGADOR].launch(NAVEGADOR === 'chromium' ? { ...CHROMIUM, args: ['--disable-gpu', '--disable-3d-apis'] } : {});
  try {
    const p = await b.newPage({ locale: 'pt-BR', viewport: { width: 1300, height: 760 } }), erros = [];
    p.on('pageerror', (e) => erros.push(e.message));
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.waitForSelector('html[data-pronto]');
    await p.waitForSelector('#vRef:not([hidden])');
    const nomes = () => p.$$eval('#lista li', (l) => l.map((x) => x.textContent));
    const inicio = await nomes();
    assert.ok(await p.isDisabled('#desfazer') && await p.isDisabled('#refazer'));
    await p.click('[data-painel=cena]');
    assert.ok(await p.isDisabled('#remover'));

    await p.click('#lista li:first-child');
    await p.click('#remover');
    assert.equal((await nomes()).length, inicio.length - 1);
    await p.click('#desfazer');
    assert.deepEqual(await nomes(), inicio);
    assert.ok(await p.isVisible('#vRef'), 'o quadro de referência não some ao desfazer');
    await p.click('#refazer');
    assert.equal((await nomes()).length, inicio.length - 1);
    await p.keyboard.press('Control+z');
    assert.deepEqual(await nomes(), inicio);

    await p.click('#lista li:first-child');
    await p.keyboard.press('Control+d');
    assert.equal((await nomes()).length, inicio.length + 1);
    await p.keyboard.press('Delete');
    assert.equal((await nomes()).length, inicio.length);

    await p.click('#lista li:first-child');
    await p.fill('#pNome', 'Rotwang');
    await p.keyboard.press('Backspace');
    assert.equal(await p.inputValue('#pNome'), 'Rotwan', 'apagar letra no nome não remove o ator');
    await p.keyboard.press('Tab');
    assert.ok((await nomes()).includes('Rotwan'));

    await p.fill('#pan', '30'); await p.dispatchEvent('#pan', 'input');
    await p.waitForTimeout(500);
    await p.click('#desfazer');
    assert.equal(await p.textContent('#oPan'), '0°');

    await p.click('#cenaVazia');
    assert.deepEqual(await nomes(), []);
    assert.ok(!(await p.isVisible('#vRef')));
    await p.click('#desfazer');
    assert.equal((await nomes()).length, inicio.length);
    assert.ok(await p.isVisible('#vRef'));

    await p.click('#cenaVazia');
    await p.waitForTimeout(900);
    await p.reload(); await p.waitForSelector('html[data-pronto]');
    assert.deepEqual(await nomes(), [], 'a cena vazia continua vazia depois de recarregar');
    assert.deepEqual(erros, []);
  } finally { await b.close(); servidor.close(); }
});

test('animatic: toca os planos em sequência, guarda a duração e baixa o vídeo', { timeout: 240000 }, async () => {
  const servidor = await servir('site');
  const b = await pw[NAVEGADOR].launch(NAVEGADOR === 'chromium' ? { ...CHROMIUM, args: ['--disable-gpu', '--disable-3d-apis'] } : {});
  try {
    const p = await b.newPage({ locale: 'pt-BR', viewport: { width: 1300, height: 760 }, acceptDownloads: true }), erros = [];
    p.on('pageerror', (e) => erros.push(e.message));
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.waitForSelector('html[data-pronto]');
    assert.ok(await p.isDisabled('#abrirAnimatic'));
    await p.click('#salvarPlano');
    await p.click('[data-painel=movimento]');
    await p.click('#marcarInicio');
    await p.fill('#pan', '30'); await p.dispatchEvent('#pan', 'input');
    await p.click('#marcarFim');
    await p.fill('#duracao', '1'); await p.dispatchEvent('#duracao', 'change');
    await p.click('#salvarPlano');
    const projeto = () => p.evaluate(() => JSON.parse(localStorage.getItem('lumiere:projeto')));
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('lumiere:projeto') ?? '{}').planos?.length === 2);
    const movido = (await projeto()).planos[1];
    assert.deepEqual([movido.rotacao[0], movido.movimento.rotacao[0]], [0, 30], 'o plano começa no início do movimento, não no fim');
    assert.equal(await p.textContent('#oPan'), '30°', 'salvar não tira a câmera do lugar');
    await p.click('[data-painel=movimento]');

    await p.click('#abrirAnimatic');
    assert.match(await p.textContent('#relogioAnimatic'), /0:00 \/ 0:04/);
    await p.fill('#duracaoAnimatic', '1'); await p.dispatchEvent('#duracaoAnimatic', 'change');
    assert.match(await p.textContent('#relogioAnimatic'), /\/ 0:02/);
    await p.waitForFunction(() => Object.values(JSON.parse(localStorage.getItem('lumiere:projeto')).extras.duracoes ?? {})[0] === 1);
    await p.click('#tocarAnimatic');
    await p.waitForFunction(() => document.querySelector('#faixasAnimatic i:nth-child(2)').classList.contains('atual'));
    await p.waitForFunction(() => document.getElementById('tocarAnimatic').textContent === 'Tocar');
    const espera = p.waitForEvent('download');
    await p.click('#gravarAnimatic');
    assert.match((await espera).suggestedFilename(), /^animatic\.(mp4|webm)$/);
    await p.focus('#tempoAnimatic');
    await p.keyboard.press('Escape');
    assert.ok(!(await p.isVisible('#animatic')));
    assert.deepEqual(erros, []);
  } finally { await b.close(); servidor.close(); }
});

test('recebe do Analisador o quadro com a lente, e desfazer volta à cena de antes', { timeout: 120000 }, async () => {
  const servidor = await servir('site');
  const b = await pw[NAVEGADOR].launch(NAVEGADOR === 'chromium' ? { ...CHROMIUM, args: ['--disable-gpu', '--disable-3d-apis'] } : {});
  try {
    const p = await b.newPage({ locale: 'pt-BR', viewport: { width: 1300, height: 760 } }), url = `http://localhost:${servidor.address().port}/`;
    await p.goto(url);
    await p.waitForSelector('html[data-pronto]');
    const antes = await p.textContent('#oFocal');
    await p.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 185; c.height = 100; c.getContext('2d').fillRect(0, 0, 185, 100);
      localStorage.setItem('lumiere:refazer', JSON.stringify({ imagem: c.toDataURL('image/jpeg'), proporcao: 1.86, hfov: 20, quando: Date.now() }));
    });
    await p.goto(url);
    await p.waitForFunction(() => document.getElementById('proporcao').value === '1.85:1');
    assert.ok(await p.isVisible('#vRef'));
    const mm = parseInt(await p.textContent('#oFocal'));
    assert.ok(mm >= 75 && mm <= 82, `lente ${mm}`);
    assert.equal(await p.evaluate(() => localStorage.getItem('lumiere:refazer')), null);
    await p.click('#desfazer');
    assert.equal(await p.textContent('#oFocal'), antes);
  } finally { await b.close(); servidor.close(); }
});
