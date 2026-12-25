import type { Rgb } from './espacos.js';
import type { ColorFn } from './lut.js';

export interface Cdl {
  slope: Rgb;
  offset: Rgb;
  power: Rgb;
  saturacao: number;
}

export const CDL_NEUTRA: Cdl = { slope: [1, 1, 1], offset: [0, 0, 0], power: [1, 1, 1], saturacao: 1 };

const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function applyCdl(cdl: Cdl, [r, g, b]: Rgb): Rgb {
  const sop = [r, g, b].map((v, c) => {
    const x = v * cdl.slope[c] + cdl.offset[c];
    return x <= 0 ? 0 : Math.pow(x, cdl.power[c]);
  }) as Rgb;
  const y = luma(sop);
  return sop.map((v) => y + cdl.saturacao * (v - y)) as Rgb;
}

export function cdlToFunction(cdl: Cdl): ColorFn {
  return (r, g, b) => applyCdl(cdl, [r, g, b]);
}

const num = (v: number) => (Math.round(v * 1e6) / 1e6).toString();
const trio = (t: Rgb) => t.map(num).join(' ');
const escapar = (s: string) => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);
const desescapar = (s: string) => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, n: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[n]!);

function correcao(cdl: Cdl, id: string, descricao?: string) {
  return [
    `  <ColorCorrection id="${escapar(id)}">`,
    ...(descricao ? [`    <Description>${escapar(descricao)}</Description>`] : []),
    '    <SOPNode>',
    `      <Slope>${trio(cdl.slope)}</Slope>`,
    `      <Offset>${trio(cdl.offset)}</Offset>`,
    `      <Power>${trio(cdl.power)}</Power>`,
    '    </SOPNode>',
    '    <SatNode>',
    `      <Saturation>${num(cdl.saturacao)}</Saturation>`,
    '    </SatNode>',
    '  </ColorCorrection>',
  ];
}

export function toCc(cdl: Cdl, id = 'lumiere', descricao?: string): string {
  return ['<?xml version="1.0" encoding="UTF-8"?>', ...correcao(cdl, id, descricao).map((l) => l.slice(2).replace('<ColorCorrection ', '<ColorCorrection xmlns="urn:ASC:CDL:v1.01" '))].join('\n') + '\n';
}

export function toCdlXml(itens: { id: string; cdl: Cdl; descricao?: string }[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<ColorDecisionList xmlns="urn:ASC:CDL:v1.01">',
    ...itens.flatMap(({ id, cdl, descricao }) => ['<ColorDecision>', ...correcao(cdl, id, descricao), '</ColorDecision>']),
    '</ColorDecisionList>',
  ].join('\n') + '\n';
}

export function parseCdl(xml: string): { id: string; cdl: Cdl }[] {
  const lista: { id: string; cdl: Cdl }[] = [];
  const blocos: string[] = [], fecha = '</ColorCorrection>';
  for (const { index } of xml.matchAll(/<ColorCorrection[\s>]/g)) {
    const fim = xml.indexOf(fecha, index);
    if (fim < 0) break;
    blocos.push(xml.slice(index, fim + fecha.length));
  }
  const pegar = (b: string, tag: string) => b.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1]?.trim();
  for (const b of blocos) {
    const t = (tag: string, padrao: Rgb): Rgb => {
      const v = pegar(b, tag)?.split(/\s+/).map(Number);
      return v && v.length === 3 && v.every(Number.isFinite) ? (v as Rgb) : padrao;
    };
    const sat = Number(pegar(b, 'Saturation'));
    lista.push({
      id: desescapar(b.match(/^<ColorCorrection[^>]*?\sid=(?:"([^"]*)"|'([^']*)')/)?.slice(1).find((x) => x !== undefined) ?? `cc${lista.length + 1}`),
      cdl: { slope: t('Slope', [1, 1, 1]), offset: t('Offset', [0, 0, 0]), power: t('Power', [1, 1, 1]), saturacao: Number.isFinite(sat) ? sat : 1 },
    });
  }
  if (!lista.length) throw new Error('Nenhum ColorCorrection encontrado.');
  return lista;
}

function ajustarSop(xs: number[], saida: Rgb[]): Pick<Cdl, 'slope' | 'offset' | 'power'> {
  const slope: Rgb = [1, 1, 1], offset: Rgb = [0, 0, 0], power: Rgb = [1, 1, 1];
  for (let c = 0; c < 3; c++) {
    let melhor = Infinity;
    for (let p = 0.4; p <= 2.5; p += 0.005) {
      const ys = saida.map((o) => Math.pow(Math.max(0, o[c]), 1 / p));
      const n = xs.length, sx = xs.reduce((a, b) => a + b, 0), sy = ys.reduce((a, b) => a + b, 0);
      const sxx = xs.reduce((a, x) => a + x * x, 0), sxy = xs.reduce((a, x, i) => a + x * ys[i], 0);
      const s = (n * sxy - sx * sy) / (n * sxx - sx * sx), o = (sy - s * sx) / n;
      const erro = xs.reduce((a, x, i) => a + (Math.pow(Math.max(0, s * x + o), p) - saida[i][c]) ** 2, 0);
      if (erro < melhor) { melhor = erro; slope[c] = s; offset[c] = o; power[c] = p; }
    }
  }
  return { slope, offset, power };
}

function ajustarSaturacao(base: Cdl, fn: ColorFn, cores: Rgb[]): number {
  let num = 0, den = 0;
  for (const cor of cores) {
    const alvo = fn(...cor), s = applyCdl({ ...base, saturacao: 1 }, cor), y = luma(s), ya = luma(alvo);
    for (let c = 0; c < 3; c++) { num += (s[c] - y) * (alvo[c] - ya); den += (s[c] - y) ** 2; }
  }
  return den > 1e-9 ? Math.max(0, Math.min(4, num / den)) : 1;
}

export function fitCdl(fn: ColorFn, amostras = 33): { cdl: Cdl; erroMedio: number } {
  const xs = Array.from({ length: amostras }, (_, i) => i / (amostras - 1));
  const neutros = xs.map((x) => fn(x, x, x));
  const cores: Rgb[] = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
    const h = (i / 6) * Math.PI * 2, v = 0.3 + j * 0.15;
    cores.push([v + 0.2 * Math.cos(h), v + 0.2 * Math.cos(h - 2.094), v + 0.2 * Math.cos(h + 2.094)]);
  }
  let cdl: Cdl = { ...ajustarSop(xs, neutros), saturacao: 1 };
  for (let it = 0; it < 4; it++) {
    const sat = ajustarSaturacao(cdl, fn, cores);
    const sop = neutros.map((o) => { const y = luma(o); return o.map((v) => y + (v - y) / Math.max(1e-3, sat)) as Rgb; });
    cdl = { ...ajustarSop(xs, sop), saturacao: sat };
  }
  const pontos = [...xs.map((x) => [x, x, x] as Rgb), ...cores];
  const erroMedio = pontos.reduce((a, p) => {
    const x = applyCdl(cdl, p), y = fn(...p);
    return a + Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
  }, 0) / pontos.length;
  return { cdl, erroMedio };
}
