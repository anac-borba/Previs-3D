import type { Plano } from 'cor-cinema';

export const DURACAO_PADRAO = 3, MENOR = 0.5, MAIOR = 60;
export interface Trecho { plano: Plano; inicio: number; duracao: number }

const valida = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
export const limitar = (s: number) => Math.min(MAIOR, Math.max(MENOR, Math.round(s * 10) / 10));

/** A duração do movimento manda. Plano parado usa a que foi escolhida no animatic, ou o padrão. */
export function duracaoDe(plano: Plano, escolhidas: unknown): number {
  if (valida(plano.movimento?.duracao)) return limitar(plano.movimento!.duracao);
  const v = escolhidas && typeof escolhidas === 'object' && Object.hasOwn(escolhidas, plano.id) ? (escolhidas as Record<string, unknown>)[plano.id] : undefined;
  return valida(v) ? limitar(v) : DURACAO_PADRAO;
}

export function montarSequencia(planos: Plano[], escolhidas: unknown): { trechos: Trecho[]; total: number } {
  let total = 0;
  const trechos = planos.map((plano) => { const duracao = duracaoDe(plano, escolhidas), t = { plano, inicio: total, duracao }; total += duracao; return t; });
  return { trechos, total };
}

export function trechoEm(trechos: Trecho[], tempo: number): { indice: number; fracao: number } {
  const i = trechos.findIndex((t) => tempo < t.inicio + t.duracao), indice = i < 0 ? trechos.length - 1 : i, t = trechos[indice];
  return { indice, fracao: Math.min(1, Math.max(0, (tempo - t.inicio) / t.duracao)) };
}

/** Maior retângulo na proporção do plano dentro da tela, no meio dela. */
export function enquadrar(W: number, H: number, proporcao: number) {
  const w = Math.min(W, H * proporcao), h = w / proporcao;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}
