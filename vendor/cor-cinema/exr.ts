import { descomprimirDwa } from './dwa.js';
import { descomprimirPiz } from './piz.js';

export interface ImagemExr {
  largura: number;
  altura: number;
  canais: Record<string, Float32Array>;
  compressao: string;
  atributos: Record<string, unknown>;
}

const COMPRESSOES = ['NONE', 'RLE', 'ZIPS', 'ZIP', 'PIZ', 'PXR24', 'B44', 'B44A', 'DWAA', 'DWAB'];
const LINHAS_POR_BLOCO: Record<string, number> = { NONE: 1, RLE: 1, ZIPS: 1, ZIP: 16, PIZ: 32, PXR24: 16, B44: 32, B44A: 32, DWAA: 32, DWAB: 256 };

export class ExrNaoSuportado extends Error {}
export class ExrCorrompido extends Error {
  constructor() { super('O arquivo EXR está cortado ou corrompido. Copie ou exporte de novo.'); }
}

const MAX_LADO = 65536;
const MAX_VALORES = 400_000_000;

const TABELA_HALF = (() => {
  const t = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
    t[h] = e === 0 ? s * Math.pow(2, -14) * (m / 1024) : e === 31 ? (m ? NaN : s * Infinity) : s * Math.pow(2, e - 15) * (1 + m / 1024);
  }
  return t;
})();

export const halfToFloat = (h: number) => TABELA_HALF[h & 0xffff];

async function inflar(dados: Uint8Array, esperado: number): Promise<Uint8Array> {
  const leitor = new Blob([dados as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const out = new Uint8Array(esperado);
  let n = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    if (n + value.length > esperado) { leitor.cancel().catch(() => undefined); throw new ExrCorrompido(); }
    out.set(value, n);
    n += value.length;
  }
  if (n !== esperado) throw new ExrCorrompido();
  return out;
}

function desfazerPreditor(t: Uint8Array): Uint8Array {
  for (let i = 1; i < t.length; i++) t[i] = (t[i - 1] + t[i] - 128) & 0xff;
  const out = new Uint8Array(t.length), meio = Math.ceil(t.length / 2);
  for (let i = 0, a = 0, b = meio; i < t.length; i += 2) { out[i] = t[a++]; if (i + 1 < t.length) out[i + 1] = t[b++]; }
  return out;
}

function rle(entrada: Uint8Array, tamanho: number): Uint8Array {
  const out = new Uint8Array(tamanho);
  let i = 0, o = 0;
  while (i < entrada.length && o < tamanho) {
    const n = (entrada[i++] << 24) >> 24;
    if (n < 0) { for (let k = 0; k < -n; k++) out[o++] = entrada[i++]; }
    else { const v = entrada[i++]; for (let k = 0; k <= n; k++) out[o++] = v; }
  }
  return out;
}

export async function readExr(buffer: ArrayBuffer): Promise<ImagemExr> {
  try {
    return await lerExr(buffer);
  } catch (e) {
    throw e instanceof RangeError || e instanceof TypeError ? new ExrCorrompido() : e;
  }
}

/** Os canais de cor da imagem: R, G e B, os de uma camada (`beauty.R`) ou só a luminância (Y) nos três. */
export function exrRgb(img: ImagemExr): [Float32Array, Float32Array, Float32Array] {
  const c = img.canais;
  const camada = 'R' in c ? '' : Object.keys(c).find((n) => n.endsWith('.R'))?.slice(0, -1);
  if (camada !== undefined && c[`${camada}G`] && c[`${camada}B`]) return [c[`${camada}R`], c[`${camada}G`], c[`${camada}B`]];
  if (c.Y) return [c.Y, c.Y, c.Y];
  throw new ExrNaoSuportado(`A imagem EXR não tem canais de cor (só ${Object.keys(c).join(', ')}).`);
}

async function lerExr(buffer: ArrayBuffer): Promise<ImagemExr> {
  if (buffer.byteLength < 8) throw new ExrCorrompido();
  const v = new DataView(buffer), bytes = new Uint8Array(buffer);
  if (v.getUint32(0, true) !== 20000630) throw new Error('Não é um arquivo OpenEXR.');
  const versao = v.getUint32(4, true);
  if (versao & 0x200) throw new ExrNaoSuportado('EXR em blocos (tiled) ainda não é suportado. Salve como scanline.');
  if (versao & 0x1800) throw new ExrNaoSuportado('EXR com várias partes ou de amostras profundas não é suportado.');
  let p = 8;
  const texto = () => { const ini = p; while (bytes[p] !== 0) if (++p >= bytes.length) throw new ExrCorrompido(); return new TextDecoder().decode(bytes.subarray(ini, p++)); };
  const atributos: Record<string, unknown> = {};
  let canais: { nome: string; tipo: number; xs: number; ys: number; linear: boolean }[] = [];
  for (;;) {
    const nome = texto();
    if (!nome) break;
    const tipo = texto(), tam = v.getInt32(p, true); p += 4;
    const ini = p;
    if (tam < 0 || ini + tam > bytes.length) throw new ExrCorrompido();
    if (tipo === 'chlist') {
      while (bytes[p] !== 0 && p < ini + tam) {
        const n = texto(), t = v.getInt32(p, true), xs = v.getInt32(p + 8, true), ys = v.getInt32(p + 12, true);
        canais.push({ nome: n, tipo: t, xs, ys, linear: bytes[p + 4] !== 0 }); p += 16;
      }
    } else if (tipo === 'compression') atributos[nome] = COMPRESSOES[bytes[p]] ?? `desconhecida (${bytes[p]})`;
    else if (tipo === 'box2i') atributos[nome] = [v.getInt32(p, true), v.getInt32(p + 4, true), v.getInt32(p + 8, true), v.getInt32(p + 12, true)];
    else if (tipo === 'float') atributos[nome] = v.getFloat32(p, true);
    else if (tipo === 'int') atributos[nome] = v.getInt32(p, true);
    else if (tipo === 'string') atributos[nome] = new TextDecoder().decode(bytes.subarray(p, p + tam));
    else if (tipo === 'chromaticities') atributos[nome] = Array.from({ length: 8 }, (_, i) => v.getFloat32(p + i * 4, true));
    p = ini + tam;
  }
  canais = canais.sort((a, b) => (a.nome < b.nome ? -1 : 1));
  if (canais.some((c) => c.xs !== 1 || c.ys !== 1)) throw new ExrNaoSuportado('Canais subamostrados não são suportados.');
  const compressao = String(atributos.compression);
  if (!['NONE', 'RLE', 'ZIPS', 'ZIP', 'PIZ', 'DWAA', 'DWAB'].includes(compressao)) throw new ExrNaoSuportado(`A compressão ${compressao} ainda não é suportada. Use DWAA, DWAB, PIZ, ZIP, ZIPS, RLE ou sem compressão.`);
  const [x0, y0, x1, y1] = atributos.dataWindow as number[];
  const largura = x1 - x0 + 1, altura = y1 - y0 + 1, linhasBloco = LINHAS_POR_BLOCO[compressao];
  if (!canais.length || !(largura >= 1 && altura >= 1 && largura <= MAX_LADO && altura <= MAX_LADO)) throw new ExrCorrompido();
  if (largura * altura * canais.length > MAX_VALORES) throw new ExrNaoSuportado(`A imagem é grande demais para abrir no navegador (${largura} × ${altura}, ${canais.length} canais).`);
  if (p + Math.ceil(altura / linhasBloco) * 8 > bytes.length) throw new ExrCorrompido();
  const tamPixel = (t: number) => (t === 1 ? 2 : 4);
  const bytesLinha = canais.reduce((s, c) => s + tamPixel(c.tipo) * largura, 0);
  const saida: Record<string, Float32Array> = Object.fromEntries(canais.map((c) => [c.nome, new Float32Array(largura * altura)]));
  const blocos = Math.ceil(altura / linhasBloco);
  for (let b = 0; b < blocos; b++) {
    const ofs = Number(v.getBigUint64(p + b * 8, true));
    const y = v.getInt32(ofs, true) - y0, tam = v.getInt32(ofs + 4, true);
    if (y < 0 || y >= altura || tam < 0 || ofs + 8 + tam > bytes.length) throw new ExrCorrompido();
    const linhas = Math.min(linhasBloco, altura - y);
    const bruto = bytes.slice(ofs + 8, ofs + 8 + tam), esperado = bytesLinha * linhas;
    if (tam !== esperado && compressao.startsWith('DWA')) {
      const partes = await descomprimirDwa(bruto, largura, linhas, canais, { inflar, desfazerPreditor, rle, half: TABELA_HALF });
      canais.forEach((c, i) => saida[c.nome].set(partes[i], y * largura));
      continue;
    }
    let dados: Uint8Array;
    if (tam === esperado) dados = bruto;
    else if (compressao === 'NONE') throw new ExrCorrompido();
    else if (compressao === 'RLE') dados = desfazerPreditor(rle(bruto, esperado));
    else if (compressao === 'PIZ') dados = descomprimirPiz(bruto, largura, linhas, canais.map((c) => tamPixel(c.tipo)));
    else dados = desfazerPreditor(await inflar(bruto, esperado));
    const dv = new DataView(dados.buffer, dados.byteOffset, dados.byteLength);
    let q = 0;
    for (let l = 0; l < linhas; l++) {
      for (const c of canais) {
        const alvo = saida[c.nome], base = (y + l) * largura;
        for (let x = 0; x < largura; x++) {
          alvo[base + x] = c.tipo === 1 ? TABELA_HALF[dv.getUint16(q, true)] : c.tipo === 2 ? dv.getFloat32(q, true) : dv.getUint32(q, true);
          q += tamPixel(c.tipo);
        }
      }
    }
  }
  return { largura, altura, canais: saida, compressao, atributos };
}
