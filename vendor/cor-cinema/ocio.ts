import { parseDocument, isMap, isSeq, isScalar, type Node } from 'yaml';
import { CURVAS, GAMUTS, criarConversao, inverter, matrizRgbParaXYZ, matrizAdaptacao, multiplicar, aplicarMatriz, type Rgb, type Matriz } from './espacos.js';
import { applyCdl } from './cdl.js';

export type Fn = (rgb: Rgb) => Rgb;

export interface Transformacao { tipo: string; [k: string]: unknown }

export interface EspacoOcio {
  nome: string;
  familia?: string;
  aliases: string[];
  referencia: 'scene' | 'display';
  dados: boolean;
  descricao?: string;
  paraReferencia?: Transformacao;
  daReferencia?: Transformacao;
}

export interface ConfigOcio {
  nome?: string;
  espacos: EspacoOcio[];
  papeis: Record<string, string>;
  transformacoesDeVista: { nome: string; daCena?: Transformacao; paraCena?: Transformacao; daTela?: Transformacao; paraTela?: Transformacao }[];
  vistaPadrao?: string;
}

export class NaoSuportado extends Error {
  constructor(public motivo: string) { super(`Transformação não suportada: ${motivo}`); }
}

function valor(n: Node | null | undefined): unknown {
  if (!n) return undefined;
  if (isScalar(n)) return n.value;
  if (isSeq(n)) {
    if (n.tag) return transformacao(n);
    return n.items.map((i) => valor(i as Node));
  }
  if (isMap(n)) {
    if (n.tag && n.tag !== 'tag:yaml.org,2002:map') return transformacao(n);
    const o: Record<string, unknown> = {};
    for (const p of n.items) o[String((p.key as { value: unknown }).value)] = valor(p.value as Node);
    return o;
  }
  return undefined;
}

function transformacao(n: Node): Transformacao {
  const tipo = (n.tag ?? '').replace(/^!<?|>$/g, '');
  if (isSeq(n)) return { tipo, children: n.items.map((i) => valor(i as Node)) };
  const o: Transformacao = { tipo };
  if (isMap(n)) for (const p of n.items) o[String((p.key as { value: unknown }).value)] = valor(p.value as Node);
  return o;
}

export function parseOcioConfig(texto: string): ConfigOcio {
  const doc = parseDocument(texto, { customTags: [] as never[], logLevel: 'silent' });
  const raiz = doc.contents;
  if (!isMap(raiz)) throw new Error('Configuração .ocio inválida.');
  const campo = (k: string) => raiz.items.find((p) => (p.key as { value: unknown }).value === k)?.value as Node | undefined;
  const lerEspacos = (lista: Node | undefined, referencia: 'scene' | 'display'): EspacoOcio[] =>
    isSeq(lista) ? lista.items.map((i) => {
      const t = transformacao(i as Node) as Record<string, unknown>;
      const r = (a: string, b: string) => (t[a] ?? t[b]) as Transformacao | undefined;
      return {
        nome: String(t.name), familia: t.family as string | undefined, aliases: (t.aliases as string[] | undefined) ?? [],
        referencia, dados: t.isdata === true, descricao: typeof t.description === 'string' ? t.description.trim() : undefined,
        paraReferencia: referencia === 'scene' ? r('to_scene_reference', 'to_reference') : r('to_display_reference', 'to_reference'),
        daReferencia: referencia === 'scene' ? r('from_scene_reference', 'from_reference') : r('from_display_reference', 'from_reference'),
      };
    }) : [];
  const vistas = campo('view_transforms');
  return {
    nome: valor(campo('name')) as string | undefined,
    espacos: [...lerEspacos(campo('colorspaces'), 'scene'), ...lerEspacos(campo('display_colorspaces'), 'display')],
    papeis: (valor(campo('roles')) as Record<string, string>) ?? {},
    transformacoesDeVista: isSeq(vistas) ? vistas.items.map((i) => {
      const t = transformacao(i as Node) as Record<string, unknown>;
      return { nome: String(t.name), daCena: t.from_scene_reference as Transformacao, paraCena: t.to_scene_reference as Transformacao, daTela: t.from_display_reference as Transformacao, paraTela: t.to_display_reference as Transformacao };
    }) : [],
    vistaPadrao: valor(campo('default_view_transform')) as string | undefined,
  };
}

const XYZ_PARA = (gamut: string): Matriz => inverter(matrizRgbParaXYZ(GAMUTS[gamut]));
const espelho = (f: (v: number) => number) => (v: number) => (v < 0 ? -f(-v) : f(v));
const porCanal = (f: (v: number) => number): Fn => ([r, g, b]) => [f(r), f(g), f(b)];
const comMatriz = (m: Matriz, f?: (v: number) => number): Fn => (rgb) => { const v = aplicarMatriz(m, rgb); return f ? [f(v[0]), f(v[1]), f(v[2])] : v; };

function tela(gamut: string, curva: (v: number) => number, inversa: (v: number) => number): [Fn, Fn] {
  const m = XYZ_PARA(gamut), mi = matrizRgbParaXYZ(GAMUTS[gamut]);
  return [comMatriz(m, curva), (rgb) => aplicarMatriz(mi, porCanal(inversa)(rgb))];
}

function paraAces(id: string): [Fn, Fn] {
  return [criarConversao(id, 'aces2065-1', { altasLuzes: 'cortar' }), criarConversao('aces2065-1', id, { altasLuzes: 'cortar' })];
}

const gamaEspelhada = (g: number): [(v: number) => number, (v: number) => number] => [espelho((v) => Math.pow(v, 1 / g)), espelho((v) => Math.pow(v, g))];

export const BUILTINS: Record<string, () => [Fn, Fn]> = {
  IDENTITY: () => [(v) => v, (v) => v],
  'UTILITY - ACES-AP0_to_CIE-XYZ-D65_BFD': () => {
    const m = multiplicar(matrizAdaptacao(GAMUTS.ap0.branco, GAMUTS.rec709.branco, 'bradford'), matrizRgbParaXYZ(GAMUTS.ap0));
    return [comMatriz(m), comMatriz(inverter(m))];
  },
  'UTILITY - ACES-AP1_to_CIE-XYZ-D65_BFD': () => {
    const m = multiplicar(matrizAdaptacao(GAMUTS.ap1.branco, GAMUTS.rec709.branco, 'bradford'), matrizRgbParaXYZ(GAMUTS.ap1));
    return [comMatriz(m), comMatriz(inverter(m))];
  },
  'ACEScct_to_ACES2065-1': () => paraAces('acescct'),
  'ACEScc_to_ACES2065-1': () => paraAces('acescc'),
  'ACEScg_to_ACES2065-1': () => paraAces('acescg'),
  'ARRI_LOGC4_to_ACES2065-1': () => paraAces('arri-logc4-awg4'),
  'ARRI_ALEXA-LOGC-EI800-AWG_to_ACES2065-1': () => paraAces('arri-logc3-awg3'),
  'SONY_SLOG3-SGAMUT3_to_ACES2065-1': () => paraAces('sony-slog3-sgamut3'),
  'SONY_SLOG3-SGAMUT3.CINE_to_ACES2065-1': () => paraAces('sony-slog3-sgamut3cine'),
  'PANASONIC_VLOG-VGAMUT_to_ACES2065-1': () => paraAces('panasonic-vlog-vgamut'),
  'RED_LOG3G10-RWG_to_ACES2065-1': () => paraAces('red-log3g10-rwg'),
  'DISPLAY - CIE-XYZ-D65_to_sRGB': () => tela('rec709', CURVAS.srgb.deLinear, CURVAS.srgb.paraLinear),
  'DISPLAY - CIE-XYZ-D65_to_sRGB - MIRROR NEGS': () => tela('rec709', espelho(CURVAS.srgb.deLinear), espelho(CURVAS.srgb.paraLinear)),
  'DISPLAY - CIE-XYZ-D65_to_DisplayP3': () => tela('p3d65', espelho(CURVAS.srgb.deLinear), espelho(CURVAS.srgb.paraLinear)),
  'DISPLAY - CIE-XYZ-D65_to_REC.1886-REC.709 - MIRROR NEGS': () => tela('rec709', ...gamaEspelhada(2.4)),
  'DISPLAY - CIE-XYZ-D65_to_G2.2-REC.709 - MIRROR NEGS': () => tela('rec709', ...gamaEspelhada(2.2)),
  'DISPLAY - CIE-XYZ-D65_to_G2.6-P3-D65 - MIRROR NEGS': () => tela('p3d65', ...gamaEspelhada(2.6)),
  'DISPLAY - CIE-XYZ-D65_to_REC.1886-REC.709': () => tela('rec709', CURVAS.g24.deLinear, CURVAS.g24.paraLinear),
  'DISPLAY - CIE-XYZ-D65_to_REC.1886-REC.2020': () => tela('rec2020', CURVAS.g24.deLinear, CURVAS.g24.paraLinear),
};

const num = (v: unknown, padrao: number) => (typeof v === 'number' ? v : padrao);
const trio = (v: unknown, padrao: number): Rgb => (Array.isArray(v) ? [num(v[0], padrao), num(v[1], padrao), num(v[2], padrao)] : typeof v === 'number' ? [v, v, v] : [padrao, padrao, padrao]);

function exponencial(t: Transformacao): [Fn, Fn] {
  const e = trio(t.value, 1), estilo = (t.style as string) ?? 'basicFwd';
  const f = (x: number, p: number) => {
    if (x >= 0) return Math.pow(x, p);
    if (/mirror/i.test(estilo)) return -Math.pow(-x, p);
    if (/pass_?thru/i.test(estilo)) return x;
    return 0;
  };
  return [([r, g, b]) => [f(r, e[0]), f(g, e[1]), f(b, e[2])], ([r, g, b]) => [f(r, 1 / e[0]), f(g, 1 / e[1]), f(b, 1 / e[2])]];
}

function monCurva(t: Transformacao): [Fn, Fn] {
  const gs = trio(t.gamma, 1), os = trio(t.offset, 0), espelhar = t.negative_style === 'mirror';
  const fns = gs.map((g, i) => {
    const o = os[i];
    const quebra = o / (g - 1), escala = 1 / (1 + o);
    const incl = ((g - 1) / o) * Math.pow((o * g) / ((g - 1) * (1 + o)), g);
    const fwd = (x: number): number => (espelhar && x < 0 ? -fwd(-x) : x <= quebra ? x * incl : Math.pow((x + o) * escala, g));
    const quebraLin = quebra * incl;
    const inv = (y: number): number => (espelhar && y < 0 ? -inv(-y) : y <= quebraLin ? y / incl : Math.pow(y, 1 / g) * (1 + o) - o);
    return [fwd, inv];
  });
  return [([r, g, b]) => [fns[0][0](r), fns[1][0](g), fns[2][0](b)], ([r, g, b]) => [fns[0][1](r), fns[1][1](g), fns[2][1](b)]];
}

function logCamera(t: Transformacao, comQuebra: boolean): [Fn, Fn] {
  const base = num(t.base, 2), ls = trio(t.log_side_slope, 1), lo = trio(t.log_side_offset, 0), ns = trio(t.lin_side_slope, 1), no = trio(t.lin_side_offset, 0);
  const qb = comQuebra ? trio(t.lin_side_break, 0) : null;
  const fns = [0, 1, 2].map((i) => {
    const logb = (x: number) => Math.log(Math.max(x, 1.1754943508222875e-38)) / Math.log(base);
    const logParte = (x: number) => ls[i] * logb(ns[i] * x + no[i]) + lo[i];
    const linParte = (y: number) => (Math.pow(base, (y - lo[i]) / ls[i]) - no[i]) / ns[i];
    if (!qb) return [logParte, linParte];
    const b = qb[i];
    const incl = t.linear_slope !== undefined ? trio(t.linear_slope, 1)[i] : (ls[i] * ns[i]) / ((ns[i] * b + no[i]) * Math.log(base));
    const yb = logParte(b), off = yb - incl * b;
    return [(x: number) => (x <= b ? incl * x + off : logParte(x)), (y: number) => (y <= yb ? (y - off) / incl : linParte(y))];
  });
  return [([r, g, b]) => [fns[0][0](r), fns[1][0](g), fns[2][0](b)], ([r, g, b]) => [fns[0][1](r), fns[1][1](g), fns[2][1](b)]];
}

function matriz(t: Transformacao): [Fn, Fn] {
  const m = (t.matrix as number[] | undefined) ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const off = (t.offset as number[] | undefined) ?? [0, 0, 0, 0];
  const M: Matriz = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
  const Mi = inverter(M);
  return [
    (rgb) => { const v = aplicarMatriz(M, rgb); return [v[0] + off[0], v[1] + off[1], v[2] + off[2]]; },
    ([r, g, b]) => aplicarMatriz(Mi, [r - off[0], g - off[1], b - off[2]]),
  ];
}

function faixa(t: Transformacao): [Fn, Fn] {
  const minIn = t.min_in_value as number | undefined, maxIn = t.max_in_value as number | undefined, minOut = t.min_out_value as number | undefined, maxOut = t.max_out_value as number | undefined;
  const cortar = t.style !== 'noClamp';
  const escala = minIn !== undefined && maxIn !== undefined && minOut !== undefined && maxOut !== undefined ? (maxOut - minOut) / (maxIn - minIn) : 1;
  const f = (x: number) => {
    let y = minIn !== undefined && minOut !== undefined ? (x - minIn) * escala + minOut : x;
    if (cortar) { if (minOut !== undefined) y = Math.max(minOut, y); if (maxOut !== undefined) y = Math.min(maxOut, y); }
    return y;
  };
  const g = (y: number) => {
    let x = minIn !== undefined && minOut !== undefined ? (y - minOut) / escala + minIn : y;
    if (cortar) { if (minIn !== undefined) x = Math.max(minIn, x); if (maxIn !== undefined) x = Math.min(maxIn, x); }
    return x;
  };
  return [porCanal(f), porCanal(g)];
}

export interface Contexto { config?: ConfigOcio; profundidade?: number }

export function transformToFunction(t: Transformacao | undefined, inversa = false, ctx: Contexto = {}): Fn {
  if (!t) return (v) => v;
  const inv = (t.direction === 'inverse') !== inversa;
  const par = ((): [Fn, Fn] => {
    switch (t.tipo) {
      case 'GroupTransform': {
        const filhos = ((t.children as Transformacao[]) ?? []);
        const ida = filhos.map((c) => transformToFunction(c, false, ctx)), volta = [...filhos].reverse().map((c) => transformToFunction(c, true, ctx));
        return [(v) => ida.reduce((a, f) => f(a), v), (v) => volta.reduce((a, f) => f(a), v)];
      }
      case 'MatrixTransform': return matriz(t);
      case 'ExponentTransform': return exponencial(t);
      case 'ExponentWithLinearTransform': return monCurva(t);
      case 'LogAffineTransform': return logCamera(t, false);
      case 'LogCameraTransform': return logCamera(t, true);
      case 'LogTransform': return logCamera({ tipo: 'LogAffineTransform', base: t.base ?? 2 }, false);
      case 'RangeTransform': return faixa(t);
      case 'CDLTransform': {
        const cdl = { slope: trio(t.slope, 1), offset: trio(t.offset, 0), power: trio(t.power, 1), saturacao: num(t.sat, 1) };
        return [(v) => applyCdl(cdl, v), () => { throw new NaoSuportado('CDLTransform invertida'); }];
      }
      case 'BuiltinTransform': {
        const b = BUILTINS[String(t.style)];
        if (!b) throw new NaoSuportado(`BuiltinTransform "${t.style}"`);
        return b();
      }
      case 'ColorSpaceTransform': {
        if (!ctx.config) throw new NaoSuportado('ColorSpaceTransform sem configuração');
        if ((ctx.profundidade ?? 0) > 8) throw new NaoSuportado('ColorSpaceTransform em ciclo');
        const c = { ...ctx, profundidade: (ctx.profundidade ?? 0) + 1 };
        return [createProcessor(ctx.config, String(t.src), String(t.dst), c), createProcessor(ctx.config, String(t.dst), String(t.src), c)];
      }
      case 'AllocationTransform': return [(v) => v, (v) => v];
      default: throw new NaoSuportado(t.tipo);
    }
  })();
  return inv ? par[1] : par[0];
}

export function findColorSpace(config: ConfigOcio, nome: string): EspacoOcio {
  const alvo = config.papeis[nome] ?? nome;
  const n = alvo.toLowerCase();
  const e = config.espacos.find((x) => x.nome.toLowerCase() === n || x.aliases.some((a) => a.toLowerCase() === n));
  if (!e) throw new Error(`Espaço de cor "${nome}" não existe na configuração.`);
  return e;
}

function paraCena(e: EspacoOcio, ctx: Contexto): Fn {
  return e.paraReferencia ? transformToFunction(e.paraReferencia, false, ctx) : e.daReferencia ? transformToFunction(e.daReferencia, true, ctx) : (v) => v;
}
function daCena(e: EspacoOcio, ctx: Contexto): Fn {
  return e.daReferencia ? transformToFunction(e.daReferencia, false, ctx) : e.paraReferencia ? transformToFunction(e.paraReferencia, true, ctx) : (v) => v;
}

function vistaPadrao(config: ConfigOcio) {
  const v = config.transformacoesDeVista.find((x) => x.nome === config.vistaPadrao) ?? config.transformacoesDeVista[0];
  if (!v) throw new NaoSuportado('configuração sem view_transforms para ligar cena e tela');
  return v;
}

export function createProcessor(config: ConfigOcio, de: string, para: string, ctx: Contexto = {}): Fn {
  const c = { ...ctx, config };
  const A = findColorSpace(config, de), B = findColorSpace(config, para);
  if (A === B || A.dados || B.dados) return (v) => v;
  const ida = paraCena(A, c), volta = daCena(B, c);
  let ponte: Fn = (v) => v;
  if (A.referencia !== B.referencia) {
    const vt = vistaPadrao(config);
    ponte = A.referencia === 'scene'
      ? (vt.daCena ? transformToFunction(vt.daCena, false, c) : transformToFunction(vt.paraCena, true, c))
      : (vt.paraCena ? transformToFunction(vt.paraCena, false, c) : transformToFunction(vt.daCena, true, c));
  }
  return (v) => volta(ponte(ida(v)));
}

export function supportedColorSpaces(config: ConfigOcio): string[] {
  const ref = config.papeis.scene_linear ?? config.espacos.find((e) => e.referencia === 'scene')?.nome;
  return config.espacos.filter((e) => {
    try { createProcessor(config, e.nome, ref ?? e.nome)([0.18, 0.18, 0.18]); createProcessor(config, ref ?? e.nome, e.nome)([0.18, 0.18, 0.18]); return true; } catch { return false; }
  }).map((e) => e.nome);
}
