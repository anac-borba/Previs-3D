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

const TABELA_HALF = (() => {
  const t = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
    t[h] = e === 0 ? s * Math.pow(2, -14) * (m / 1024) : e === 31 ? (m ? NaN : s * Infinity) : s * Math.pow(2, e - 15) * (1 + m / 1024);
  }
  return t;
})();

export const halfToFloat = (h: number) => TABELA_HALF[h & 0xffff];

async function inflar(dados: Uint8Array): Promise<Uint8Array> {
  const fluxo = new Blob([dados as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(fluxo).arrayBuffer());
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
  const v = new DataView(buffer), bytes = new Uint8Array(buffer);
  if (v.getUint32(0, true) !== 20000630) throw new Error('Não é um arquivo OpenEXR.');
  const versao = v.getUint32(4, true);
  if (versao & 0x200) throw new ExrNaoSuportado('EXR em blocos (tiled) ainda não é suportado. Salve como scanline.');
  if (versao & 0x1800) throw new ExrNaoSuportado('EXR com várias partes ou de amostras profundas não é suportado.');
  let p = 8;
  const texto = () => { const ini = p; while (bytes[p] !== 0) p++; return new TextDecoder().decode(bytes.subarray(ini, p++)); };
  const atributos: Record<string, unknown> = {};
  let canais: { nome: string; tipo: number; xs: number; ys: number }[] = [];
  for (;;) {
    const nome = texto();
    if (!nome) break;
    const tipo = texto(), tam = v.getInt32(p, true); p += 4;
    const ini = p;
    if (tipo === 'chlist') {
      while (bytes[p] !== 0) {
        const n = texto(), t = v.getInt32(p, true), xs = v.getInt32(p + 8, true), ys = v.getInt32(p + 12, true);
        canais.push({ nome: n, tipo: t, xs, ys }); p += 16;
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
  if (!['NONE', 'RLE', 'ZIPS', 'ZIP'].includes(compressao)) throw new ExrNaoSuportado(`A compressão ${compressao} ainda não é suportada. Use ZIP, ZIPS, RLE ou sem compressão.`);
  const [x0, y0, x1, y1] = atributos.dataWindow as number[];
  const largura = x1 - x0 + 1, altura = y1 - y0 + 1, linhasBloco = LINHAS_POR_BLOCO[compressao];
  const tamPixel = (t: number) => (t === 1 ? 2 : 4);
  const bytesLinha = canais.reduce((s, c) => s + tamPixel(c.tipo) * largura, 0);
  const saida: Record<string, Float32Array> = Object.fromEntries(canais.map((c) => [c.nome, new Float32Array(largura * altura)]));
  const blocos = Math.ceil(altura / linhasBloco);
  for (let b = 0; b < blocos; b++) {
    const ofs = Number(v.getBigUint64(p + b * 8, true));
    const y = v.getInt32(ofs, true) - y0, tam = v.getInt32(ofs + 4, true);
    const linhas = Math.min(linhasBloco, altura - y);
    const bruto = bytes.slice(ofs + 8, ofs + 8 + tam), esperado = bytesLinha * linhas;
    let dados: Uint8Array;
    if (tam === esperado || compressao === 'NONE') dados = bruto;
    else if (compressao === 'RLE') dados = desfazerPreditor(rle(bruto, esperado));
    else dados = desfazerPreditor(await inflar(bruto));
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
