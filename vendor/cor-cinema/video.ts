import { rgbToLab, labToRgb, type ImageLike } from './lut.js';
import type { Rgb } from './espacos.js';

const BINS = 8;

export function frameHistogram(img: ImageLike, passo = 4): Float32Array {
  const h = new Float32Array(BINS * BINS * BINS);
  const n = img.width * img.height;
  let total = 0;
  for (let i = 0; i < n; i += passo) {
    const p = i * 4;
    const r = (img.data[p] * BINS) >> 8, g = (img.data[p + 1] * BINS) >> 8, b = (img.data[p + 2] * BINS) >> 8;
    h[(r * BINS + g) * BINS + b]++;
    total++;
  }
  for (let i = 0; i < h.length; i++) h[i] /= total || 1;
  return h;
}

export function histogramDistance(a: Float32Array, b: Float32Array): number {
  let bc = 0;
  for (let i = 0; i < a.length; i++) bc += Math.sqrt(a[i] * b[i]);
  return Math.sqrt(Math.max(0, 1 - bc));
}

export interface OpcoesDeCorte {
  limiar?: number;
  janela?: number;
  sigmas?: number;
  minimoEntreCortes?: number;
}

export function detectCuts(histogramas: Float32Array[], op: OpcoesDeCorte = {}): number[] {
  const limiar = op.limiar ?? 0.35, janela = op.janela ?? 8, sigmas = op.sigmas ?? 4, minimo = op.minimoEntreCortes ?? 4;
  const d = histogramas.slice(1).map((h, i) => histogramDistance(histogramas[i], h));
  const cortes: number[] = [];
  d.forEach((v, i) => {
    const viz = d.slice(Math.max(0, i - janela), i).concat(d.slice(i + 1, i + 1 + janela));
    const media = viz.length ? viz.reduce((a, b) => a + b, 0) / viz.length : 0;
    const desvio = viz.length ? Math.sqrt(viz.reduce((a, b) => a + (b - media) ** 2, 0) / viz.length) : 0;
    const quadro = i + 1;
    if (v > limiar && v > media + sigmas * desvio && (!cortes.length || quadro - cortes[cortes.length - 1] >= minimo)) cortes.push(quadro);
  });
  return cortes;
}

const hex = ([r, g, b]: Rgb) => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');

export function palette(img: ImageLike, k = 5, maxAmostras = 6000): { cor: string; peso: number }[] {
  const n = img.width * img.height, passo = Math.max(1, Math.floor(n / maxAmostras));
  const pts: Rgb[] = [];
  for (let i = 0; i < n; i += passo) { const p = i * 4; pts.push(rgbToLab(img.data[p] / 255, img.data[p + 1] / 255, img.data[p + 2] / 255)); }
  if (!pts.length) return [];
  const centros: Rgb[] = [pts[Math.floor(pts.length / 2)]];
  const dist = (a: Rgb, b: Rgb) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  while (centros.length < Math.min(k, pts.length)) {
    let melhor = 0, idx = 0;
    pts.forEach((p, i) => { const d = Math.min(...centros.map((c) => dist(p, c))); if (d > melhor) { melhor = d; idx = i; } });
    centros.push(pts[idx]);
  }
  const grupo = new Int32Array(pts.length);
  for (let it = 0; it < 12; it++) {
    pts.forEach((p, i) => { let m = Infinity; centros.forEach((c, j) => { const d = dist(p, c); if (d < m) { m = d; grupo[i] = j; } }); });
    centros.forEach((_, j) => {
      let s0 = 0, s1 = 0, s2 = 0, c = 0;
      pts.forEach((p, i) => { if (grupo[i] === j) { s0 += p[0]; s1 += p[1]; s2 += p[2]; c++; } });
      if (c) centros[j] = [s0 / c, s1 / c, s2 / c];
    });
  }
  const contagem = centros.map((_, j) => grupo.reduce((a, g) => a + (g === j ? 1 : 0), 0));
  return centros
    .map((c, j) => ({ cor: hex(labToRgb(...c)), peso: contagem[j] / pts.length }))
    .filter((x) => x.peso > 0)
    .sort((a, b) => b.peso - a.peso);
}

export function averageColor(img: ImageLike, passo = 4): string {
  const n = img.width * img.height;
  let L = 0, A = 0, B = 0, c = 0;
  for (let i = 0; i < n; i += passo) {
    const p = i * 4;
    const [l, a, b] = rgbToLab(img.data[p] / 255, img.data[p + 1] / 255, img.data[p + 2] / 255);
    L += l; A += a; B += b; c++;
  }
  return hex(labToRgb(L / c, A / c, B / c));
}

export interface Ritmo { planos: number; duracaoMedia: number; mediana: number; desvio: number; maisCurto: number; maisLongo: number; variacao: number }

export function rhythmStats(duracoes: number[]): Ritmo {
  const d = duracoes.filter((x) => x > 0).sort((a, b) => a - b);
  if (!d.length) return { planos: 0, duracaoMedia: 0, mediana: 0, desvio: 0, maisCurto: 0, maisLongo: 0, variacao: 0 };
  const media = d.reduce((a, b) => a + b, 0) / d.length;
  const mediana = d.length % 2 ? d[(d.length - 1) / 2] : (d[d.length / 2 - 1] + d[d.length / 2]) / 2;
  const desvio = Math.sqrt(d.reduce((a, b) => a + (b - media) ** 2, 0) / d.length);
  return { planos: d.length, duracaoMedia: media, mediana, desvio, maisCurto: d[0], maisLongo: d[d.length - 1], variacao: media ? desvio / media : 0 };
}

export function compareRhythm(a: Ritmo, b: Ritmo): { razao: number; maisLento: 'a' | 'b' | 'igual' } {
  if (!a.duracaoMedia || !b.duracaoMedia) return { razao: 1, maisLento: 'igual' };
  const razao = a.duracaoMedia / b.duracaoMedia;
  return { razao, maisLento: Math.abs(razao - 1) < 0.05 ? 'igual' : razao > 1 ? 'a' : 'b' };
}

export interface Trecho { inicio: number; fim: number }
export interface AnaliseDeAudio { janela: number; niveis: number[]; limiar: number; silencios: Trecho[]; fracaoDeSilencio: number }

export function analyzeAudio(amostras: Float32Array, taxa: number, op: { janela?: number; limiar?: number; minimo?: number } = {}): AnaliseDeAudio {
  const janela = op.janela ?? 0.1, minimo = op.minimo ?? 0.6;
  const n = Math.max(1, Math.round(taxa * janela));
  const niveis: number[] = [];
  for (let i = 0; i < amostras.length; i += n) {
    let s = 0, c = 0;
    for (let k = i; k < Math.min(amostras.length, i + n); k++) { s += amostras[k] * amostras[k]; c++; }
    niveis.push(c ? 10 * Math.log10(s / c + 1e-12) : -120);
  }
  const ordenados = [...niveis].sort((a, b) => a - b);
  const piso = ordenados[Math.floor(ordenados.length * 0.05)] ?? -120;
  const limiar = op.limiar ?? Math.max(-55, Math.min(-35, piso + 10));
  const silencios: Trecho[] = [];
  let inicio = -1;
  niveis.forEach((v, i) => {
    if (v < limiar && inicio < 0) inicio = i;
    if ((v >= limiar || i === niveis.length - 1) && inicio >= 0) {
      const fim = v >= limiar ? i : i + 1;
      if ((fim - inicio) * janela >= minimo) silencios.push({ inicio: inicio * janela, fim: fim * janela });
      inicio = -1;
    }
  });
  const total = niveis.length * janela;
  const silencio = silencios.reduce((a, t) => a + t.fim - t.inicio, 0);
  return { janela, niveis, limiar, silencios, fracaoDeSilencio: total ? silencio / total : 0 };
}

export function silenceIn(a: AnaliseDeAudio, trecho: Trecho): number {
  const dur = trecho.fim - trecho.inicio;
  if (dur <= 0) return 0;
  const s = a.silencios.reduce((acc, t) => acc + Math.max(0, Math.min(t.fim, trecho.fim) - Math.max(t.inicio, trecho.inicio)), 0);
  return s / dur;
}
