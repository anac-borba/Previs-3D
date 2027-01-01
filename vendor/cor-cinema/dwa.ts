// Decodificação de um bloco DWAA ou DWAB do OpenEXR: blocos de 8 × 8 em cosseno (DCT), com a cor em luminância e diferença, e os canais sem perda à parte.

import { huffman } from './piz.js';

const corrompido = () => new Error('O arquivo EXR tem um bloco DWA corrompido.');

export interface CanalDwa { nome: string; tipo: number; linear: boolean }
export interface Ferramentas {
  inflar(dados: Uint8Array, esperado: number): Promise<Uint8Array>;
  desfazerPreditor(dados: Uint8Array): Uint8Array;
  rle(dados: Uint8Array, tamanho: number): Uint8Array;
  half: Float32Array;
}

const PERDA = 1, RLE = 2;
const FIM_DO_BLOCO = 0xff00;
const VALORES_NO_CABECALHO = 11;

/** Ordem em zigue-zague: para cada posição do bloco, em que lugar da sequência ela está. */
const ZIGUE_ZAGUE = [
  0, 1, 5, 6, 14, 15, 27, 28, 2, 4, 7, 13, 16, 26, 29, 42, 3, 8, 12, 17, 25, 30, 41, 43, 9, 11, 18, 24, 31, 40, 44, 53,
  10, 19, 23, 32, 39, 45, 52, 54, 20, 22, 33, 38, 46, 51, 55, 60, 21, 34, 37, 47, 50, 56, 59, 61, 35, 36, 48, 49, 57, 58, 62, 63,
];

const COSSENOS = Float64Array.from({ length: 64 }, (_, i) => {
  const u = i >> 3, x = i & 7;
  return (u ? 0.5 : Math.SQRT1_2 / 2) * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
});

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
/** Meio-float mais próximo, com empate para o par. */
export function floatToHalf(v: number): number {
  f32[0] = v;
  const b = u32[0], s = (b >>> 16) & 0x8000, e = (b >>> 23) & 0xff, m = b & 0x7fffff;
  if (e === 255) return s | 0x7c00 | (m ? 0x200 : 0);
  const n = e - 112;
  if (n >= 31) return s | 0x7c00;
  if (n <= 0) {
    if (n < -10) return s;
    const c = m | 0x800000, d = 14 - n, r = c >>> d, resto = c & ((1 << d) - 1), meio = 1 << (d - 1);
    return s | (r + (resto > meio || (resto === meio && (r & 1)) ? 1 : 0));
  }
  const r = (n << 10) | (m >>> 13), resto = m & 0x1fff;
  return s | (r + (resto > 0x1000 || (resto === 0x1000 && (r & 1)) ? 1 : 0));
}

let paraLinear: Uint16Array | null = null;
/** A curva em que os canais com perda são guardados, desfeita para cada meio-float possível. */
function tabelaLinear(half: Float32Array): Uint16Array {
  if (paraLinear) return paraLinear;
  const base = Math.pow(2.7182818, 2.2);
  return paraLinear = Uint16Array.from(half, (v) => {
    if (!Number.isFinite(v) || v === 0) return 0;
    const a = Math.abs(v);
    return floatToHalf(Math.sign(v) * (a <= 1 ? Math.pow(a, 2.2) : Math.pow(base, a - 1)));
  });
}

function dctInversa(b: Float32Array, soMedia: boolean) {
  if (soMedia) { b.fill(b[0] / 8); return; }
  const t = new Float64Array(64);
  for (let v = 0; v < 8; v++) for (let x = 0; x < 8; x++) {
    let s = 0;
    for (let u = 0; u < 8; u++) s += b[v * 8 + u] * COSSENOS[u * 8 + x];
    t[v * 8 + x] = s;
  }
  for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) {
    let s = 0;
    for (let v = 0; v < 8; v++) s += t[v * 8 + x] * COSSENOS[v * 8 + y];
    b[y * 8 + x] = s;
  }
}

interface Regra { sufixo: string; cor: number; esquema: number; semCaixa: boolean; tipo: number }

function lerRegras(entrada: Uint8Array, v: DataView, p: number): { regras: Regra[]; fim: number } {
  const fim = p + v.getUint16(p, true), regras: Regra[] = [];
  if (fim > entrada.length) throw corrompido();
  p += 2;
  while (p < fim) {
    let sufixo = '';
    while (p < fim && entrada[p]) sufixo += String.fromCharCode(entrada[p++]);
    if (p + 3 > fim) throw corrompido();
    const b = entrada[p + 1];
    regras.push({ sufixo, cor: (b >> 4) - 1, esquema: (b >> 2) & 3, semCaixa: (b & 1) === 1, tipo: entrada[p + 2] });
    p += 3;
  }
  return { regras, fim };
}

/** Devolve cada canal do bloco já em ponto flutuante, linha a linha. */
export async function descomprimirDwa(entrada: Uint8Array, largura: number, linhas: number, canais: CanalDwa[], f: Ferramentas): Promise<Float32Array[]> {
  const v = new DataView(entrada.buffer, entrada.byteOffset, entrada.byteLength), n = largura * linhas;
  if (entrada.length < VALORES_NO_CABECALHO * 8 + 2) throw corrompido();
  const campo = (i: number) => {
    const x = Number(v.getBigUint64(i * 8, true));
    if (x > 2 ** 40) throw corrompido();
    return x;
  };
  const [versao, semPerda, semPerdaZip, acZip, dcZip, rleZip, rleBytes, rleCru, quantosAc, quantosDc, comoAc] = Array.from({ length: VALORES_NO_CABECALHO }, (_, i) => campo(i));
  if (versao !== 2) throw new Error('Este EXR usa uma versão antiga da compressão DWA, que ainda não é lida.');

  const { regras, fim } = lerRegras(entrada, v, VALORES_NO_CABECALHO * 8);
  const blocosX = Math.ceil(largura / 8), blocosY = Math.ceil(linhas / 8), blocos = blocosX * blocosY;
  const tam = (t: number) => (t === 1 ? 2 : 4);
  const conjuntos = new Map<string, (number | undefined)[]>();
  const esquemas = canais.map((c, i) => {
    const ponto = c.nome.lastIndexOf('.'), sufixo = c.nome.slice(ponto + 1), prefixo = c.nome.slice(0, ponto + 1);
    let esquema = 0;
    for (const r of regras) {
      if (r.tipo !== c.tipo || (r.semCaixa ? r.sufixo.toLowerCase() !== sufixo.toLowerCase() : r.sufixo !== sufixo)) continue;
      esquema = r.esquema;
      if (r.cor < 0) continue;
      if (!conjuntos.has(prefixo)) conjuntos.set(prefixo, [undefined, undefined, undefined]);
      conjuntos.get(prefixo)![r.cor] = i;
    }
    return esquema;
  });

  const comPerda = esquemas.filter((e) => e === PERDA).length;
  const crus = canais.reduce((s, c, i) => s + (esquemas[i] === 0 ? tam(c.tipo) * n : 0), 0), corridos = canais.reduce((s, c, i) => s + (esquemas[i] === RLE ? tam(c.tipo) * n : 0), 0);
  if (semPerda !== crus || rleCru !== corridos || quantosDc !== comPerda * blocos || quantosAc > comPerda * blocos * 63 || rleBytes > corridos * 2 + 1024) throw corrompido();
  if (fim + semPerdaZip + acZip + dcZip + rleZip > entrada.length) throw corrompido();

  let p = fim;
  const pegar = (t: number) => entrada.slice(p, p += t);
  const bSemPerda = pegar(semPerdaZip), bAc = pegar(acZip), bDc = pegar(dcZip), bRle = pegar(rleZip);
  const inteiros = (b: Uint8Array) => { const d = new DataView(b.buffer, b.byteOffset, b.byteLength); return Uint16Array.from({ length: b.length / 2 }, (_, i) => d.getUint16(i * 2, true)); };
  const cru = semPerda ? await f.inflar(bSemPerda, semPerda) : new Uint8Array(0);
  const ac = quantosAc ? (comoAc === 0 ? huffman(bAc, quantosAc) : inteiros(await f.inflar(bAc, quantosAc * 2))) : new Uint16Array(0);
  const dc = quantosDc ? inteiros(f.desfazerPreditor(await f.inflar(bDc, quantosDc * 2))) : new Uint16Array(0);
  const planos = rleCru ? f.rle(await f.inflar(bRle, rleBytes), rleCru) : new Uint8Array(0);

  const saida = canais.map(() => new Float32Array(n)), linear = tabelaLinear(f.half);
  let iAc = 0, iDc = 0;
  const decodificar = (quais: number[]) => {
    const caixas = quais.map(() => new Float32Array(64)), sequencia = new Uint16Array(64);
    const cor = quais.length === 3;
    for (let by = 0; by < blocosY; by++) for (let bx = 0; bx < blocosX; bx++) {
      caixas.forEach((caixa, k) => {
        sequencia.fill(0);
        sequencia[0] = dc[iDc + k * blocos + by * blocosX + bx];
        let ultimo = 0;
        for (let i = 1; i < 64;) {
          if (iAc >= ac.length) throw corrompido();
          const x = ac[iAc++];
          if (x === FIM_DO_BLOCO) break;
          if (x >> 8 === 0xff) i += x & 0xff;
          else { sequencia[i] = x; ultimo = i++; }
        }
        for (let i = 0; i < 64; i++) caixa[i] = f.half[sequencia[ZIGUE_ZAGUE[i]]];
        dctInversa(caixa, ultimo === 0);
      });
      if (cor) {
        const [a, b, c] = caixas;
        for (let i = 0; i < 64; i++) {
          const y = a[i], cb = b[i], cr = c[i];
          a[i] = y + 1.5747 * cr; b[i] = y - 0.1873 * cb - 0.4682 * cr; c[i] = y + 1.8556 * cb;
        }
      }
      const fimY = Math.min(8, linhas - by * 8), fimX = Math.min(8, largura - bx * 8);
      caixas.forEach((caixa, k) => {
        const alvo = saida[quais[k]], reta = !cor && canais[quais[k]].linear;
        for (let y = 0; y < fimY; y++) for (let x = 0; x < fimX; x++) {
          const h = floatToHalf(caixa[y * 8 + x]);
          alvo[(by * 8 + y) * largura + bx * 8 + x] = f.half[reta ? h : linear[h]];
        }
      });
    }
    iDc += quais.length * blocos;
  };

  const feitos = new Set<number>();
  for (const [, trio] of [...conjuntos].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (trio.some((i) => i === undefined || esquemas[i] !== PERDA)) continue;
    decodificar(trio as number[]);
    trio.forEach((i) => feitos.add(i!));
  }
  let iCru = 0, iRle = 0;
  const dCru = new DataView(cru.buffer, cru.byteOffset, cru.byteLength), valor = new DataView(new ArrayBuffer(4));
  const ler = (d: DataView, q: number, t: number) => (t === 1 ? f.half[d.getUint16(q, true)] : t === 2 ? d.getFloat32(q, true) : d.getUint32(q, true));
  canais.forEach((c, i) => {
    if (feitos.has(i)) return;
    const t = tam(c.tipo);
    if (esquemas[i] === PERDA) decodificar([i]);
    else if (esquemas[i] === RLE) {
      for (let k = 0; k < n; k++) {
        for (let b = 0; b < t; b++) valor.setUint8(b, planos[iRle + b * n + k]);
        saida[i][k] = ler(valor, 0, c.tipo);
      }
      iRle += t * n;
    } else {
      for (let k = 0; k < n; k++) saida[i][k] = ler(dCru, iCru + k * t, c.tipo);
      iCru += t * n;
    }
  });
  return saida;
}
