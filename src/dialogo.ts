import { campoDeVisao, focalMaisProxima, type Sensor, type Serie } from './optica';

export interface Pessoa { x: number; z: number; olhos: number }
export interface Enquadramento { tipo: 'geral' | 'ombroA' | 'ombroB' | 'closeA' | 'closeB'; x: number; z: number; altura: number; pan: number; tilt: number; focal: number; foco: number }

/** De que lado da linha entre A e B está o ponto: 1, -1, ou 0 quando está em cima dela. */
export function ladoDoEixo(a: { x: number; z: number }, b: { x: number; z: number }, p: { x: number; z: number }): number {
  const c = (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x), d = Math.hypot(b.x - a.x, b.z - a.z);
  return d < 0.01 || Math.abs(c / d) < 0.05 ? 0 : Math.sign(c);
}

const grau = (r: number) => (r * 180) / Math.PI;

/** Cobertura clássica: geral, um plano sobre o ombro de cada um e um close de cada um, todos do mesmo lado. */
export function cobertura(a: Pessoa, b: Pessoa, lado: number, sensor: Sensor, proporcao: number, serie: Serie, anamorfico = 1): Enquadramento[] {
  const d = Math.max(0.4, Math.hypot(b.x - a.x, b.z - a.z)), ux = (b.x - a.x) / d, uz = (b.z - a.z) / d, s = lado || 1, nx = -uz * s, nz = ux * s;
  const altura = (a.olhos + b.olhos) / 2, meio = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, olhos: altura };
  const olhar = (x: number, z: number, y: number, alvo: Pessoa, desceAlvo = 0) => {
    const dx = alvo.x - x, dz = alvo.z - z;
    return { x: +x.toFixed(2), z: +z.toFixed(2), altura: +y.toFixed(2), pan: Math.round(grau(Math.atan2(-dx, -dz))), tilt: Math.round(grau(Math.atan2(alvo.olhos - desceAlvo - y, Math.hypot(dx, dz)))), foco: +Math.hypot(dx, alvo.olhos - y, dz).toFixed(2) };
  };
  const focal = (mm: number) => focalMaisProxima(serie, mm), graus = (f: number) => campoDeVisao(f, sensor, proporcao, anamorfico), tan = (g: number) => Math.tan((g * Math.PI) / 360);
  const fg = focal(28), vg = graus(fg), longe = Math.max((d + 1.6) / 2 / tan(vg.horizontal), 2.2 / 2 / tan(vg.vertical));
  const fc = focal(75), perto = 0.55 / 2 / tan(graus(fc).vertical), ang = (32 * Math.PI) / 180;
  const fo = focal(50);
  const close = (alvo: Pessoa, sinal: number) => olhar(alvo.x + (ux * sinal * Math.cos(ang) + nx * Math.sin(ang)) * perto, alvo.z + (uz * sinal * Math.cos(ang) + nz * Math.sin(ang)) * perto, alvo.olhos, alvo, 0.04);
  const ombro = (de: Pessoa, para: Pessoa, sinal: number) => olhar(de.x - ux * sinal * 0.95 + nx * 0.5, de.z - uz * sinal * 0.95 + nz * 0.5, de.olhos + 0.06, para, 0.08);
  return [
    { tipo: 'geral', focal: fg, ...olhar(meio.x + nx * longe, meio.z + nz * longe, altura - 0.15, meio, 0.35) },
    { tipo: 'ombroA', focal: fo, ...ombro(a, b, 1) },
    { tipo: 'ombroB', focal: fo, ...ombro(b, a, -1) },
    { tipo: 'closeA', focal: fc, ...close(a, 1) },
    { tipo: 'closeB', focal: fc, ...close(b, -1) },
  ];
}
