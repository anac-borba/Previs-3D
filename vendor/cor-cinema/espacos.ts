export type Rgb = [number, number, number];
export type Matriz = [number, number, number, number, number, number, number, number, number];
export type Ponto = [number, number];

export interface Gamut {
  id: string;
  nome: string;
  primarias: [Ponto, Ponto, Ponto];
  branco: Ponto;
}

export interface Curva {
  id: string;
  nome: string;
  paraLinear(v: number): number;
  deLinear(v: number): number;
}

export interface EspacoDeCor {
  id: string;
  nome: string;
  tipo: 'camera' | 'aces' | 'tela';
  gamut: string;
  curva: string;
}

const D65: Ponto = [0.3127, 0.329];
const ACES: Ponto = [0.32168, 0.33767];

export const GAMUTS: Record<string, Gamut> = {
  ap0: { id: 'ap0', nome: 'ACES AP0', primarias: [[0.7347, 0.2653], [0, 1], [0.0001, -0.077]], branco: ACES },
  ap1: { id: 'ap1', nome: 'ACES AP1', primarias: [[0.713, 0.293], [0.165, 0.83], [0.128, 0.044]], branco: ACES },
  rec709: { id: 'rec709', nome: 'Rec.709 / sRGB', primarias: [[0.64, 0.33], [0.3, 0.6], [0.15, 0.06]], branco: D65 },
  p3d65: { id: 'p3d65', nome: 'P3-D65', primarias: [[0.68, 0.32], [0.265, 0.69], [0.15, 0.06]], branco: D65 },
  rec2020: { id: 'rec2020', nome: 'Rec.2020', primarias: [[0.708, 0.292], [0.17, 0.797], [0.131, 0.046]], branco: D65 },
  awg3: { id: 'awg3', nome: 'ARRI Wide Gamut 3', primarias: [[0.684, 0.313], [0.221, 0.848], [0.0861, -0.102]], branco: D65 },
  awg4: { id: 'awg4', nome: 'ARRI Wide Gamut 4', primarias: [[0.7347, 0.2653], [0.1424, 0.8576], [0.0991, -0.0308]], branco: D65 },
  sgamut3: { id: 'sgamut3', nome: 'Sony S-Gamut3', primarias: [[0.73, 0.28], [0.14, 0.855], [0.1, -0.05]], branco: D65 },
  sgamut3cine: { id: 'sgamut3cine', nome: 'Sony S-Gamut3.Cine', primarias: [[0.766, 0.275], [0.225, 0.8], [0.089, -0.087]], branco: D65 },
  vgamut: { id: 'vgamut', nome: 'Panasonic V-Gamut', primarias: [[0.73, 0.28], [0.165, 0.84], [0.1, -0.03]], branco: D65 },
  cgamut: { id: 'cgamut', nome: 'Canon Cinema Gamut', primarias: [[0.74, 0.27], [0.17, 1.14], [0.08, -0.1]], branco: D65 },
  applewg: { id: 'applewg', nome: 'Apple Wide Gamut', primarias: [[0.725, 0.301], [0.221, 0.814], [0.068, -0.076]], branco: D65 },
  rwg: { id: 'rwg', nome: 'RED Wide Gamut RGB', primarias: [[0.780308, 0.304253], [0.121595, 1.493994], [0.095612, -0.084589]], branco: D65 },
};

const srgbParaLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const srgbDeLinear = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const gama = (g: number) => ({
  paraLinear: (v: number) => (v > 0 ? Math.pow(v, g) : 0),
  deLinear: (v: number) => (v > 0 ? Math.pow(v, 1 / g) : 0),
});
const espelhar = (f: (v: number) => number) => (v: number) => (v < 0 ? -f(-v) : f(v));

export interface ConstantesLogC3 { cut: number; a: number; b: number; c: number; d: number; e: number; f: number }
/** A curva LogC3 muda com o índice de exposição (EI) da câmera. Constantes publicadas pela ARRI para SUP 3.x. */
export const LOGC3_POR_EI: Record<number, ConstantesLogC3> = {
  160: { cut: 0.005561, a: 5.555556, b: 0.080216, c: 0.269036, d: 0.381991, e: 5.842037, f: 0.092778 },
  200: { cut: 0.006208, a: 5.555556, b: 0.076621, c: 0.266007, d: 0.382478, e: 5.776265, f: 0.092782 },
  250: { cut: 0.006871, a: 5.555556, b: 0.072941, c: 0.262978, d: 0.382966, e: 5.710494, f: 0.092786 },
  320: { cut: 0.007622, a: 5.555556, b: 0.068768, c: 0.259627, d: 0.383508, e: 5.637732, f: 0.092791 },
  400: { cut: 0.008318, a: 5.555556, b: 0.064901, c: 0.256598, d: 0.383999, e: 5.57196, f: 0.092795 },
  500: { cut: 0.009031, a: 5.555556, b: 0.060939, c: 0.253569, d: 0.384493, e: 5.506188, f: 0.0928 },
  640: { cut: 0.00984, a: 5.555556, b: 0.056443, c: 0.250219, d: 0.38504, e: 5.433426, f: 0.092805 },
  800: { cut: 0.010591, a: 5.555556, b: 0.052272, c: 0.24719, d: 0.385537, e: 5.367655, f: 0.092809 },
  1000: { cut: 0.011361, a: 5.555556, b: 0.047996, c: 0.244161, d: 0.386036, e: 5.301883, f: 0.092814 },
  1280: { cut: 0.012235, a: 5.555556, b: 0.043137, c: 0.24081, d: 0.38659, e: 5.229121, f: 0.092819 },
  1600: { cut: 0.013047, a: 5.555556, b: 0.038625, c: 0.237781, d: 0.387093, e: 5.16335, f: 0.092824 },
};
export const LOGC3 = LOGC3_POR_EI[800];
export const idLogC3 = (ei: number) => (ei === 800 ? 'logc3' : `logc3-ei${ei}`);

export const LOGC4 = (() => {
  const a = (2 ** 18 - 16) / 117.45, b = (1023 - 95) / 1023, c = 95 / 1023;
  const s = (7 * Math.LN2 * 2 ** (7 - (14 * c) / b)) / (a * b);
  const t = (2 ** (14 * (-c / b) + 6) - 64) / a;
  return { a, b, c, s, t };
})();

// A entrada das curvas da Canon é a reflexão dividida por 0,9: o branco de 90% entra como 1.
export const CLOG2 = { a: 87.09937546, b: 0.24136077, meio: 0.092864125, branco: 0.9 };
export const CLOG3 = { a: 14.98325, b: 0.36726845, baixo: 0.12783901, alto: 0.12240537, incl: 1.9754798, meio: 0.12512219, corte: 0.014, corteBaixo: 0.097465473, corteAlto: 0.15277891, branco: 0.9 };

export const APPLE_LOG = (() => {
  const r0 = -0.05641088, rt = 0.01, c = 47.28711236;
  return { r0, rt, c, beta: 0.00964052, gama: 0.08550479, delta: 0.69336945, pt: c * (rt - r0) ** 2 };
})();

export const ACES_CCT = { xb: 0.0078125, yb: 0.155251141552511, a: 10.5402377416545, b: 0.0729055341958355 };
const MEIO_MAX = 65504;
const LIMITE_LOG = (Math.log2(MEIO_MAX) + 9.72) / 17.52;

const curvaLogC3 = (ei: number, { cut, a, b, c, d, e, f }: ConstantesLogC3): Curva => ({
  id: idLogC3(ei), nome: `ARRI LogC3 (EI ${ei})`,
  paraLinear: (t) => (t > e * cut + f ? (10 ** ((t - d) / c) - b) / a : (t - f) / e),
  deLinear: (x) => (x > cut ? c * Math.log10(a * x + b) + d : e * x + f),
});

export const CURVAS: Record<string, Curva> = {
  linear: { id: 'linear', nome: 'Linear', paraLinear: (v) => v, deLinear: (v) => v },
  srgb: { id: 'srgb', nome: 'sRGB', paraLinear: srgbParaLinear, deLinear: srgbDeLinear },
  'srgb-espelho': { id: 'srgb-espelho', nome: 'sRGB (espelhada nos negativos)', paraLinear: espelhar(srgbParaLinear), deLinear: espelhar(srgbDeLinear) },
  g24: { id: 'g24', nome: 'Gama 2.4 (Rec.1886)', ...gama(2.4) },
  g22: { id: 'g22', nome: 'Gama 2.2', ...gama(2.2) },
  g26: { id: 'g26', nome: 'Gama 2.6', ...gama(2.6) },
  ...Object.fromEntries(Object.entries(LOGC3_POR_EI).map(([ei, k]) => [idLogC3(+ei), curvaLogC3(+ei, k)])),
  logc4: {
    id: 'logc4', nome: 'ARRI LogC4',
    paraLinear: (E) => {
      const { a, b, c, s, t } = LOGC4;
      return E >= 0 ? (2 ** ((14 * (E - c)) / b + 6) - 64) / a : E * s + t;
    },
    deLinear: (x) => {
      const { a, b, c, s, t } = LOGC4;
      return x >= t ? ((Math.log2(a * x + 64) - 6) / 14) * b + c : (x - t) / s;
    },
  },
  slog3: {
    id: 'slog3', nome: 'Sony S-Log3',
    paraLinear: (y) =>
      y >= 171.2102946929 / 1023 ? 10 ** ((y * 1023 - 420) / 261.5) * (0.18 + 0.01) - 0.01 : ((y * 1023 - 95) * 0.01125) / (171.2102946929 - 95),
    deLinear: (x) =>
      x >= 0.01125 ? (420 + Math.log10((x + 0.01) / (0.18 + 0.01)) * 261.5) / 1023 : ((x * (171.2102946929 - 95)) / 0.01125 + 95) / 1023,
  },
  vlog: {
    id: 'vlog', nome: 'Panasonic V-Log',
    paraLinear: (v) => (v < 0.181 ? (v - 0.125) / 5.6 : 10 ** ((v - 0.598206) / 0.241514) - 0.00873),
    deLinear: (x) => (x < 0.01 ? 5.6 * x + 0.125 : 0.241514 * Math.log10(x + 0.00873) + 0.598206),
  },
  log3g10: {
    id: 'log3g10', nome: 'RED Log3G10',
    paraLinear: (y) => (y < 0 ? y / 15.1927 - 0.01 : (10 ** (y / 0.224282) - 1) / 155.975327 - 0.01),
    deLinear: (x) => {
      const v = x + 0.01;
      return v < 0 ? v * 15.1927 : 0.224282 * Math.log10(v * 155.975327 + 1);
    },
  },
  clog2: {
    id: 'clog2', nome: 'Canon Log 2',
    paraLinear: (v) => {
      const { a, b, meio, branco } = CLOG2;
      return (Math.sign(v - meio) * (10 ** (Math.abs(v - meio) / b) - 1) / a) * branco;
    },
    deLinear: (x) => {
      const { a, b, meio, branco } = CLOG2;
      return meio + Math.sign(x) * b * Math.log10((a * Math.abs(x)) / branco + 1);
    },
  },
  clog3: {
    id: 'clog3', nome: 'Canon Log 3',
    paraLinear: (v) => {
      const { a, b, baixo, alto, incl, meio, corteBaixo, corteAlto, branco } = CLOG3;
      if (v < corteBaixo) return (-(10 ** ((baixo - v) / b) - 1) / a) * branco;
      return (v <= corteAlto ? (v - meio) / incl : (10 ** ((v - alto) / b) - 1) / a) * branco;
    },
    deLinear: (x) => {
      const { a, b, baixo, alto, incl, meio, corte, branco } = CLOG3;
      const r = x / branco;
      if (r < -corte) return baixo - b * Math.log10(1 - a * r);
      return r <= corte ? incl * r + meio : b * Math.log10(a * r + 1) + alto;
    },
  },
  applelog: {
    id: 'applelog', nome: 'Apple Log',
    paraLinear: (p) => {
      const { r0, c, beta, gama, delta, pt } = APPLE_LOG;
      if (p >= pt) return 2 ** ((p - delta) / gama) - beta;
      return p >= 0 ? Math.sqrt(p / c) + r0 : r0;
    },
    deLinear: (x) => {
      const { r0, rt, c, beta, gama, delta } = APPLE_LOG;
      if (x >= rt) return gama * Math.log2(x + beta) + delta;
      return x >= r0 ? c * (x - r0) ** 2 : 0;
    },
  },
  acescct: {
    id: 'acescct', nome: 'ACEScct',
    paraLinear: (y) => {
      const { yb, a, b } = ACES_CCT;
      if (y <= yb) return (y - b) / a;
      return y >= LIMITE_LOG ? MEIO_MAX : 2 ** (y * 17.52 - 9.72);
    },
    deLinear: (x) => {
      const { xb, a, b } = ACES_CCT;
      return x <= xb ? a * x + b : (Math.log2(x) + 9.72) / 17.52;
    },
  },
  acescc: {
    id: 'acescc', nome: 'ACEScc',
    paraLinear: (y) => {
      if (y < (9.72 - 15) / 17.52) return (2 ** (y * 17.52 - 9.72) - 2 ** -16) * 2;
      return y < LIMITE_LOG ? 2 ** (y * 17.52 - 9.72) : MEIO_MAX;
    },
    deLinear: (x) => {
      if (x <= 0) return (-16 + 9.72) / 17.52;
      if (x < 2 ** -15) return (Math.log2(2 ** -16 + x * 0.5) + 9.72) / 17.52;
      return (Math.log2(x) + 9.72) / 17.52;
    },
  },
};

export const ESPACOS: Record<string, EspacoDeCor> = {
  'arri-logc3-awg3': { id: 'arri-logc3-awg3', nome: 'ARRI LogC3 / AWG3', tipo: 'camera', gamut: 'awg3', curva: 'logc3' },
  'arri-logc4-awg4': { id: 'arri-logc4-awg4', nome: 'ARRI LogC4 / AWG4', tipo: 'camera', gamut: 'awg4', curva: 'logc4' },
  'sony-slog3-sgamut3': { id: 'sony-slog3-sgamut3', nome: 'Sony S-Log3 / S-Gamut3', tipo: 'camera', gamut: 'sgamut3', curva: 'slog3' },
  'sony-slog3-sgamut3cine': { id: 'sony-slog3-sgamut3cine', nome: 'Sony S-Log3 / S-Gamut3.Cine', tipo: 'camera', gamut: 'sgamut3cine', curva: 'slog3' },
  'panasonic-vlog-vgamut': { id: 'panasonic-vlog-vgamut', nome: 'Panasonic V-Log / V-Gamut', tipo: 'camera', gamut: 'vgamut', curva: 'vlog' },
  'red-log3g10-rwg': { id: 'red-log3g10-rwg', nome: 'RED Log3G10 / RWG', tipo: 'camera', gamut: 'rwg', curva: 'log3g10' },
  'canon-clog2-cgamut': { id: 'canon-clog2-cgamut', nome: 'Canon Log 2 / Cinema Gamut', tipo: 'camera', gamut: 'cgamut', curva: 'clog2' },
  'canon-clog3-cgamut': { id: 'canon-clog3-cgamut', nome: 'Canon Log 3 / Cinema Gamut', tipo: 'camera', gamut: 'cgamut', curva: 'clog3' },
  'apple-log-rec2020': { id: 'apple-log-rec2020', nome: 'Apple Log / Rec.2020', tipo: 'camera', gamut: 'rec2020', curva: 'applelog' },
  'apple-log2-applewg': { id: 'apple-log2-applewg', nome: 'Apple Log 2 / Apple Wide Gamut', tipo: 'camera', gamut: 'applewg', curva: 'applelog' },
  ...Object.fromEntries(Object.keys(LOGC3_POR_EI).map(Number).filter((ei) => ei !== 800).map((ei) => {
    const id = `arri-logc3-ei${ei}-awg3`;
    return [id, { id, nome: `ARRI LogC3 (EI ${ei}) / AWG3`, tipo: 'camera', gamut: 'awg3', curva: idLogC3(ei) } satisfies EspacoDeCor];
  })),
  'aces2065-1': { id: 'aces2065-1', nome: 'ACES2065-1', tipo: 'aces', gamut: 'ap0', curva: 'linear' },
  acescg: { id: 'acescg', nome: 'ACEScg', tipo: 'aces', gamut: 'ap1', curva: 'linear' },
  acescct: { id: 'acescct', nome: 'ACEScct', tipo: 'aces', gamut: 'ap1', curva: 'acescct' },
  acescc: { id: 'acescc', nome: 'ACEScc', tipo: 'aces', gamut: 'ap1', curva: 'acescc' },
  srgb: { id: 'srgb', nome: 'sRGB', tipo: 'tela', gamut: 'rec709', curva: 'srgb' },
  'rec709-g24': { id: 'rec709-g24', nome: 'Rec.709 (gama 2.4)', tipo: 'tela', gamut: 'rec709', curva: 'g24' },
  'display-p3': { id: 'display-p3', nome: 'Display P3', tipo: 'tela', gamut: 'p3d65', curva: 'srgb-espelho' },
  'p3d65-g26': { id: 'p3d65-g26', nome: 'P3-D65 (gama 2.6)', tipo: 'tela', gamut: 'p3d65', curva: 'g26' },
  'rec2020-g24': { id: 'rec2020-g24', nome: 'Rec.2020 (gama 2.4)', tipo: 'tela', gamut: 'rec2020', curva: 'g24' },
  'linear-rec709': { id: 'linear-rec709', nome: 'Linear Rec.709', tipo: 'tela', gamut: 'rec709', curva: 'linear' },
};

export function multiplicar(a: Matriz, b: Matriz): Matriz {
  const r = new Array(9).fill(0) as Matriz;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j];
  return r;
}

export function inverter(m: Matriz): Matriz {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-15) throw new Error('Matriz não inversível.');
  return [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det) as Matriz;
}

export function aplicarMatriz(m: Matriz, [r, g, b]: Rgb): Rgb {
  return [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b];
}

const xyParaXYZ = ([x, y]: Ponto): Rgb => [x / y, 1, (1 - x - y) / y];

export function matrizRgbParaXYZ(g: Pick<Gamut, 'primarias' | 'branco'>): Matriz {
  const [r, gr, b] = g.primarias.map(xyParaXYZ);
  const P: Matriz = [r[0], gr[0], b[0], r[1], gr[1], b[1], r[2], gr[2], b[2]];
  const S = aplicarMatriz(inverter(P), xyParaXYZ(g.branco));
  return [P[0] * S[0], P[1] * S[1], P[2] * S[2], P[3] * S[0], P[4] * S[1], P[5] * S[2], P[6] * S[0], P[7] * S[1], P[8] * S[2]];
}

const BRADFORD: Matriz = [0.8951, 0.2664, -0.1614, -0.7502, 1.7135, 0.0367, 0.0389, -0.0685, 1.0296];
const CAT02: Matriz = [0.7328, 0.4296, -0.1624, -0.7036, 1.6975, 0.0061, 0.003, 0.0136, 0.9834];

export type Adaptacao = 'bradford' | 'cat02';

export function matrizAdaptacao(de: Ponto, para: Ponto, metodo: Adaptacao = 'bradford'): Matriz {
  if (de[0] === para[0] && de[1] === para[1]) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const M = metodo === 'cat02' ? CAT02 : BRADFORD;
  const a = aplicarMatriz(M, xyParaXYZ(de)), b = aplicarMatriz(M, xyParaXYZ(para));
  const D: Matriz = [b[0] / a[0], 0, 0, 0, b[1] / a[1], 0, 0, 0, b[2] / a[2]];
  return multiplicar(inverter(M), multiplicar(D, M));
}

export function matrizEntreGamuts(de: string, para: string, metodo: Adaptacao = 'bradford'): Matriz {
  const A = GAMUTS[de], B = GAMUTS[para];
  if (!A || !B) throw new Error(`Gamut desconhecido: ${!A ? de : para}`);
  return multiplicar(inverter(matrizRgbParaXYZ(B)), multiplicar(matrizAdaptacao(A.branco, B.branco, metodo), matrizRgbParaXYZ(A)));
}

const ADAPTACAO_DA_CAMERA: Record<string, Adaptacao> = { awg3: 'cat02', awg4: 'cat02', sgamut3: 'cat02', sgamut3cine: 'cat02', vgamut: 'bradford', rwg: 'bradford', cgamut: 'cat02', applewg: 'bradford' };

function adaptacaoEntre(de: string, para: string): Adaptacao {
  return ADAPTACAO_DA_CAMERA[de] ?? ADAPTACAO_DA_CAMERA[para] ?? 'bradford';
}

export function espaco(id: string): EspacoDeCor {
  const e = ESPACOS[id];
  if (!e) throw new Error(`Espaço de cor desconhecido: ${id}`);
  return e;
}

export interface OpcoesDeConversao {
  altasLuzes?: 'cortar' | 'suave';
  joelho?: number;
}

export function comprimirAltasLuzes(v: number, joelho = 0.8): number {
  if (v <= joelho) return v;
  const r = 1 - joelho;
  const x = (v - joelho) / r;
  return joelho + (r * x) / (1 + x);
}

/** A matriz de gamut que a conversão entre dois espaços usa, ou null quando os dois têm o mesmo gamut. */
export function matrizDaConversao(de: string, para: string): Matriz | null {
  const A = espaco(de), B = espaco(para);
  if (A.gamut === B.gamut) return null;
  const viaAces = A.gamut !== 'ap0' && B.gamut !== 'ap0' && (ADAPTACAO_DA_CAMERA[A.gamut] || ADAPTACAO_DA_CAMERA[B.gamut]);
  return viaAces
    ? multiplicar(matrizEntreGamuts('ap0', B.gamut, adaptacaoEntre('ap0', B.gamut)), matrizEntreGamuts(A.gamut, 'ap0', adaptacaoEntre(A.gamut, 'ap0')))
    : matrizEntreGamuts(A.gamut, B.gamut, adaptacaoEntre(A.gamut, B.gamut));
}

export function criarConversao(de: string, para: string, opcoes: OpcoesDeConversao = {}): (rgb: Rgb) => Rgb {
  const A = espaco(de), B = espaco(para);
  const ca = CURVAS[A.curva], cb = CURVAS[B.curva];
  const M = matrizDaConversao(de, para);
  const suave = opcoes.altasLuzes === 'suave' && B.tipo === 'tela' && A.tipo !== 'tela', joelho = opcoes.joelho ?? 0.8;
  return ([r, g, b]) => {
    let v: Rgb = [ca.paraLinear(r), ca.paraLinear(g), ca.paraLinear(b)];
    if (M) v = aplicarMatriz(M, v);
    if (A.curva === 'acescc' && B.gamut === 'ap0') v = [Math.max(0, v[0]), Math.max(0, v[1]), Math.max(0, v[2])];
    if (suave) {
      const m = Math.max(v[0], v[1], v[2]);
      if (m > joelho) { const k = comprimirAltasLuzes(m, joelho) / m; v = [v[0] * k, v[1] * k, v[2] * k]; }
    }
    return [cb.deLinear(v[0]), cb.deLinear(v[1]), cb.deLinear(v[2])];
  };
}

export function converter(rgb: Rgb, de: string, para: string, opcoes: OpcoesDeConversao = {}): Rgb {
  return criarConversao(de, para, opcoes)(rgb);
}
