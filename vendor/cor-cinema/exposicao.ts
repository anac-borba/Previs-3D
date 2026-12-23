export const LUMA_709: [number, number, number] = [0.2126, 0.7152, 0.0722];

export interface FaixaFalsaCor { ate: number; cor: [number, number, number]; nome: string }

export const FALSA_COR: FaixaFalsaCor[] = [
  { ate: 0.025, cor: [128, 0, 160], nome: 'preto-cortado' },
  { ate: 0.08, cor: [20, 60, 200], nome: 'sombra-profunda' },
  { ate: 0.18, cor: [40, 120, 160], nome: 'sombra' },
  { ate: 0.38, cor: [0, 0, 0], nome: 'meio-baixo' },
  { ate: 0.42, cor: [40, 170, 60], nome: 'cinza-medio' },
  { ate: 0.52, cor: [0, 0, 0], nome: 'meio' },
  { ate: 0.56, cor: [230, 120, 160], nome: 'pele' },
  { ate: 0.78, cor: [0, 0, 0], nome: 'meio-alto' },
  { ate: 0.97, cor: [235, 215, 40], nome: 'alta-luz' },
  { ate: Infinity, cor: [220, 30, 30], nome: 'estourado' },
];

export function luma(r: number, g: number, b: number): number {
  return LUMA_709[0] * r + LUMA_709[1] * g + LUMA_709[2] * b;
}

export function falseColor(v: number): FaixaFalsaCor {
  return FALSA_COR.find((f) => v < f.ate)!;
}

export function zone(lumaCodificada: number): number {
  const lin = lumaCodificada <= 0.04045 ? lumaCodificada / 12.92 : Math.pow((lumaCodificada + 0.055) / 1.055, 2.4);
  if (lin <= 0) return 0;
  const z = 5 + Math.log2(lin / 0.18);
  return Math.max(0, Math.min(10, Math.round(z)));
}

export interface Exposicao { media: number; contraste: number; zonas: number[]; cortadoBaixo: number; cortadoAlto: number }

export function exposureStats(dados: Uint8ClampedArray | number[], passo = 4): Exposicao {
  const zonas = new Array(11).fill(0);
  let soma = 0, soma2 = 0, n = 0, baixo = 0, alto = 0;
  for (let i = 0; i < dados.length; i += 4 * passo) {
    const y = luma(dados[i] / 255, dados[i + 1] / 255, dados[i + 2] / 255);
    soma += y; soma2 += y * y; n++;
    zonas[zone(y)]++;
    if (y < 0.025) baixo++;
    if (y > 0.97) alto++;
  }
  if (!n) return { media: 0, contraste: 0, zonas, cortadoBaixo: 0, cortadoAlto: 0 };
  const media = soma / n;
  return { media, contraste: Math.sqrt(Math.max(0, soma2 / n - media * media)), zonas: zonas.map((z) => z / n), cortadoBaixo: baixo / n, cortadoAlto: alto / n };
}
