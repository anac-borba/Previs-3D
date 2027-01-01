import type { Sensor } from './optica';

export const ABERTURAS = [1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16, 22];

/** Borrão que o olho ainda lê como ponto, na convenção usual de diagonal do sensor dividida por 1500. */
export const circuloDeConfusao = (sensor: Sensor) => Math.hypot(...sensor) / 1500;

export const hiperfocal = (focalMm: number, abertura: number, coc: number) => (focalMm * focalMm) / (abertura * coc) + focalMm;

/** Zona nítida, em metros. `longe` é infinito a partir da hiperfocal. */
export function zonaNitida(focalMm: number, abertura: number, distanciaM: number, coc: number): { perto: number; longe: number } {
  const h = hiperfocal(focalMm, abertura, coc), s = Math.max(focalMm * 1.01, distanciaM * 1000);
  return { perto: (s * (h - focalMm)) / (h + s - 2 * focalMm) / 1000, longe: s >= h ? Infinity : (s * (h - focalMm)) / (h - s) / 1000 };
}

/** Diâmetro do borrão no sensor, em mm, para algo a `profundidadeM` com o foco em `focoM`. */
export function borrao(focalMm: number, abertura: number, focoM: number, profundidadeM: number): number {
  const s = Math.max(focalMm * 1.01, focoM * 1000), d = profundidadeM * 1000;
  return ((focalMm * focalMm) / (abertura * (s - focalMm))) * (Math.abs(d - s) / d);
}
