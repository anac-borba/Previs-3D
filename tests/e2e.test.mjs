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
    await p.click('[data-painel=exportar]');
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

const caixaGlb = () => {
  const p = new Float32Array([0, 0, 0, 2, 0, 0, 0, 4, 0, 0, 0, 2]), i = new Uint16Array([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]), bin = Buffer.concat([Buffer.from(p.buffer), Buffer.from(i.buffer)]);
  const j = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], buffers: [{ byteLength: bin.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 48 }, { buffer: 0, byteOffset: 48, byteLength: 24 }], accessors: [{ bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [2, 4, 2] }, { bufferView: 1, componentType: 5123, count: 12, type: 'SCALAR' }] };
  let t = Buffer.from(JSON.stringify(j)); t = Buffer.concat([t, Buffer.alloc((4 - (t.length % 4)) % 4, 32)]);
  const c = (n, tipo) => { const b = Buffer.alloc(8); b.writeUInt32LE(n, 0); b.writeUInt32LE(tipo, 4); return b; }, h = Buffer.alloc(12);
  h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + t.length + bin.length, 8);
  return Buffer.concat([h, c(t.length, 0x4e4f534a), t, c(bin.length, 0x004e4942), bin]);
};
const apito = () => {
  const n = 8000, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF'); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 3) * 8000), 44 + i * 2);
  return b;
};

test('encenação: foco, diálogo, cômodo, percurso, modelo 3D e som', { timeout: 240000 }, async () => {
  const servidor = await servir('site');
  const b = await pw[NAVEGADOR].launch(NAVEGADOR === 'chromium' ? { ...CHROMIUM, args: ['--disable-gpu', '--disable-3d-apis'] } : {});
  try {
    const contexto = await b.newContext({ locale: 'pt-BR', viewport: { width: 1300, height: 860 }, acceptDownloads: true }), p = await contexto.newPage(), erros = [];
    p.on('pageerror', (e) => erros.push(e.message));
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.waitForSelector('html[data-pronto]');
    const projeto = () => p.evaluate(() => JSON.parse(localStorage.getItem('lumiere:projeto')));

    await p.click('[data-painel=foco]');
    await p.selectOption('#abertura', '2');
    assert.ok(await p.isChecked('#desfoque'));
    await p.click('#focarAtor');
    assert.match(await p.textContent('#hud'), /T2, nítido de [\d,]+ a [\d,]+ m/);

    await p.click('[data-painel=dialogo]');
    await p.click('#eixoAtivo');
    await p.click('#montarCobertura');
    await p.waitForFunction(() => document.querySelectorAll('#storyboard .cartao').length === 5);
    assert.match(await p.textContent('#storyboard'), /Sobre o ombro de Inventor[\s\S]*Close de Robô/);
    assert.equal(await p.locator('.cartao .alerta').count(), 0, 'a cobertura respeita o eixo');
    await p.click('#inverterLado');
    assert.equal(await p.locator('.cartao .alerta').count(), 5);
    assert.match(await p.textContent('#hud'), /Cruza o eixo/);
    await p.click('#eixoAtivo');

    await p.click('[data-painel=comodo]');
    await p.click('#comodoAtivo');
    await p.fill('#comodoL', '5'); await p.dispatchEvent('#comodoL', 'change');
    await p.fill('#comodoP', '11'); await p.dispatchEvent('#comodoP', 'change');
    await p.click('[data-painel=movimento]');
    await p.click('#marcarInicio');
    const ir = (x, z) => p.evaluate(([a, c]) => { Object.assign(window.__previs.estado.camera, { x: a, z: c }); window.__previs.atualizarCamera(); }, [x, z]);
    await ir(1, 3); await p.click('#marcarPonto');
    await ir(2, 1); await p.click('#marcarFim');
    assert.match(await p.textContent('#estadoMov'), /Pede dolly com uns \d m de trilho.*Cabe no cômodo/);
    await ir(4, 1); await p.click('#marcarFim');
    assert.match(await p.textContent('#estadoMov'), /Não cabe no cômodo/);
    await p.fill('#duracao', '0.5'); await p.dispatchEvent('#duracao', 'change');
    await p.click('#tocar');
    await p.waitForTimeout(1500);
    await p.click('#limparMov');
    assert.ok(await p.isEnabled('#desfazer'));
    await p.click('#desfazer');
    assert.match(await p.textContent('#estadoMov'), /dolly/, 'desfazer volta a funcionar depois de tocar o movimento');
    await p.click('#limparMov');

    await p.click('[data-painel=cena]');
    await p.click('#lista li >> nth=0');
    await p.click('#pAndar');
    await p.fill('#pAte0', '2'); await p.dispatchEvent('#pAte0', 'input');
    await p.setInputFiles('#arquivoModelo', { name: 'pedra.glb', mimeType: 'model/gltf-binary', buffer: caixaGlb() });
    await p.waitForFunction(() => /pedra/.test(document.querySelector('#lista').textContent));
    await p.setInputFiles('#arquivoModelo', { name: 'ruim.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('nada') });
    await p.waitForFunction(() => /Não deu para ler esse modelo/.test(document.body.textContent));
    await p.click('[data-painel=cena]');
    await p.click('#salvarPlano');
    await p.waitForFunction(() => document.querySelectorAll('#storyboard .cartao').length === 6);
    await p.waitForTimeout(900);
    const salvo = await projeto(), ultimo = salvo.extras.planos3d[salvo.planos[5].id];
    assert.equal(ultimo.andam[0].para[0], 2);
    assert.ok(salvo.extras.previs.itens.some((i) => i.nome === 'pedra' && i.modelo && i.altura === 3));

    await p.click('#abrirAnimatic');
    await p.waitForSelector('#animatic:visible');
    await p.setInputFiles('#arquivoSom', { name: 'voz.wav', mimeType: 'audio/wav', buffer: apito() });
    await p.waitForFunction(() => document.getElementById('somAnimatic').textContent === 'Tirar o som');
    await p.click('#tocarAnimatic'); await p.waitForTimeout(500); await p.click('#tocarAnimatic');
    await p.click('#fecharAnimatic');
    await p.reload();
    await p.waitForSelector('html[data-pronto]');
    await p.click('#abrirAnimatic');
    await p.waitForFunction(() => document.getElementById('somAnimatic').textContent === 'Tirar o som');
    await p.click('#somAnimatic');
    assert.equal(await p.textContent('#somAnimatic'), 'Adicionar som');
    assert.deepEqual(erros, []);
  } finally { await b.close(); servidor.close(); }
});

test('tour: passa pelos passos, fecha com Esc e não volta sozinho', async () => {
  const servidor = await servir('site');
  const b = await pw[NAVEGADOR].launch(NAVEGADOR === 'chromium' ? CHROMIUM : {});
  try {
    const p = await b.newPage({ locale: 'pt-BR', viewport: { width: 1280, height: 800 } }), erros = [];
    p.on('pageerror', (e) => erros.push(e.message));
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.waitForSelector('html[data-pronto]');
    await p.click('#lm-ajuda');
    await p.waitForSelector('.lm-tour');
    const passos = Number((await p.textContent('.lm-tour small')).split('/')[1]), textos = new Set();
    for (let i = 0; i < passos; i++) {
      textos.add(await p.textContent('.lm-tour p'));
      assert.equal(await p.locator('.lm-alvo').count(), 1);
      const q = await p.locator('.lm-tour').boundingBox();
      assert.ok(q.x >= 0 && q.y >= 0 && q.x + q.width <= 1280 && q.y + q.height <= 800, `passo ${i + 1} fora da tela`);
      await p.click('[data-tour=proximo]');
    }
    assert.ok(passos >= 3 && textos.size === passos);
    assert.equal(await p.locator('.lm-tour, .lm-alvo').count(), 0);
    await p.click('#lm-ajuda');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('.lm-tour').count(), 0);
    assert.ok(await p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('lumiere:tour:'))));
    assert.deepEqual(erros, []);
  } finally { await b.close(); servidor.close(); }
});
