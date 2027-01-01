import type { Rgb } from './espacos.js';

export interface Lut {
  tamanho: number;
  dados: Float32Array;
  /** Intervalo de entrada que a grade cobre, por canal. Sem ele, vale de 0 a 1. */
  dominio?: { min: Rgb; max: Rgb };
}

export interface ImageLike {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

export interface Faixa {
  a: number;
  b: number;
  peso: number;
}

export interface ImageStats {
  quantis: number[];
  faixas: Faixa[];
  desvio: { a: number; b: number };
  /** Covariância de a e b em torno da cor média de cada faixa de luz: [aa, ab, bb]. */
  covariancia?: Simetrica;
}

/** Matriz simétrica 2×2: [aa, ab, bb]. */
export type Simetrica = [number, number, number];

export type ColorFn = (r: number, g: number, b: number) => Rgb;
export type Interpolacao = 'trilinear' | 'tetraedrica';

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const gama = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const fi = (t: number) => (t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787);
const lim = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function rgbToLab(r: number, g: number, b: number): Rgb {
  r = lin(r); g = lin(g); b = lin(b);
  const X = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const Y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  const Z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}

export function labToRgb(L: number, a: number, b: number): Rgb {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const X = fi(fx) * 0.95047, Y = fi(fy), Z = fi(fz) * 1.08883;
  const r = 3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z;
  const g = -0.969266 * X + 1.8760108 * Y + 0.041556 * Z;
  const bb = 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z;
  return [lim(gama(lim(r))), lim(gama(lim(g))), lim(gama(lim(bb)))];
}

const CENTROS = [15, 50, 85], SIGMA = 20;
const pesos = (L: number) => CENTROS.map((c) => Math.exp(-((L - c) ** 2) / (2 * SIGMA * SIGMA)));

export function imageStats(img: ImageLike, maxAmostras = 120000): ImageStats {
  const n = img.width * img.height;
  const passo = Math.max(1, Math.floor(n / maxAmostras));
  const Ls: number[] = [];
  const soma = CENTROS.map(() => ({ w: 0, a: 0, b: 0 }));
  let sa = 0, sb = 0, sa2 = 0, sb2 = 0, k = 0;
  for (let i = 0; i < n; i += passo) {
    const p = i * 4;
    const [L, a, b] = rgbToLab(img.data[p] / 255, img.data[p + 1] / 255, img.data[p + 2] / 255);
    Ls.push(L);
    pesos(L).forEach((w, j) => { soma[j].w += w; soma[j].a += w * a; soma[j].b += w * b; });
    sa += a; sb += b; sa2 += a * a; sb2 += b * b; k++;
  }
  Ls.sort((x, y) => x - y);
  const quantis: number[] = [];
  for (let q = 0; q <= 100; q++) quantis.push(Ls[Math.min(Ls.length - 1, Math.round((q / 100) * (Ls.length - 1)))]);
  const ma = sa / k, mb = sb / k;
  const faixas = soma.map((s) => (s.w > 1e-6 ? { a: s.a / s.w, b: s.b / s.w, peso: s.w / k } : { a: ma, b: mb, peso: 0 }));
  let aa = 0, ab = 0, bb = 0;
  for (let i = 0; i < n; i += passo) {
    const p = i * 4, [L, a, b] = rgbToLab(img.data[p] / 255, img.data[p + 1] / 255, img.data[p + 2] / 255);
    const [ca, cb] = corDaFaixa(faixas, L), da = a - ca, db = b - cb;
    aa += da * da; ab += da * db; bb += db * db;
  }
  return {
    quantis,
    faixas,
    covariancia: [aa / k + 1e-3, ab / k, bb / k + 1e-3],
    desvio: { a: Math.sqrt(Math.max(1e-6, sa2 / k - ma * ma)), b: Math.sqrt(Math.max(1e-6, sb2 / k - mb * mb)) },
  };
}

function cdf(quantis: number[], L: number) {
  if (L <= quantis[0]) return 0;
  if (L >= quantis[100]) return 1;
  let lo = 0, hi = 100;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (quantis[m] <= L) lo = m; else hi = m; }
  const span = quantis[hi] - quantis[lo];
  return (lo + (span > 1e-6 ? (L - quantis[lo]) / span : 0)) / 100;
}

function quantil(quantis: number[], p: number) {
  const x = Math.max(0, Math.min(100, p * 100)), i = Math.min(99, Math.floor(x));
  return quantis[i] + (quantis[i + 1] - quantis[i]) * (x - i);
}

function corDaFaixa(faixas: Faixa[], L: number): [number, number] {
  const w = pesos(L);
  let sw = 0, a = 0, b = 0;
  w.forEach((v, j) => { sw += v; a += v * faixas[j].a; b += v * faixas[j].b; });
  return [a / sw, b / sw];
}

const inversa = ([a, b, c]: Simetrica): Simetrica => { const d = a * c - b * b; return [c / d, -b / d, a / d]; };
const raiz = ([a, b, c]: Simetrica): Simetrica => {
  const s = Math.sqrt(Math.max(0, a * c - b * b)), t = Math.sqrt(a + c + 2 * s);
  return [(a + s) / t, b / t, (c + s) / t];
};
/** p · q · p, com p e q simétricas. */
const cercar = ([a, b, c]: Simetrica, [d, e, f]: Simetrica): Simetrica => [
  a * (a * d + b * e) + b * (a * e + b * f),
  b * (a * d + b * e) + c * (a * e + b * f),
  b * (b * d + c * e) + c * (b * e + c * f),
];
function limitar([a, b, c]: Simetrica, min: number, max: number): Simetrica {
  const m = (a + c) / 2, d = Math.hypot((a - c) / 2, b), corta = (v: number) => Math.max(min, Math.min(max, v));
  if (d < 1e-9) return [corta(m), 0, corta(m)];
  const M = (corta(m + d) + corta(m - d)) / 2, D = (corta(m + d) - corta(m - d)) / 2, x = (a - c) / 2 / d, y = b / d;
  return [M + D * x, D * y, M - D * x];
}

/**
 * Transformação linear de Monge-Kantorovitch entre duas covariâncias (Pitié e Kokaram, 2007): leva uma distribuição à outra
 * mudando as cores o mínimo possível, e trata a e b juntos, em vez de um canal por vez.
 */
export function mongeKantorovitch(de: Simetrica, para: Simetrica): Simetrica {
  const r = raiz(de);
  return cercar(inversa(r), raiz(cercar(r, para)));
}

/**
 * A curva de luminosidade que leva o histograma do material ao da referência, com a inclinação limitada. Sem o limite, um tom
 * que cobre um céu inteiro é esticado mais de dez vezes quando a referência quase não tem esse tom, e o que era liso ganha manchas.
 * O limite acompanha a diferença de contraste entre as duas imagens, para não prender um material em log.
 */
function curvaDeLuz(ref: number[], alvo: number[]): (L: number) => number {
  const faixa = (q: number[]) => q[95] - q[5];
  const maximo = Math.max(1.5, 1.1 * faixa(ref) / Math.max(1, faixa(alvo)));
  const exata = Array.from({ length: 101 }, (_, L) => quantil(ref, cdf(alvo, L)));
  const curva = [exata[0]];
  for (let L = 1; L <= 100; L++) curva.push(curva[L - 1] + Math.min(maximo, exata[L] - exata[L - 1]));
  const ler = (L: number) => { const x = Math.max(0, Math.min(100, L)), i = Math.min(99, Math.floor(x)); return curva[i] + (curva[i + 1] - curva[i]) * (x - i); };
  const sobra = alvo.reduce((s, L, i) => s + ref[i] - ler(L), 0) / alvo.length;
  if (curva.every((v, L) => Math.abs(v - exata[L]) < 1e-9)) return (L) => quantil(ref, cdf(alvo, L));
  return (L) => Math.max(0, Math.min(100, ler(L) + sobra));
}

/**
 * Quanto a cor do material pode ser ampliada. Em material quase cinza, a variação que sobra é o degrau dos 8 bits,
 * e ampliar esse degrau cria faixas de cor: o ganho fica em 1 até 1,5 de desvio em Lab e chega a 3 a partir de 3.
 */
const ganhoMaximo = ([aa, , bb]: Simetrica) => 1 + 2 * Math.max(0, Math.min(1, (Math.sqrt((aa + bb) / 2) - 1.5) / 1.5));

export function createTransfer(ref: ImageStats, alvo: ImageStats, opcoes: { contraste?: number } = {}): ColorFn {
  const contraste = opcoes.contraste ?? 1;
  const razao = (r: number, t: number) => Math.max(0.5, Math.min(2, r / t));
  const [aa, ab, bb]: Simetrica = ref.covariancia && alvo.covariancia
    ? limitar(mongeKantorovitch(alvo.covariancia, ref.covariancia), 1 / 3, ganhoMaximo(alvo.covariancia))
    : [razao(ref.desvio.a, alvo.desvio.a), 0, razao(ref.desvio.b, alvo.desvio.b)];
  const luz = curvaDeLuz(ref.quantis, alvo.quantis);
  return (r, g, b) => {
    const [L, a, c] = rgbToLab(r, g, b);
    const Lm = luz(L);
    const L2 = L + (Lm - L) * contraste;
    const [ta, tb] = corDaFaixa(alvo.faixas, L);
    const [ra, rb] = corDaFaixa(ref.faixas, L2);
    const da = a - ta, db = c - tb;
    return labToRgb(L2, da * aa + db * ab + ra, da * ab + db * bb + rb);
  };
}

export function generateLut(fn: ColorFn, tamanho = 33, intensidade = 1): Lut {
  const N = tamanho, t = intensidade;
  const dados = new Float32Array(N * N * N * 3);
  let k = 0;
  for (let b = 0; b < N; b++)
    for (let g = 0; g < N; g++)
      for (let r = 0; r < N; r++) {
        const R = r / (N - 1), G = g / (N - 1), B = b / (N - 1);
        const [r2, g2, b2] = fn(R, G, B);
        dados[k++] = R + (r2 - R) * t; dados[k++] = G + (g2 - G) * t; dados[k++] = B + (b2 - B) * t;
      }
  return { tamanho: N, dados };
}

export const identityLut = (N: number) => generateLut((r, g, b) => [r, g, b], N, 1);

export function toCube(lut: Lut, titulo = 'LUT'): string {
  const { min, max } = lut.dominio ?? { min: [0, 0, 0], max: [1, 1, 1] };
  const trio = (v: number[]) => v.map((x) => (Number.isInteger(x) ? x.toFixed(1) : String(x))).join(' ');
  const linhas = [`TITLE "${titulo.replace(/["\r\n]+/g, ' ').trim()}"`, `LUT_3D_SIZE ${lut.tamanho}`, `DOMAIN_MIN ${trio(min)}`, `DOMAIN_MAX ${trio(max)}`, ''];
  for (let i = 0; i < lut.dados.length; i += 3)
    linhas.push(`${lut.dados[i].toFixed(6)} ${lut.dados[i + 1].toFixed(6)} ${lut.dados[i + 2].toFixed(6)}`);
  return linhas.join('\n') + '\n';
}

/** Lê uma LUT 3D `.cube`. `DOMAIN_MIN`, `DOMAIN_MAX` e `LUT_3D_INPUT_RANGE` descrevem a entrada, como no OpenColorIO, e vão para `dominio`. */
export function parseCube(texto: string): Lut {
  let N = 0, min: Rgb = [0, 0, 0], max: Rgb = [1, 1, 1];
  const valores: number[] = [];
  for (const bruta of texto.split(/\r?\n/)) {
    const l = bruta.trim();
    if (!l || l[0] === '#') continue;
    const partes = l.split(/\s+/), chave = partes[0].toUpperCase();
    if (chave === 'LUT_3D_SIZE') N = parseInt(partes[1], 10);
    else if (chave === 'LUT_1D_SIZE') throw new Error('LUTs 1D não são suportadas.');
    else if (chave === 'DOMAIN_MIN') min = partes.slice(1, 4).map(Number) as Rgb;
    else if (chave === 'DOMAIN_MAX') max = partes.slice(1, 4).map(Number) as Rgb;
    else if (chave === 'LUT_3D_INPUT_RANGE') { const [a, b] = partes.slice(1, 3).map(Number); min = [a, a, a]; max = [b, b, b]; }
    else if (/^[-+\d.eE]+$/.test(partes[0]) && partes.length >= 3) valores.push(+partes[0], +partes[1], +partes[2]);
  }
  if (!(N >= 2) || valores.length !== N * N * N * 3 || !valores.every(Number.isFinite)) throw new Error('Arquivo .cube inválido.');
  if (![0, 1, 2].every((c) => Number.isFinite(max[c] - min[c]) && max[c] !== min[c])) throw new Error('Arquivo .cube inválido.');
  const lut: Lut = { tamanho: N, dados: Float32Array.from(valores) };
  if (min.some((v) => v !== 0) || max.some((v) => v !== 1)) lut.dominio = { min, max };
  return lut;
}

const BITS_3DL = 12;

/** A mesma LUT para entradas de 0 a 1, reamostrada se tiver `dominio`. Serve para formatos que não guardam o domínio, como `.3dl` e DCTL. */
export function withoutDomain(lut: Lut): Lut {
  return lut.dominio ? generateLut((r, g, b) => applyLut(lut, r, g, b, 'tetraedrica'), lut.tamanho) : lut;
}

export function to3dl(lut: Lut): string {
  lut = withoutDomain(lut);
  const N = lut.tamanho, maxV = 2 ** BITS_3DL - 1;
  const eixo = Array.from({ length: N }, (_, i) => Math.round((i / (N - 1)) * 1023)).join(' ');
  const linhas = [eixo];
  for (let r = 0; r < N; r++)
    for (let g = 0; g < N; g++)
      for (let b = 0; b < N; b++) {
        const i = ((b * N + g) * N + r) * 3;
        linhas.push([0, 1, 2].map((c) => Math.round(lim(lut.dados[i + c]) * maxV)).join(' '));
      }
  return linhas.join('\n') + '\n';
}

export function parse3dl(texto: string): Lut {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && /^[-\d\s.]+$/.test(l));
  if (!linhas.length) throw new Error('Arquivo .3dl inválido.');
  const eixo = linhas[0].split(/\s+/).map(Number);
  const N = eixo.length;
  const trios = linhas.slice(1).map((l) => l.split(/\s+/).map(Number)).filter((t) => t.length === 3);
  if (N < 2 || trios.length !== N * N * N || trios.some((t) => !t.every(Number.isFinite))) throw new Error('Arquivo .3dl inválido.');
  const maior = trios.reduce((m, t) => Math.max(m, t[0], t[1], t[2]), 0);
  const escala = 2 ** Math.max(10, Math.ceil(Math.log2(maior + 1))) - 1;
  const dados = new Float32Array(N * N * N * 3);
  let k = 0;
  for (let r = 0; r < N; r++)
    for (let g = 0; g < N; g++)
      for (let b = 0; b < N; b++) {
        const i = ((b * N + g) * N + r) * 3;
        for (let c = 0; c < 3; c++) dados[i + c] = trios[k][c] / escala;
        k++;
      }
  return { tamanho: N, dados };
}

export function applyLut(lut: Lut, r: number, g: number, b: number, interpolacao: Interpolacao = 'trilinear'): Rgb {
  const N = lut.tamanho, d = lut.dados, m = N - 1;
  if (lut.dominio) {
    const { min, max } = lut.dominio;
    r = (r - min[0]) / (max[0] - min[0]); g = (g - min[1]) / (max[1] - min[1]); b = (b - min[2]) / (max[2] - min[2]);
  }
  const x = lim(r) * m, y = lim(g) * m, z = lim(b) * m;
  const x0 = Math.min(m - 1, Math.floor(x)), y0 = Math.min(m - 1, Math.floor(y)), z0 = Math.min(m - 1, Math.floor(z));
  const fx = x - x0, fy = y - y0, fz = z - z0;
  const v = (i: number, j: number, k: number, c: number) => d[((k * N + j) * N + i) * 3 + c];
  const out: Rgb = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const c000 = v(x0, y0, z0, c), c111 = v(x0 + 1, y0 + 1, z0 + 1, c);
    if (interpolacao === 'tetraedrica') {
      const c100 = v(x0 + 1, y0, z0, c), c010 = v(x0, y0 + 1, z0, c), c001 = v(x0, y0, z0 + 1, c);
      const c110 = v(x0 + 1, y0 + 1, z0, c), c101 = v(x0 + 1, y0, z0 + 1, c), c011 = v(x0, y0 + 1, z0 + 1, c);
      if (fx >= fy && fy >= fz) out[c] = c000 + fx * (c100 - c000) + fy * (c110 - c100) + fz * (c111 - c110);
      else if (fx >= fz && fz >= fy) out[c] = c000 + fx * (c100 - c000) + fz * (c101 - c100) + fy * (c111 - c101);
      else if (fz >= fx && fx >= fy) out[c] = c000 + fz * (c001 - c000) + fx * (c101 - c001) + fy * (c111 - c101);
      else if (fy >= fx && fx >= fz) out[c] = c000 + fy * (c010 - c000) + fx * (c110 - c010) + fz * (c111 - c110);
      else if (fy >= fz && fz >= fx) out[c] = c000 + fy * (c010 - c000) + fz * (c011 - c010) + fx * (c111 - c011);
      else out[c] = c000 + fz * (c001 - c000) + fy * (c011 - c001) + fx * (c111 - c011);
    } else {
      const c00 = c000 * (1 - fx) + v(x0 + 1, y0, z0, c) * fx;
      const c10 = v(x0, y0 + 1, z0, c) * (1 - fx) + v(x0 + 1, y0 + 1, z0, c) * fx;
      const c01 = v(x0, y0, z0 + 1, c) * (1 - fx) + v(x0 + 1, y0, z0 + 1, c) * fx;
      const c11 = v(x0, y0 + 1, z0 + 1, c) * (1 - fx) + c111 * fx;
      out[c] = (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz;
    }
  }
  return out;
}
