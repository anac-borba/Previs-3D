import { inverter, matrizRgbParaXYZ, multiplicar, aplicarMatriz, type Matriz, type Rgb } from './espacos.js';

type Ponto = [number, number];
export interface Primarias { primarias: [Ponto, Ponto, Ponto]; branco: Ponto }

const PRIM_AP0: Primarias = { primarias: [[0.7347, 0.2653], [0, 1], [0.0001, -0.077]], branco: [0.32168, 0.33767] };
const PRIM_AP1: Primarias = { primarias: [[0.713, 0.293], [0.165, 0.83], [0.128, 0.044]], branco: [0.32168, 0.33767] };
const PRIM_CAM16: Primarias = { primarias: [[0.8336, 0.1735], [2.3854, -1.4659], [0.087, -0.125]], branco: [0.333, 0.333] };

const LUM_REF = 100, L_A = 100, Y_B = 20, SURROUND = [0.9, 0.59, 0.9], J_ESCALA = 100;
const NL_OFFSET = 0.2713 * 100, NL_ESCALA = 4 * 100;
const CHROMA_COMPRESS = 2.4, CHROMA_COMPRESS_FACT = 3.3, CHROMA_EXPAND = 1.3, CHROMA_EXPAND_FACT = 0.69, CHROMA_EXPAND_THR = 0.5;
const SMOOTH_CUSPS = 0.12, SMOOTH_M = 0.27, CUSP_MID_BLEND = 1.3, FOCUS_GAIN_BLEND = 0.3, FOCUS_DISTANCE = 1.35, FOCUS_DISTANCE_SCALING = 1.75;
const COMPRESSION_THRESHOLD = 0.75, HUE_LIMIT = 360, CANTOS = 6, TOTAL_CANTOS = CANTOS + 2;
const TAB = 360, TAB_BASE = 1, TAB_TOTAL = TAB + 3, TAB_SUP = TAB_BASE + TAB, TAB_ULT = TAB_SUP - 1;

const lerp = (a: number, b: number, t: number) => a + t * (b - a);
const lerp3 = (a: number[], b: number[], t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const _deRadianos = (v: number) => { const y = (180 * v) / Math.PI; return y < 0 ? y + HUE_LIMIT : y; };
const paraRadianos = (v: number) => (Math.PI * v) / 180;
const vezes = (k: number, v: number[]): Rgb => [k * v[0], k * v[1], k * v[2]];
const diag = (s: number[]): Matriz => [s[0], 0, 0, 0, s[1], 0, 0, 0, s[2]];

function _comprimir(rc: number) { const f = Math.pow(rc, 0.42); return f / (NL_OFFSET + f); }
function _descomprimir(ra: number) { const r = Math.min(ra, 0.99); return Math.pow((NL_OFFSET * r) / (1 - r), 1 / 0.42); }
const comprimir = (v: number) => Math.sign(v) * _comprimir(Math.abs(v));
const descomprimir = (v: number) => Math.sign(v) * _descomprimir(Math.abs(v));

interface ParamsJMh { rgbParaCam: Matriz; camParaRgb: Matriz; coneParaAab: Matriz; aabParaCone: Matriz; FLn: number; cz: number; invCz: number; AwJ: number; invAwJ: number }

const gamaModelo = () => SURROUND[1] * (1.48 + Math.sqrt(Y_B / LUM_REF));

function paramsJMh(p: Primarias): ParamsJMh {
  const base: Matriz = [2, 1, 1 / 20, 1, -12 / 11, 1 / 11, 1 / 9, 1 / 9, -2 / 9];
  const m16 = inverter(matrizRgbParaXYZ(PRIM_CAM16)), rgbParaXyz = matrizRgbParaXYZ(p);
  const XYZw = aplicarMatriz(rgbParaXyz, [LUM_REF, LUM_REF, LUM_REF]), Yw = XYZw[1], RGBw = aplicarMatriz(m16, XYZw);
  const K = 1 / (5 * L_A + 1), K4 = K ** 4;
  const FL = 0.2 * K4 * (5 * L_A) + 0.1 * (1 - K4) ** 2 * Math.cbrt(5 * L_A), FLn = FL / LUM_REF;
  const cz = gamaModelo();
  const D = [FLn * Yw / RGBw[0], FLn * Yw / RGBw[1], FLn * Yw / RGBw[2]];
  const RGBaw = [0, 1, 2].map((i) => comprimir(D[i] * RGBw[i]));
  const cr = multiplicar(diag([NL_ESCALA, NL_ESCALA, NL_ESCALA]), base);
  const Aw = cr[0] * RGBaw[0] + cr[1] * RGBaw[1] + cr[2] * RGBaw[2];
  const AwJ = _comprimir(FL);
  const rgbParaCam16 = multiplicar(multiplicar(m16, rgbParaXyz), diag([LUM_REF, LUM_REF, LUM_REF]));
  const rgbParaCam = multiplicar(diag(D), rgbParaCam16);
  const s = 43 * SURROUND[2];
  const coneParaAab: Matriz = [cr[0] / Aw, cr[1] / Aw, cr[2] / Aw, cr[3] * s, cr[4] * s, cr[5] * s, cr[6] * s, cr[7] * s, cr[8] * s];
  return { rgbParaCam, camParaRgb: inverter(rgbParaCam), coneParaAab, aabParaCone: inverter(coneParaAab), FLn, cz, invCz: 1 / cz, AwJ, invAwJ: 1 / AwJ };
}

const AparaJ = (A: number, cz: number) => J_ESCALA * Math.pow(A, cz);
const JparaA = (J: number, invCz: number) => Math.pow(J / J_ESCALA, invCz);
const _AparaY = (A: number, p: ParamsJMh) => _descomprimir(p.AwJ * A) / p.FLn;
const _JparaY = (J: number, p: ParamsJMh) => _AparaY(JparaA(J, p.invCz), p);
const _YparaJ = (Y: number, p: ParamsJMh) => AparaJ(_comprimir(Y * p.FLn) * p.invAwJ, p.cz);
const YparaJ = (Y: number, p: ParamsJMh) => Math.sign(Y) * _YparaJ(Math.abs(Y), p);

function rgbParaAab(rgb: Rgb, p: ParamsJMh): Rgb {
  const m = aplicarMatriz(p.rgbParaCam, rgb);
  return aplicarMatriz(p.coneParaAab, [comprimir(m[0]), comprimir(m[1]), comprimir(m[2])]);
}
function aabParaJMh(Aab: Rgb, p: ParamsJMh): Rgb {
  if (Aab[0] <= 0) return [0, 0, 0];
  return [AparaJ(Aab[0], p.cz), Math.hypot(Aab[1], Aab[2]), _deRadianos(Math.atan2(Aab[2], Aab[1]))];
}
const rgbParaJMh = (rgb: Rgb, p: ParamsJMh) => aabParaJMh(rgbParaAab(rgb, p), p);
const JMhParaAab = (JMh: Rgb, c: number, s: number, p: ParamsJMh): Rgb => [JparaA(JMh[0], p.invCz), JMh[1] * c, JMh[1] * s];
function aabParaRgb(Aab: Rgb, p: ParamsJMh): Rgb {
  const a = aplicarMatriz(p.aabParaCone, Aab);
  return aplicarMatriz(p.camParaRgb, [descomprimir(a[0]), descomprimir(a[1]), descomprimir(a[2])]);
}
function JMhParaRgb(JMh: Rgb, p: ParamsJMh): Rgb {
  const h = paraRadianos(JMh[2]);
  return aabParaRgb(JMhParaAab(JMh, Math.cos(h), Math.sin(h), p), p);
}

function normaCroma(c1: number, s1: number, escala: number) {
  const c2 = 2 * c1 * c1 - 1, s2 = 2 * c1 * s1, c3 = 4 * c1 ** 3 - 3 * c1, s3 = 3 * s1 - 4 * s1 ** 3;
  return (11.34072 * c1 + 16.46899 * c2 + 7.8838 * c3 + 14.66441 * s1 - 6.37224 * s2 + 9.19364 * s3 + 77.12896) * escala;
}

function pe(x: number, limite: number, k1i: number, k2i: number) {
  if (x > limite) return x;
  const k2 = Math.max(k2i, 0.001), k1 = Math.sqrt(k1i * k1i + k2 * k2), k3 = (limite + k1) / (limite + k2);
  const mb = k3 * x - k1, mac = k2 * k3 * x;
  return 0.5 * (mb + Math.sqrt(mb * mb + 4 * mac));
}
function peInv(x: number, limite: number, k1i: number, k2i: number) {
  if (x > limite) return x;
  const k2 = Math.max(k2i, 0.001), k1 = Math.sqrt(k1i * k1i + k2 * k2), k3 = (limite + k1) / (limite + k2);
  return (x * x + k1 * x) / (k3 * (x + k2));
}

interface ParamsTom { n: number; nr: number; g: number; t1: number; ct: number; s2: number; u2: number; m2: number; limiteIda: number; limiteVolta: number; logPico: number }

function paramsTom(n: number): ParamsTom {
  const nr = 100, g = 1.15, c = 0.18, cd = 10.013, wg = 0.14, t1 = 0.04, rMin = 128, rMax = 896;
  const rHit = rMin + (rMax - rMin) * (Math.log(n / nr) / Math.log(10000 / 100));
  const m0 = n / nr, m1 = 0.5 * (m0 + Math.sqrt(m0 * (m0 + 4 * t1)));
  const u = Math.pow((rHit / m1) / ((rHit / m1) + 1), g), m = m1 / u;
  const wi = Math.log(n / 100) / Math.log(2), ct = (cd / nr) * (1 + wi * wg);
  const gip = 0.5 * (ct + Math.sqrt(ct * (ct + 4 * t1)));
  const gipp2 = -(m1 * Math.pow(gip / m, 1 / g)) / (Math.pow(gip / m, 1 / g) - 1);
  const w2 = c / gipp2, s2 = w2 * m1 * LUM_REF, u2 = Math.pow((rHit / m1) / ((rHit / m1) + w2), g), m2 = m1 / u2;
  return { n, nr, g, t1, ct, s2, u2, m2, limiteIda: 8 * rHit, limiteVolta: n / (u2 * nr), logPico: Math.log10(n / nr) };
}

function curvaTom(Y: number, t: ParamsTom, inverso: boolean) {
  if (inverso) {
    const Z = Math.max(0, Math.min(t.limiteVolta, Y / LUM_REF));
    const f = (Z + Math.sqrt(Z * (4 * t.t1 + Z))) / 2;
    if (f <= 0) return 0;
    return t.s2 / (Math.pow(t.m2 / f, 1 / t.g) - 1);
  }
  const f = t.m2 * Math.pow(Y / (Y + t.s2), t.g);
  return Math.max(0, (f * f) / (f + t.t1)) * t.nr;
}

interface Compartilhado { limiteJ: number; gamaInv: number; alcance: Float64Array }
interface Resolvido { limiteJ: number; gamaInv: number; alcanceM: number }
interface ParamsCroma { sat: number; satThr: number; compr: number; escala: number }
interface ParamsGamut { midJ: number; focusDist: number; gamaInferiorInv: number; busca: [number, number]; matizes: Float64Array; cusps: number[][] }

function croma(JMh: Rgb, Jts: number, Mnorm: number, r: Resolvido, c: ParamsCroma): Rgb {
  const [J, M, h] = JMh;
  let Mcp = M;
  if (M !== 0) {
    const nJ = Jts / r.limiteJ, snJ = Math.max(0, 1 - nJ), limite = (Math.pow(nJ, r.gamaInv) * r.alcanceM) / Mnorm;
    Mcp = (M * Math.pow(Jts / J, r.gamaInv)) / Mnorm;
    Mcp = limite - pe(limite - Mcp, limite - 0.001, snJ * c.sat, Math.sqrt(nJ * nJ + c.satThr));
    Mcp = pe(Mcp, limite, nJ * c.compr, snJ) * Mnorm;
  }
  return [Jts, Mcp, h];
}

function cromaInv(JMh: Rgb, J: number, Mnorm: number, r: Resolvido, c: ParamsCroma): Rgb {
  const [Jts, Mcp, h] = JMh;
  let M = Mcp;
  if (Mcp !== 0) {
    const nJ = Jts / r.limiteJ, snJ = Math.max(0, 1 - nJ), limite = (Math.pow(nJ, r.gamaInv) * r.alcanceM) / Mnorm;
    M = peInv(Mcp / Mnorm, limite, nJ * c.compr, snJ);
    M = limite - peInv(limite - M, limite - 0.001, snJ * c.sat, Math.sqrt(nJ * nJ + c.satThr));
    M = M * Mnorm * Math.pow(Jts / J, -r.gamaInv);
  }
  return [J, M, h];
}

const qualquerNegativo = (v: Rgb) => v[0] < 0 || v[1] < 0 || v[2] < 0;

function tabelaAlcance(p: ParamsJMh, limiteJ: number): Float64Array {
  const t = new Float64Array(TAB_TOTAL);
  for (let i = 0; i < TAB; i++) {
    let baixo = 0, alto = 50, fora = false;
    while (!fora && alto < 1300) {
      fora = qualquerNegativo(JMhParaRgb([limiteJ, alto, i], p));
      if (!fora) { baixo = alto; alto += 50; }
    }
    while (alto - baixo > 1e-2) {
      const m = (alto + baixo) / 2;
      if (qualquerNegativo(JMhParaRgb([limiteJ, m, i], p))) alto = m; else baixo = m;
    }
    t[i + TAB_BASE] = alto;
  }
  t[0] = t[TAB_ULT]; t[TAB_SUP] = t[TAB_BASE]; t[TAB_SUP + 1] = t[TAB_BASE + 1];
  return t;
}

function alcanceDaTabela(h: number, t: Float64Array) {
  const base = Math.trunc(h);
  return lerp(t[base + TAB_BASE], t[base + TAB_BASE + 1], h - base);
}

const cantoDoCubo = (c: number): Rgb => [+(((c + 1) % CANTOS) < 3), +(((c + 5) % CANTOS) < 3), +(((c + 3) % CANTOS) < 3)];

function ordenarCantos(JMh: Rgb[]): number {
  let min = 0;
  for (let i = 0; i < CANTOS; i++) if (JMh[i][2] < JMh[min][2]) min = i;
  return min;
}

function cantosLimite(p: ParamsJMh, pico: number) {
  const rgbT: Rgb[] = [], jmhT: Rgb[] = [];
  for (let i = 0; i < CANTOS; i++) { rgbT.push(vezes(pico / LUM_REF, cantoDoCubo(i))); jmhT.push(rgbParaJMh(rgbT[i], p)); }
  const min = ordenarCantos(jmhT);
  const rgb: Rgb[] = new Array(TOTAL_CANTOS), jmh: Rgb[] = new Array(TOTAL_CANTOS);
  for (let i = 0; i < CANTOS; i++) { rgb[i + 1] = rgbT[(i + min) % CANTOS]; jmh[i + 1] = [...jmhT[(i + min) % CANTOS]] as Rgb; }
  rgb[0] = rgb[CANTOS]; rgb[CANTOS + 1] = rgb[1];
  jmh[0] = [jmh[CANTOS][0], jmh[CANTOS][1], jmh[CANTOS][2] - HUE_LIMIT];
  jmh[CANTOS + 1] = [jmh[1][0], jmh[1][1], jmh[1][2] + HUE_LIMIT];
  return { rgb, jmh };
}

function cantosAlcance(p: ParamsJMh, limiteJ: number, maximo: number): Rgb[] {
  const limiteA = JparaA(limiteJ, p.invCz), temp: Rgb[] = [];
  for (let i = 0; i < CANTOS; i++) {
    const v = cantoDoCubo(i);
    let baixo = 0, alto = maximo;
    while (alto - baixo > 1e-3) {
      const t = (baixo + alto) / 2, A = rgbParaAab(vezes(t, v), p)[0];
      if (A < limiteA) baixo = t; else alto = t;
      if (A === limiteA) break;
    }
    temp.push(rgbParaJMh(vezes(alto, v), p));
  }
  const min = ordenarCantos(temp);
  const jmh: Rgb[] = new Array(TOTAL_CANTOS);
  for (let i = 0; i < CANTOS; i++) jmh[i + 1] = [...temp[(i + min) % CANTOS]] as Rgb;
  jmh[0] = [jmh[CANTOS][0], jmh[CANTOS][1], jmh[CANTOS][2] - HUE_LIMIT];
  jmh[CANTOS + 1] = [jmh[1][0], jmh[1][1], jmh[1][2] + HUE_LIMIT];
  return jmh;
}

function matizesOrdenadas(alcance: Rgb[], tela: Rgb[]): number[] {
  const out: number[] = [];
  let a = 1, d = 1;
  while (a < CANTOS + 1 || d < CANTOS + 1) {
    const ha = alcance[a][2], hd = tela[d][2];
    if (ha === hd) { out.push(ha); a++; d++; }
    else if (ha < hd) { out.push(ha); a++; }
    else { out.push(hd); d++; }
  }
  return out;
}

function tabelaDeMatizes(ordenadas: number[]): Float64Array {
  const t = new Float64Array(TAB_TOTAL), n = ordenadas.length, amostras = new Array(2 * CANTOS + 2).fill(0);
  let ultimo = -1, minIdx = ordenadas[0] === 0 ? 0 : 1;
  for (let i = 0; i < n; i++) {
    let idx = Math.min(Math.max(Math.round(ordenadas[i] * (TAB / HUE_LIMIT)), minIdx), TAB - 1);
    if (ultimo === idx) {
      if (i > 1 && amostras[i - 2] !== amostras[i - 1] - 1) amostras[i - 1] -= 1;
      else idx += 1;
    }
    amostras[i] = Math.min(idx, TAB - 1);
    ultimo = minIdx = idx;
  }
  const intervalo = (qtd: number, de: number, ate: number, base: number) => { const d = (ate - de) / qtd; for (let k = 0; k < qtd; k++) t[base + k] = de + k * d; };
  let total = 0, i = 0;
  intervalo(amostras[0], 0, ordenadas[0], total + 1); total += amostras[0];
  for (i = 1; i < n; i++) { const q = amostras[i] - amostras[i - 1]; intervalo(q, ordenadas[i - 1], ordenadas[i], total + 1); total += q; }
  intervalo(TAB - total, ordenadas[i - 1], HUE_LIMIT, total + 1);
  t[0] = t[TAB_ULT] - HUE_LIMIT; t[TAB_SUP] = t[TAB_BASE] + HUE_LIMIT; t[TAB_SUP + 1] = t[TAB_BASE + 1] + HUE_LIMIT;
  return t;
}

function cuspNaTela(h: number, rgb: Rgb[], jmh: Rgb[], p: ParamsJMh, anterior: [number, number]): [number, number] {
  let sup = 1;
  for (let i = 1; i < TOTAL_CANTOS; i++) if (jmh[i][2] > h) { sup = i; break; }
  const inf = sup - 1;
  if (jmh[inf][2] === h) return [jmh[inf][0], jmh[inf][1]];
  let tInf = sup === anterior[0] ? anterior[1] : 0, tSup = 1, t = 0, J: Rgb = [0, 0, 0];
  while (tSup - tInf > 1e-7) {
    t = (tInf + tSup) / 2; J = rgbParaJMh(lerp3(rgb[inf], rgb[sup], t), p);
    if (J[2] < jmh[inf][2]) tSup = t;
    else if (J[2] >= jmh[sup][2]) tInf = t;
    else if (J[2] > h) tSup = t;
    else tInf = t;
  }
  t = (tInf + tSup) / 2; J = rgbParaJMh(lerp3(rgb[inf], rgb[sup], t), p);
  anterior[0] = sup; anterior[1] = t;
  return [J[0], J[1]];
}

function ganhoFoco(J: number, limiar: number, limiteJ: number, dist: number) {
  let g = limiteJ * dist;
  if (J > limiar) { let a = Math.log10((limiteJ - limiar) / Math.max(0.0001, limiteJ - J)); a = a * a + 1; g *= a; }
  return g;
}

function interseccaoJ(J: number, M: number, focoJ: number, maxJ: number, ganho: number) {
  const Ms = M / ganho, a = Ms / focoJ;
  if (J < focoJ) { const b = 1 - Ms, c = -J; return (-2 * c) / (b + Math.sqrt(b * b - 4 * a * c)); }
  const b = -(1 + Ms + maxJ * a), c = maxJ * Ms + J;
  return (-2 * c) / (b - Math.sqrt(b * b - 4 * a * c));
}

function sminEscalado(a: number, b: number, ref: number) {
  const s = SMOOTH_CUSPS * ref, h = Math.max(s - Math.abs(a - b), 0) / s;
  return Math.min(a, b) - h * h * h * s * (1 / 6);
}

const inclinacao = (Ji: number, focoJ: number, limiteJ: number, ganho: number) => ((Ji < focoJ ? Ji : limiteJ - Ji) * (Ji - focoJ)) / (focoJ * ganho);

function borda(Ji: number, incl: number, gInv: number, Jmax: number, Mmax: number, Jref: number) {
  return (Jref * Math.pow(Ji / Jref, gInv) * Mmax) / (Jmax - incl * Mmax);
}

function limiteDoGamut(cusp: number[], Jmax: number, gTopoInv: number, gBaseInv: number, JiFonte: number, incl: number, JiCusp: number) {
  const inferior = borda(JiFonte, incl, gBaseInv, cusp[0], cusp[1], JiCusp);
  const superior = borda(Math.max(0, Jmax - JiFonte), -incl, gTopoInv, Jmax - cusp[0], cusp[1], Jmax - JiCusp);
  return sminEscalado(inferior, superior, cusp[1]);
}

function remapM(M: number, gamutM: number, alcanceM: number, inverso: boolean) {
  const prop = Math.max(gamutM / alcanceM, COMPRESSION_THRESHOLD), limiar = prop * gamutM;
  if (M <= limiar || prop >= 1) return M;
  const mo = M - limiar, go = gamutM - limiar, ro = alcanceM - limiar, escala = ro / (ro / go - 1), nd = mo / escala;
  if (inverso) return limiar + (nd >= 1 ? escala : escala * -(nd / (nd - 1)));
  return limiar + (escala * nd) / (1 + nd);
}

interface PorMatiz { gBaseInv: number; cusp: number[]; gTopoInv: number; focoJ: number; limiar: number }

const focoJ = (cuspJ: number, midJ: number, limiteJ: number) => lerp(cuspJ, midJ, Math.min(1, CUSP_MID_BLEND - cuspJ / limiteJ));

function intervaloDeMatiz(h: number, t: Float64Array, busca: [number, number]) {
  let i = TAB_BASE + Math.trunc(h);
  let lo = Math.max(0, i + busca[0]), hi = Math.min(TAB_SUP, i + busca[1]);
  while (lo + 1 < hi) { if (h > t[i]) lo = i; else hi = i; i = Math.trunc((lo + hi) / 2); }
  return Math.max(1, hi);
}

function porMatiz(h: number, r: Resolvido, g: ParamsGamut): PorMatiz {
  const hi = intervaloDeMatiz(h, g.matizes, g.busca), t = (h - g.matizes[hi - 1]) / (g.matizes[hi] - g.matizes[hi - 1]);
  const c = lerp3(g.cusps[hi - 1], g.cusps[hi], t);
  return { gBaseInv: g.gamaInferiorInv, cusp: [c[0], c[1]], gTopoInv: c[2], focoJ: focoJ(c[0], g.midJ, r.limiteJ), limiar: lerp(c[0], r.limiteJ, FOCUS_GAIN_BLEND) };
}

function comprimirGamut(JMh: Rgb, Jx: number, r: Resolvido, g: ParamsGamut, m: PorMatiz, inverso: boolean): Rgb {
  const [J, M, h] = JMh;
  const ganho = ganhoFoco(Jx, m.limiar, r.limiteJ, g.focusDist);
  const Ji = interseccaoJ(J, M, m.focoJ, r.limiteJ, ganho);
  const incl = inclinacao(Ji, m.focoJ, r.limiteJ, ganho);
  const JiCusp = interseccaoJ(m.cusp[0], m.cusp[1], m.focoJ, r.limiteJ, ganho);
  const gM = limiteDoGamut(m.cusp, r.limiteJ, m.gTopoInv, m.gBaseInv, Ji, incl, JiCusp);
  if (gM <= 0) return [J, 0, h];
  const aM = borda(Ji, incl, r.gamaInv, r.limiteJ, r.alcanceM, r.limiteJ);
  const novoM = remapM(M, gM, aM, inverso);
  return [Ji + novoM * incl, novoM, h];
}

function gamutIda(JMh: Rgb, r: Resolvido, g: ParamsGamut): Rgb {
  const [J, M, h] = JMh;
  if (J <= 0) return [0, 0, h];
  if (M <= 0 || J > r.limiteJ) return [J, 0, h];
  return comprimirGamut(JMh, J, r, g, porMatiz(h, r, g), false);
}

function gamutVolta(JMh: Rgb, r: Resolvido, g: ParamsGamut): Rgb {
  const [J, M, h] = JMh;
  if (J <= 0) return [0, 0, h];
  if (M <= 0 || J > r.limiteJ) return [J, 0, h];
  const m = porMatiz(h, r, g);
  let Jx = J;
  if (Jx > m.limiar) Jx = comprimirGamut(JMh, Jx, r, g, m, true)[0];
  return comprimirGamut(JMh, Jx, r, g, m, true);
}

function ajustarGamaSuperior(matizes: Float64Array, cusps: number[][], pico: number, limiteJ: number, midJ: number, dist: number, gBaseInv: number, p: ParamsJMh) {
  const posicoes = [0.01, 0.1, 0.5, 0.8, 0.99], lumLimite = pico / LUM_REF;
  for (let i = TAB_BASE; i < TAB_SUP; i++) {
    const h = matizes[i], cusp = [cusps[i][0], cusps[i][1]];
    const limiar = lerp(cusp[0], limiteJ, FOCUS_GAIN_BLEND), fJ = focoJ(cusp[0], midJ, limiteJ);
    const dados = posicoes.map((pos) => {
      const tJ = lerp(cusp[0], limiteJ, pos), ganho = ganhoFoco(tJ, limiar, limiteJ, dist), Ji = interseccaoJ(tJ, cusp[1], fJ, limiteJ, ganho);
      return { Ji, incl: inclinacao(Ji, fJ, limiteJ, ganho), JiCusp: interseccaoJ(cusp[0], cusp[1], fJ, limiteJ, ganho) };
    });
    const cabe = (gama: number) => dados.every((d) => {
      const M = limiteDoGamut(cusp, limiteJ, 1 / gama, gBaseInv, d.Ji, d.incl, d.JiCusp);
      const rgb = JMhParaRgb([d.Ji + d.incl * M, M, h], p);
      return rgb[0] > lumLimite || rgb[1] > lumLimite || rgb[2] > lumLimite;
    });
    let baixo = 0, alto = 0.4, achou = false;
    while (!achou && alto < 5) { if (!cabe(alto)) { baixo = alto; alto += 0.4; } else achou = true; }
    while (alto - baixo > 1e-5) { const t = (alto + baixo) / 2; if (cabe(t)) alto = t; else baixo = t; }
    cusps[i][2] = 1 / alto;
  }
  cusps[0][2] = cusps[TAB_ULT][2]; cusps[TAB_SUP][2] = cusps[TAB_BASE][2]; cusps[TAB_SUP + 1][2] = cusps[TAB_BASE + 1][2];
}

function paramsGamut(pico: number, pIn: ParamsJMh, pLim: ParamsJMh, tom: ParamsTom, sh: Compartilhado, alcance: ParamsJMh): ParamsGamut {
  const midJ = YparaJ(tom.ct * LUM_REF, pIn);
  const focusDist = FOCUS_DISTANCE + FOCUS_DISTANCE * FOCUS_DISTANCE_SCALING * tom.logPico;
  const gamaInferiorInv = 1 / (1.14 + 0.07 * tom.logPico);
  const cantosA = cantosAlcance(alcance, sh.limiteJ, tom.limiteIda);
  const lim = cantosLimite(pLim, pico);
  const matizes = tabelaDeMatizes(matizesOrdenadas(cantosA, lim.jmh));
  const cusps: number[][] = Array.from({ length: TAB_TOTAL }, () => [0, 0, 0]);
  const anterior: [number, number] = [0, 0];
  for (let i = TAB_BASE; i < TAB_SUP; i++) {
    const JM = cuspNaTela(matizes[i], lim.rgb, lim.jmh, pLim, anterior);
    cusps[i] = [JM[0], JM[1] * (1 + SMOOTH_M * SMOOTH_CUSPS), matizes[i]];
  }
  cusps[0] = [cusps[TAB_ULT][0], cusps[TAB_ULT][1], matizes[0]];
  cusps[TAB_SUP] = [cusps[TAB_BASE][0], cusps[TAB_BASE][1], matizes[TAB_SUP]];
  cusps[TAB_SUP + 1] = [cusps[TAB_BASE + 1][0], cusps[TAB_BASE + 1][1], matizes[TAB_SUP + 1]];
  const busca: [number, number] = [0, 1];
  for (let i = TAB_BASE; i < TAB_SUP; i++) {
    const delta = i - (TAB_BASE + Math.trunc(cusps[i][2]));
    busca[0] = Math.min(busca[0], delta); busca[1] = Math.max(busca[1], delta + 1);
  }
  ajustarGamaSuperior(matizes, cusps, pico, sh.limiteJ, midJ, focusDist, gamaInferiorInv, pLim);
  return { midJ, focusDist, gamaInferiorInv, busca, matizes, cusps };
}

/** A renderização de tela do ACES 2.0 (ACES2065-1 → RGB linear nas primárias limite), igual à do OpenColorIO. */
export function aces2Renderizacao(pico: number, limite: Primarias): [(rgb: Rgb) => Rgb, (rgb: Rgb) => Rgb] {
  const pIn = paramsJMh(PRIM_AP0), pOut = paramsJMh(limite), tom = paramsTom(pico), alcance = paramsJMh(PRIM_AP1);
  const sh: Compartilhado = { limiteJ: YparaJ(pico, pIn), gamaInv: 1 / gamaModelo(), alcance: tabelaAlcance(alcance, YparaJ(pico, pIn)) };
  const escalaCroma = Math.pow(0.03379 * pico, 0.30596) - 0.45135;
  const c: ParamsCroma = {
    sat: Math.max(0.2, CHROMA_EXPAND - CHROMA_EXPAND * CHROMA_EXPAND_FACT * tom.logPico),
    satThr: CHROMA_EXPAND_THR / tom.n,
    compr: CHROMA_COMPRESS + CHROMA_COMPRESS * CHROMA_COMPRESS_FACT * tom.logPico,
    escala: escalaCroma,
  };
  const g = paramsGamut(pico, pIn, pOut, tom, sh, alcance);
  const resolver = (h: number): Resolvido => ({ limiteJ: sh.limiteJ, gamaInv: sh.gamaInv, alcanceM: alcanceDaTabela(h, sh.alcance) });

  const ida = (rgb: Rgb): Rgb => {
    const Aab = rgbParaAab(rgb, pIn), JMh = aabParaJMh(Aab, pIn), r = resolver(JMh[2]);
    const hr = paraRadianos(JMh[2]), cs = Math.cos(hr), sn = Math.sin(hr), Mnorm = normaCroma(cs, sn, c.escala);
    const Jts = Math.sign(Aab[0]) * _YparaJ(curvaTom(_AparaY(Aab[0], pIn), tom, false), pIn);
    return aabParaRgb(JMhParaAab(gamutIda(croma(JMh, Jts, Mnorm, r, c), r, g), cs, sn, pOut), pOut);
  };
  const volta = (rgb: Rgb): Rgb => {
    const JMhc = rgbParaJMh(rgb, pOut), r = resolver(JMhc[2]);
    const hr = paraRadianos(JMhc[2]), cs = Math.cos(hr), sn = Math.sin(hr), Mnorm = normaCroma(cs, sn, c.escala);
    const tm = gamutVolta(JMhc, r, g);
    const J = Math.sign(tm[0]) * _YparaJ(curvaTom(_JparaY(Math.abs(tm[0]), pIn), tom, true), pIn);
    return aabParaRgb(JMhParaAab(cromaInv(tm, J, Mnorm, r, c), cs, sn, pIn), pIn);
  };
  return [ida, volta];
}

