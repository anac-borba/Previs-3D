const rad = (g: number) => (g * Math.PI) / 180;
const grau = (r: number) => (r * 180) / Math.PI;

export interface PosicaoDoSol { azimute: number; elevacao: number }

export function posicaoDoSol(data: Date, latitude: number, longitude: number): PosicaoDoSol {
  const jd = data.getTime() / 86400000 + 2440587.5;
  const T = (jd - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(rad(M)) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(rad(2 * M)) * (0.019993 - 0.000101 * T) + Math.sin(rad(3 * M)) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(rad(omega));
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(rad(omega));
  const decl = grau(Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lambda))));
  const y = Math.tan(rad(eps / 2)) ** 2;
  const eqTempo = 4 * grau(y * Math.sin(2 * rad(L0)) - 2 * e * Math.sin(rad(M)) + 4 * e * y * Math.sin(rad(M)) * Math.cos(2 * rad(L0)) - 0.5 * y * y * Math.sin(4 * rad(L0)) - 1.25 * e * e * Math.sin(2 * rad(M)));
  const minutosUTC = data.getUTCHours() * 60 + data.getUTCMinutes() + data.getUTCSeconds() / 60;
  const tempoSolar = (((minutosUTC + eqTempo + 4 * longitude) % 1440) + 1440) % 1440;
  const anguloHorario = tempoSolar / 4 < 0 ? tempoSolar / 4 + 180 : tempoSolar / 4 - 180;
  const cosZenite = Math.sin(rad(latitude)) * Math.sin(rad(decl)) + Math.cos(rad(latitude)) * Math.cos(rad(decl)) * Math.cos(rad(anguloHorario));
  const zenite = grau(Math.acos(Math.max(-1, Math.min(1, cosZenite))));
  const denom = Math.cos(rad(latitude)) * Math.sin(rad(zenite));
  let azimute: number;
  if (Math.abs(denom) < 1e-9) azimute = latitude > 0 ? 180 : 0;
  else {
    const cosAz = (Math.sin(rad(latitude)) * Math.cos(rad(zenite)) - Math.sin(rad(decl))) / denom;
    const a = grau(Math.acos(Math.max(-1, Math.min(1, cosAz))));
    azimute = anguloHorario > 0 ? (a + 180) % 360 : (540 - a) % 360;
  }
  return { azimute, elevacao: 90 - zenite };
}

export type Fase = 'noite' | 'hora-azul' | 'hora-dourada' | 'dia';

export function faseDaLuz(elevacao: number): Fase {
  if (elevacao < -6) return 'noite';
  if (elevacao < 0) return 'hora-azul';
  if (elevacao < 6) return 'hora-dourada';
  return 'dia';
}

export function direcaoNaCena(p: PosicaoDoSol, norteDaCena = 0): [number, number, number] {
  const az = rad(p.azimute - norteDaCena), el = rad(p.elevacao);
  return [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
}

export type Noite = 'normal' | 'nautica' | 'clara' | 'sol-da-meia-noite' | 'noite-polar';

export interface ResumoDoDia {
  nascer: number | null;
  por: number | null;
  meioDia: number;
  elevacaoMaxima: number;
  elevacaoMinima: number;
  minutosDourados: number;
  noite: Noite;
}

export function resumoDoDia(ano: number, mes: number, dia: number, latitude: number, longitude: number, fuso: number, passo = 2): ResumoDoDia {
  let nascer: number | null = null, por: number | null = null, meioDia = 0, max = -90, min = 90, dourados = 0, anterior: number | null = null;
  for (let m = 0; m <= 1440; m += passo) {
    const e = posicaoDoSol(new Date(Date.UTC(ano, mes - 1, dia, 0, m) - fuso * 3600000), latitude, longitude).elevacao;
    if (e > max) { max = e; meioDia = m; }
    if (e < min) min = e;
    if (m < 1440 && e > -4 && e < 6) dourados += passo;
    if (anterior !== null) {
      if (anterior < -0.833 && e >= -0.833 && nascer === null) nascer = m - passo * ((e + 0.833) / (e - anterior));
      if (anterior >= -0.833 && e < -0.833) por = m - passo * ((e + 0.833) / (e - anterior));
    }
    anterior = e;
  }
  const noite: Noite = max < -0.833 ? 'noite-polar' : min > -0.833 ? 'sol-da-meia-noite' : min > -6 ? 'clara' : min > -12 ? 'nautica' : 'normal';
  return { nascer, por, meioDia, elevacaoMaxima: max, elevacaoMinima: min, minutosDourados: dourados, noite };
}

export function emHorarioDeVeraoEuropeu(ano: number, mes: number, dia: number): boolean {
  const ultimoDomingo = (m: number) => { const d = new Date(Date.UTC(ano, m, 0)); return d.getUTCDate() - d.getUTCDay(); };
  const hoje = Date.UTC(ano, mes - 1, dia);
  return hoje >= Date.UTC(ano, 2, ultimoDomingo(3)) && hoje < Date.UTC(ano, 9, ultimoDomingo(10));
}

export const hhmm = (minutos: number) => { const m = Math.round(minutos) % 1440; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
