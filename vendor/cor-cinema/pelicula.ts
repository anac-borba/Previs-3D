import type { ColorFn } from './lut.js';

export interface Pelicula {
  nome: string;
  pe: [number, number, number];
  ombro: [number, number, number];
  contraste: number;
  saturacao: number;
  sombras: [number, number, number];
  luzes: [number, number, number];
  halacao: number;
  grao: number;
}

export const PELICULAS: Record<string, Pelicula> = {
  negativo500t: { nome: 'Negativo tungstênio 500T', pe: [0.03, 0.025, 0.035], ombro: [0.9, 0.92, 0.95], contraste: 0.35, saturacao: 0.92, sombras: [-0.01, 0.01, 0.025], luzes: [0.025, 0.01, -0.02], halacao: 0.55, grao: 0.45 },
  negativo50d: { nome: 'Negativo luz do dia 50D', pe: [0.015, 0.015, 0.02], ombro: [0.95, 0.95, 0.95], contraste: 0.3, saturacao: 1.02, sombras: [0, 0.005, 0.01], luzes: [0.015, 0.008, -0.01], halacao: 0.25, grao: 0.15 },
  eterna: { nome: 'Eterna, suave e fria', pe: [0.04, 0.045, 0.05], ombro: [0.9, 0.92, 0.92], contraste: 0.12, saturacao: 0.8, sombras: [-0.01, 0.015, 0.02], luzes: [0.005, 0.01, 0], halacao: 0.3, grao: 0.3 },
  reversivel: { nome: 'Reversível, saturado', pe: [0, 0, 0.005], ombro: [0.97, 0.97, 0.98], contraste: 0.7, saturacao: 1.25, sombras: [0, -0.005, 0.02], luzes: [0.01, 0.005, -0.005], halacao: 0.15, grao: 0.25 },
  copiaCinema: { nome: 'Cópia de cinema', pe: [0.01, 0.01, 0.015], ombro: [0.93, 0.93, 0.92], contraste: 0.55, saturacao: 1.05, sombras: [-0.015, 0.01, 0.02], luzes: [0.03, 0.015, -0.025], halacao: 0.35, grao: 0.2 },
};

function curva(x: number, pe: number, ombro: number, contraste: number): number {
  const v = Math.max(0, Math.min(1, x));
  const k = 1 + contraste * 6;
  const s = (t: number) => 1 / (1 + Math.exp(-k * (t - 0.5)));
  const y = (s(v) - s(0)) / (s(1) - s(0));
  return pe + y * (ombro - pe);
}

export function filmLook(p: Pelicula, intensidade = 1): ColorFn {
  return (r, g, b) => {
    const entrada = [r, g, b];
    const saida = entrada.map((c, i) => curva(c, p.pe[i], p.ombro[i], p.contraste));
    const y = 0.2126 * saida[0] + 0.7152 * saida[1] + 0.0722 * saida[2];
    const pesoSombra = Math.max(0, 1 - y * 2), pesoLuz = Math.max(0, y * 2 - 1);
    const out = saida.map((c, i) => {
      const sat = y + (c - y) * p.saturacao;
      return sat + p.sombras[i] * pesoSombra + p.luzes[i] * pesoLuz;
    });
    return out.map((c, i) => Math.max(0, Math.min(1, entrada[i] + (c - entrada[i]) * intensidade))) as [number, number, number];
  };
}
