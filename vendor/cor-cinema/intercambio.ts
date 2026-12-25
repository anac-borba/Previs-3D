import type { Cdl } from './cdl.js';
import { toCc } from './cdl.js';

export interface TrechoNomeado { inicio: number; fim: number; nome?: string; notas?: string; metadados?: Record<string, unknown> }
export interface OpcoesLinhaDoTempo { nome?: string; fps?: number; midia?: { url: string; duracao?: number }; inicioDoCodigo?: number }

const tempo = (segundos: number, fps: number) => ({ OTIO_SCHEMA: 'RationalTime.1', rate: fps, value: Math.round(segundos * fps) });
const faixa = (inicio: number, duracao: number, fps: number) => ({ OTIO_SCHEMA: 'TimeRange.1', start_time: tempo(inicio, fps), duration: tempo(duracao, fps) });

export function toOtio(trechos: TrechoNomeado[], op: OpcoesLinhaDoTempo = {}): string {
  const fps = op.fps ?? 24;
  const ref = op.midia
    ? { OTIO_SCHEMA: 'ExternalReference.1', name: '', metadata: {}, target_url: op.midia.url, available_range: op.midia.duracao ? faixa(0, op.midia.duracao, fps) : null, available_image_bounds: null }
    : { OTIO_SCHEMA: 'MissingReference.1', name: '', metadata: {}, available_range: null, available_image_bounds: null };
  const clips = trechos.map((t, i) => ({
    OTIO_SCHEMA: 'Clip.2',
    name: t.nome ?? `Plano ${i + 1}`,
    metadata: t.metadados ? { lumiere: t.metadados } : {},
    source_range: faixa(t.inicio, t.fim - t.inicio, fps),
    effects: [],
    markers: t.notas ? [{ OTIO_SCHEMA: 'Marker.2', name: t.notas, metadata: {}, color: 'YELLOW', comment: '', marked_range: faixa(t.inicio, 0, fps) }] : [],
    enabled: true,
    media_references: { DEFAULT_MEDIA: ref },
    active_media_reference_key: 'DEFAULT_MEDIA',
  }));
  return JSON.stringify({
    OTIO_SCHEMA: 'Timeline.1',
    metadata: { lumiere: { gerado_por: 'cor-cinema' } },
    name: op.nome ?? 'Lumière',
    global_start_time: op.inicioDoCodigo !== undefined ? tempo(op.inicioDoCodigo, fps) : null,
    tracks: {
      OTIO_SCHEMA: 'Stack.1', metadata: {}, name: 'tracks', source_range: null, effects: [], markers: [], enabled: true,
      children: [{ OTIO_SCHEMA: 'Track.1', metadata: {}, name: 'V1', source_range: null, effects: [], markers: [], enabled: true, kind: 'Video', children: clips }],
    },
  }, null, 2);
}

interface TempoOtio { rate: number; value: number }
export function fromOtio(texto: string): { nome: string; fps: number; trechos: TrechoNomeado[] } {
  let t;
  try { t = JSON.parse(texto); } catch { t = null; }
  if (!String(t?.OTIO_SCHEMA ?? '').startsWith('Timeline')) throw new Error('O arquivo não é uma linha do tempo do OpenTimelineIO.');
  const trilha = (t.tracks?.children ?? []).find((c: { kind?: string }) => c.kind === 'Video') ?? t.tracks?.children?.[0];
  const seg = (x: TempoOtio) => x.value / x.rate;
  let cursor = 0, fps = 24;
  const trechos: TrechoNomeado[] = [];
  for (const c of trilha?.children ?? []) {
    const d = c?.source_range?.duration;
    if (!(d?.rate > 0) || !(c.source_range.start_time?.rate > 0)) continue;
    fps = d.rate;
    if (String(c.OTIO_SCHEMA).startsWith('Clip')) trechos.push({ inicio: seg(c.source_range.start_time), fim: seg(c.source_range.start_time) + seg(d), nome: c.name, metadados: c.metadata?.lumiere });
    cursor += seg(d);
  }
  return { nome: t.name, fps, trechos };
}

/** Em taxas quebradas (23,976, 29,97), o código conta quadros inteiros sem pular (non-drop), como nas ilhas de edição. */
export function timecode(segundos: number, fps: number): string {
  const base = Math.max(1, Math.round(fps)), total = Math.round(segundos * fps), f = total % base, s = Math.floor(total / base);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}:${p(f)}`;
}

export function toEdl(trechos: TrechoNomeado[], op: OpcoesLinhaDoTempo & { fita?: string } = {}): string {
  const fps = op.fps ?? 24, gravInicio = op.inicioDoCodigo ?? 3600, fita = (op.fita ?? 'AX').slice(0, 8).padEnd(8);
  const linhas = [`TITLE: ${(op.nome ?? 'Lumiere').replace(/[^\x20-\x7e]/g, '')}`, 'FCM: NON-DROP FRAME', ''];
  let grav = gravInicio;
  trechos.forEach((t, i) => {
    const d = t.fim - t.inicio;
    linhas.push(`${String(i + 1).padStart(3, '0')}  ${fita} V     C        ${timecode(t.inicio, fps)} ${timecode(t.fim, fps)} ${timecode(grav, fps)} ${timecode(grav + d, fps)}`);
    linhas.push(`* FROM CLIP NAME: ${(t.nome ?? `Plano ${i + 1}`).replace(/[^\x20-\x7e]/g, '')}`);
    if (op.midia) linhas.push(`* SOURCE FILE: ${op.midia.url.split('/').pop()}`);
    linhas.push('');
    grav += d;
  });
  return linhas.join('\n');
}

export function toCcc(itens: { id: string; cdl: Cdl; descricao?: string }[]): string {
  const corpo = itens.map(({ id, cdl, descricao }) => toCc(cdl, id, descricao).split('\n').slice(1).filter(Boolean).map((l) => '  ' + l.replace(' xmlns="urn:ASC:CDL:v1.01"', '')).join('\n'));
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<ColorCorrectionCollection xmlns="urn:ASC:CDL:v1.01">', ...corpo, '</ColorCorrectionCollection>', ''].join('\n');
}
