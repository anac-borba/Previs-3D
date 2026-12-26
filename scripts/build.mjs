import { build } from 'esbuild';
import { mkdirSync, rmSync, cpSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { zipSync } from 'fflate';

const SAIDA = 'site';
rmSync(SAIDA, { recursive: true, force: true });
mkdirSync(SAIDA);
const comum = { bundle: true, format: 'esm', target: 'es2022', minify: true, sourcemap: true, alias: { 'cor-cinema': './vendor/cor-cinema/index.ts' } };
await build({ ...comum, entryPoints: ['src/app.ts'], outfile: `${SAIDA}/app.js` });
writeFileSync(`${SAIDA}/app.css`, readFileSync('lumiere-ui/ui.css', 'utf8') + readFileSync('src/app.css', 'utf8'));
writeFileSync(`${SAIDA}/lumiere-previs-blender.zip`, zipSync({ 'lumiere_previs/__init__.py': readFileSync('blender/lumiere_previs/__init__.py'), 'lumiere_previs/atores.bin': readFileSync('atores/atores.bin') }));
for (const f of ['index.html', 'monitor.js', 'manifest.webmanifest', 'icone.svg']) if (existsSync(f)) cpSync(f, `${SAIDA}/${f}`, { recursive: true });
cpSync('atores/atores.bin', `${SAIDA}/atores.bin`);
cpSync('lumiere-ui/archivo.woff2', `${SAIDA}/archivo.woff2`);
const versao = createHash('sha1').update(readFileSync(`${SAIDA}/app.js`)).update(readFileSync(`${SAIDA}/app.css`)).digest('hex').slice(0, 10);
const arquivos = ['./', './index.html', './app.js', './app.css', './monitor.js', './archivo.woff2', './atores.bin', './manifest.webmanifest', './icone.svg'];
writeFileSync(`${SAIDA}/sw.js`, readFileSync('lumiere-ui/sw-modelo.js', 'utf8').replace('NOME-VERSAO', `previs-${versao}`).replace("['./', './index.html', './app.js', './app.css']", JSON.stringify(arquivos)));
console.log(`site pronto (${versao})`);
