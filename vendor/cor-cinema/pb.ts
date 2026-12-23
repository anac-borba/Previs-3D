import { CURVAS, type Rgb } from './espacos.js';
import type { ColorFn } from './lut.js';

export type Filtro = 'nenhum' | 'amarelo' | 'laranja' | 'vermelho' | 'verde' | 'azul';

const PANCROMATICO: Rgb = [0.3, 0.59, 0.11];
const TRANSMISSAO: Record<Filtro, Rgb> = {
  nenhum: [1, 1, 1],
  amarelo: [1, 0.92, 0.35],
  laranja: [1, 0.62, 0.12],
  vermelho: [1, 0.18, 0.04],
  verde: [0.35, 1, 0.4],
  azul: [0.22, 0.45, 1],
};

export interface OpcoesPretoEBranco {
  filtro?: Filtro;
  exposicao?: number;
  contraste?: number;
  pretos?: number;
  brancos?: number;
}

export function pesosDoFiltro(filtro: Filtro): Rgb {
  const t = TRANSMISSAO[filtro];
  const p = PANCROMATICO.map((v, i) => v * t[i]);
  const soma = p[0] + p[1] + p[2];
  return p.map((v) => v / soma) as Rgb;
}

export function curvaDeContraste(x: number, contraste: number): number {
  const v = Math.max(0, Math.min(1, x));
  if (contraste === 0) return v;
  const k = 1 + Math.abs(contraste) * 7;
  const s = (t: number) => 1 / (1 + Math.exp(-k * (t - 0.5)));
  const sigmoide = (s(v) - s(0)) / (s(1) - s(0));
  return contraste > 0 ? v + (sigmoide - v) * Math.min(1, contraste) : v + (v - sigmoide) * Math.min(1, -contraste) * 0.5;
}

export function blackAndWhite(op: OpcoesPretoEBranco = {}): ColorFn {
  const pesos = pesosDoFiltro(op.filtro ?? 'nenhum');
  const ganho = Math.pow(2, op.exposicao ?? 0);
  const contraste = op.contraste ?? 0.3, pretos = op.pretos ?? 0, brancos = op.brancos ?? 1;
  const { paraLinear, deLinear } = CURVAS.srgb;
  return (r, g, b) => {
    const lin = (paraLinear(r) * pesos[0] + paraLinear(g) * pesos[1] + paraLinear(b) * pesos[2]) * ganho;
    const v = curvaDeContraste(deLinear(Math.min(1, lin)), contraste);
    const out = pretos + v * (brancos - pretos);
    return [out, out, out];
  };
}

export const PRESETS_PB: Record<string, OpcoesPretoEBranco & { halacao: number; grao: number; brilho: number }> = {
  classico: { filtro: 'amarelo', exposicao: 0, contraste: 0.45, pretos: 0.02, brancos: 0.98, halacao: 0.15, grao: 0.35, brilho: 0 },
  duro: { filtro: 'vermelho', exposicao: -0.2, contraste: 0.85, pretos: 0, brancos: 1, halacao: 0.1, grao: 0.45, brilho: 0 },
  suave: { filtro: 'verde', exposicao: 0.2, contraste: 0.1, pretos: 0.06, brancos: 0.94, halacao: 0.2, grao: 0.25, brilho: 0 },
  sonho: { filtro: 'amarelo', exposicao: 1.3, contraste: 0.25, pretos: 0.08, brancos: 1, halacao: 0.75, grao: 0.3, brilho: 0.55 },
};
