export type Sensor = [number, number];

export const SENSORES: Record<string, Sensor> = {
  'Full Frame': [36.0, 24.0],
  'ARRI Alexa 35': [27.99, 19.22],
  'Super 35': [24.89, 18.66],
  'Micro Quatro Terços': [17.3, 13.0],
  'Super 16': [12.52, 7.41],
};

export interface Camera { id: string; nome: string; sensor: Sensor; modo: string }

export const CAMERAS: Camera[] = [
  { id: 'alexa35', nome: 'ARRI Alexa 35', sensor: [27.99, 19.22], modo: '4.6K 3:2 Open Gate' },
  { id: 'alexa-mini-lf', nome: 'ARRI Alexa Mini LF', sensor: [36.7, 25.54], modo: '4.5K LF Open Gate' },
  { id: 'alexa-mini', nome: 'ARRI Alexa Mini', sensor: [28.25, 18.17], modo: '3.4K Open Gate' },
  { id: 'venice2', nome: 'Sony Venice 2', sensor: [35.9, 24.0], modo: '8.6K 3:2 Full Frame' },
  { id: 'fx6', nome: 'Sony FX6', sensor: [35.6, 23.8], modo: '4K Full Frame' },
  { id: 'v-raptor', nome: 'RED V-Raptor', sensor: [40.96, 21.6], modo: '8K VV' },
  { id: 'komodo', nome: 'RED Komodo 6K', sensor: [27.03, 14.26], modo: '6K S35' },
  { id: 'ursa-12k', nome: 'Blackmagic URSA Mini Pro 12K', sensor: [27.03, 14.25], modo: '12K S35' },
  { id: 'pocket6k', nome: 'Blackmagic Pocket 6K', sensor: [23.1, 12.99], modo: '6K S35' },
  { id: 'gh6', nome: 'Panasonic GH6', sensor: [17.3, 13.0], modo: 'Micro Quatro Terços' },
  { id: 'iphone15pro', nome: 'iPhone 15 Pro (principal)', sensor: [9.8, 7.3], modo: 'Câmera principal 1/1.28"' },
];

export interface Serie { id: string; nome: string; focais: number[]; anamorfico?: number; cobertura: 'ff' | 's35' | 'm43' }

export const LENTES: Serie[] = [
  { id: 'livre', nome: 'Zoom livre', focais: [], cobertura: 'ff' },
  { id: 'signature', nome: 'ARRI Signature Prime', focais: [12, 15, 18, 21, 25, 29, 35, 40, 47, 58, 75, 95, 125, 150, 200, 280], cobertura: 'ff' },
  { id: 'cooke-s4', nome: 'Cooke S4/i', focais: [12, 14, 16, 18, 21, 25, 27, 32, 35, 40, 50, 65, 75, 100, 135, 150], cobertura: 's35' },
  { id: 'supreme', nome: 'Zeiss Supreme Prime', focais: [15, 18, 21, 25, 29, 35, 50, 65, 85, 100, 135, 150, 200], cobertura: 'ff' },
  { id: 'cne', nome: 'Canon CN-E Prime', focais: [14, 20, 24, 35, 50, 85, 135], cobertura: 'ff' },
  { id: 'master-anamorphic', nome: 'ARRI Master Anamorphic 2x', focais: [28, 35, 40, 50, 60, 75, 100, 135, 180], anamorfico: 2, cobertura: 's35' },
  { id: 'cooke-anamorphic', nome: 'Cooke Anamorphic/i 2x', focais: [25, 32, 40, 50, 65, 75, 100, 135, 180], anamorfico: 2, cobertura: 's35' },
];

export const PROPORCOES: Record<string, number> = { '2.39:1': 2.39, '1.85:1': 1.85, '16:9': 16 / 9, '1.37:1': 1.37, '4:3': 4 / 3 };
const grau = (r: number) => (r * 180) / Math.PI;

export function areaUtil(sensor: Sensor, proporcao: number, anamorfico = 1): Sensor {
  const [w0, h] = sensor, w = w0 * anamorfico;
  return w / h >= proporcao ? [h * proporcao, h] : [w, w / proporcao];
}

export function campoDeVisao(focalMm: number, sensor: Sensor, proporcao: number, anamorfico = 1) {
  const [w, h] = areaUtil(sensor, proporcao, anamorfico);
  return {
    horizontal: grau(2 * Math.atan(w / (2 * focalMm))),
    vertical: grau(2 * Math.atan(h / (2 * focalMm))),
    diagonal: grau(2 * Math.atan(Math.hypot(w, h) / (2 * focalMm))),
  };
}

/** A focal que dá este ângulo horizontal no sensor e na proporção escolhidos. */
export function focalDoAngulo(hfovGraus: number, sensor: Sensor, proporcao: number, anamorfico = 1) {
  return areaUtil(sensor, proporcao, anamorfico)[0] / (2 * Math.tan((hfovGraus * Math.PI) / 360));
}

export const proporcaoMaisProxima = (valor: number) =>
  Object.entries(PROPORCOES).reduce((a, b) => (Math.abs(Math.log(b[1] / valor)) < Math.abs(Math.log(a[1] / valor)) ? b : a))[0];

export function alturaDoQuadro(distanciaM: number, fovVerticalGraus: number) {
  return 2 * distanciaM * Math.tan((fovVerticalGraus * Math.PI) / 360);
}

const PLANOS: [number, string][] = [
  [0.3, 'detalhe'], [0.6, 'close'], [0.95, 'primeiro'], [1.4, 'medio'], [1.9, 'americano'], [3.2, 'inteiro'], [Infinity, 'geral'],
];

export function tipoDePlano(alturaQuadroM: number): string | null {
  if (!(alturaQuadroM > 0)) return null;
  return PLANOS.find(([limite]) => alturaQuadroM < limite)![1];
}

export function focalEquivalenteFF(focalMm: number, sensor: Sensor, proporcao: number, anamorfico = 1) {
  const [w] = areaUtil(sensor, proporcao, anamorfico);
  const [wff] = areaUtil(SENSORES['Full Frame'], proporcao);
  return focalMm * (wff / w);
}

export function focalMaisProxima(serie: Serie, focal: number) {
  if (!serie.focais.length) return focal;
  return serie.focais.reduce((a, b) => (Math.abs(b - focal) < Math.abs(a - focal) ? b : a));
}

export function interpolarMovimento<T extends number[]>(a: T, b: T, t: number): T {
  const s = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  return a.map((v, i) => v + (b[i] - v) * s) as T;
}
