import { parseDocument, isMap, isSeq, isScalar, type Node } from 'yaml';
import { CURVAS, GAMUTS, criarConversao, inverter, matrizRgbParaXYZ, matrizAdaptacao, multiplicar, aplicarMatriz, type Rgb, type Matriz } from './espacos.js';
import { applyCdl } from './cdl.js';
import { parseCubeFile, parseSpi1d, parseSpi3d, applyCubeFile, invertCube1d, invertCube3d, type ArquivoCube } from './cube.js';
import { aces2Renderizacao, type Primarias } from './aces2.js';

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
  /** Pastas de `search_path`, relativas à pasta do `.ocio`. */
  caminhos: string[];
  /** Valores padrão das variáveis de contexto (`environment`). */
  variaveis: Record<string, string>;
  /** Conteúdo dos arquivos da pasta, pelo caminho relativo ao `.ocio`. */
  arquivos: Record<string, string>;
}

export class NaoSuportado extends Error {
  constructor(public motivo: string) { super(`Transformação não suportada: ${motivo}`); }
}

export class ArquivoAusente extends NaoSuportado {
  constructor(public arquivo: string) {
    super(`FileTransform "${arquivo}"`);
    this.message = `O arquivo "${arquivo}", citado na configuração, não foi encontrado.`;
  }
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

/** `arquivos` traz o conteúdo dos arquivos citados por `FileTransform`, com o caminho relativo à pasta do `.ocio` como chave (`luts/look.cube`). */
export function parseOcioConfig(texto: string, arquivos: Record<string, string> = {}): ConfigOcio {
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
  const busca = valor(campo('search_path'));
  return {
    nome: valor(campo('name')) as string | undefined,
    espacos: [...lerEspacos(campo('colorspaces'), 'scene'), ...lerEspacos(campo('display_colorspaces'), 'display')],
    papeis: (valor(campo('roles')) as Record<string, string>) ?? {},
    transformacoesDeVista: isSeq(vistas) ? vistas.items.map((i) => {
      const t = transformacao(i as Node) as Record<string, unknown>;
      return { nome: String(t.name), daCena: t.from_scene_reference as Transformacao, paraCena: t.to_scene_reference as Transformacao, daTela: t.from_display_reference as Transformacao, paraTela: t.to_display_reference as Transformacao };
    }) : [],
    vistaPadrao: valor(campo('default_view_transform')) as string | undefined,
    caminhos: Array.isArray(busca) && busca.length ? busca.map(String) : String(busca ?? '').split(':'),
    variaveis: Object.fromEntries(Object.entries((valor(campo('environment')) as Record<string, unknown> | undefined) ?? {}).map(([k, v]) => [k, String(v ?? '')])),
    arquivos,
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

// O OpenColorIO aplica a curva da Canon com uma tabela de 0 a 1, então o código fora dessa faixa é cortado.
const codigoLimitado = ([ida, volta]: [Fn, Fn]): [Fn, Fn] => {
  const cortar = porCanal((v) => Math.min(1, Math.max(0, v)));
  return [(rgb) => ida(cortar(rgb)), (rgb) => cortar(volta(rgb))];
};

const gamaEspelhada = (g: number): [(v: number) => number, (v: number) => number] => [espelho((v) => Math.pow(v, 1 / g)), espelho((v) => Math.pow(v, g))];

const PQ = { m1: 2610 / 16384, m2: (2523 / 4096) * 128, c1: 3424 / 4096, c2: (2413 / 4096) * 32, c3: (2392 / 4096) * 32 };
const linearParaPq = espelho((v) => { const y = Math.pow(v * 0.01, PQ.m1); return Math.pow((PQ.c1 + PQ.c2 * y) / (1 + PQ.c3 * y), PQ.m2); });
const pqParaLinear = espelho((v) => { const x = Math.pow(v, 1 / PQ.m2); return 100 * Math.pow(Math.max(0, x - PQ.c1) / (PQ.c2 - PQ.c3 * x), 1 / PQ.m1); });

const HLG = (() => {
  const a = 0.17883277, eMax = 3, b = ((1 - 4 * a) * eMax) / 12, c0 = 0.5 - a * Math.log(4 * a), c = Math.log(12 / eMax) * a + c0;
  const escala = 3 / eMax, quebra = eMax / 12;
  return {
    oetf: espelho((e) => (e < quebra ? Math.sqrt(e * escala) : a * Math.log(e - b) + c)),
    inversa: espelho((e) => (e < 0.5 ? (e * e) / escala : b + Math.exp((e - c) / a))),
  };
})();

function surround(gama: number, frente: boolean): Fn {
  const minimo = frente ? 1e-4 : Math.pow(1e-4, gama), g = (frente ? gama : 1 / gama) - 1;
  return ([r, gr, bl]) => {
    const y = Math.max(minimo, Math.abs(0.2627 * r + 0.678 * gr + 0.0593 * bl)), k = Math.pow(y, g);
    return [r * k, gr * k, bl * k];
  };
}

function hlg1000(): [Fn, Fn] {
  const gama = 1.2, escala = 100 * (Math.pow(3, gama) / 1000);
  const m = XYZ_PARA('rec2020'), mi = matrizRgbParaXYZ(GAMUTS.rec2020);
  const ida = surround(1 / gama, true), volta = surround(1 / gama, false);
  return [
    (xyz) => porCanal(HLG.oetf)(ida(aplicarMatriz(m, xyz).map((v) => v * escala) as Rgb)),
    (rgb) => aplicarMatriz(mi, volta(porCanal(HLG.inversa)(rgb)).map((v) => v / escala) as Rgb),
  ];
}

const ADX_TABELA = [
  [-0.19, -6], [0.01, -2.721718645], [0.028, -2.521718645], [0.054, -2.321718645], [0.095, -2.121718645], [0.145, -1.921718645],
  [0.22, -1.721718645], [0.3, -1.521718645], [0.4, -1.321718645], [0.5, -1.121718645], [0.6, -0.926545676714876],
];
const ADX_REF = ((7120 - 1520) / 8000) * (100 / 55) - Math.log10(0.18);
const ADX_INCLINACAO_BAIXA = (ADX_TABELA[1][1] - ADX_TABELA[0][1]) / (ADX_TABELA[1][0] - ADX_TABELA[0][0]);

function densidadeParaLogExposicao(d: number): number {
  const t = ADX_TABELA, n = t.length;
  if (d < t[0][0]) return Math.max(-10, t[0][1] - ADX_INCLINACAO_BAIXA * (t[0][0] - d));
  if (d > t[n - 1][0]) return Math.min(4.8162678, (100 / 55) * d - ADX_REF);
  for (let i = 1; i < n; i++) if (d <= t[i][0]) return t[i - 1][1] + ((d - t[i - 1][0]) / (t[i][0] - t[i - 1][0])) * (t[i][1] - t[i - 1][1]);
  return t[n - 1][1];
}

function logExposicaoParaDensidade(e: number): number {
  const t = ADX_TABELA, n = t.length;
  e = Math.min(4.8162678, Math.max(-10, e));
  if (e < t[0][1]) return t[0][0] - (t[0][1] - e) / ADX_INCLINACAO_BAIXA;
  if (e > t[n - 1][1]) return (e + ADX_REF) / (100 / 55);
  for (let i = 1; i < n; i++) if (e <= t[i][1]) return t[i - 1][0] + ((e - t[i - 1][1]) / (t[i][1] - t[i - 1][1])) * (t[i][0] - t[i - 1][0]);
  return t[n - 1][0];
}

function adx(escala: number, deslocamento: number): [Fn, Fn] {
  const cddParaCid: Matriz = [0.75573, 0.22197, 0.0223, 0.05901, 0.96928, -0.02829, 0.16134, 0.07406, 0.7646];
  const exposicaoParaAces: Matriz = [0.72286, 0.1263, 0.15084, 0.11923, 0.76418, 0.11659, 0.01427, 0.08213, 0.90359];
  const cidInv = inverter(cddParaCid), acesInv = inverter(exposicaoParaAces);
  return [
    (rgb) => aplicarMatriz(exposicaoParaAces, aplicarMatriz(cddParaCid, rgb.map((v) => v * escala + deslocamento) as Rgb).map((d) => Math.pow(10, densidadeParaLogExposicao(d))) as Rgb),
    (aces) => aplicarMatriz(cidInv, aplicarMatriz(acesInv, aces).map((x) => logExposicaoParaDensidade(Math.log10(Math.max(x, 1e-30)))) as Rgb).map((v) => (v - deslocamento) / escala) as Rgb,
  ];
}

const D60: [number, number] = [0.32168, 0.33767];
const PRIMARIAS_ACES2: Record<string, Primarias> = {
  REC709: { primarias: GAMUTS.rec709.primarias as Primarias['primarias'], branco: GAMUTS.rec709.branco },
  P3: { primarias: GAMUTS.p3d65.primarias as Primarias['primarias'], branco: GAMUTS.p3d65.branco },
  REC2020: { primarias: GAMUTS.rec2020.primarias as Primarias['primarias'], branco: GAMUTS.rec2020.branco },
  'REC709-D60': { primarias: GAMUTS.rec709.primarias as Primarias['primarias'], branco: D60 },
  'P3-D60': { primarias: GAMUTS.p3d65.primarias as Primarias['primarias'], branco: D60 },
  'REC2020-D60': { primarias: GAMUTS.rec2020.primarias as Primarias['primarias'], branco: D60 },
  'XYZ-E': { primarias: [[1, 0], [0, 1], [0, 0]], branco: [1 / 3, 1 / 3] },
};

function saidaAces2(pico: number, limite: Primarias, codificacao: Primarias, escalaLinear: number, simularBranco: boolean): [Fn, Fn] {
  const [ida, volta] = aces2Renderizacao(pico, limite);
  const ap0ParaAp1 = multiplicar(inverter(matrizRgbParaXYZ(GAMUTS.ap1)), matrizRgbParaXYZ(GAMUTS.ap0)), ap1ParaAp0 = inverter(ap0ParaAp1);
  const teto = 8 * (128 + 768 * (Math.log(pico / 100) / Math.log(10000 / 100))), picoN = pico / 100;
  const limitar = (v: Rgb, max: number): Rgb => [Math.min(max, Math.max(0, v[0])), Math.min(max, Math.max(0, v[1])), Math.min(max, Math.max(0, v[2]))];
  let escala = escalaLinear;
  if (simularBranco) {
    const b = aplicarMatriz(multiplicar(inverter(matrizRgbParaXYZ(codificacao)), matrizRgbParaXYZ(limite)), [1, 1, 1]);
    escala *= 1 / Math.max(b[0], b[1], b[2]);
  }
  const paraXyz = matrizRgbParaXYZ(limite), deXyz = inverter(paraXyz);
  return [
    (aces) => {
      const v = aplicarMatriz(ap1ParaAp0, limitar(aplicarMatriz(ap0ParaAp1, aces), teto));
      const r = limitar(ida(v), picoN);
      return aplicarMatriz(paraXyz, [r[0] * escala, r[1] * escala, r[2] * escala]);
    },
    (xyz) => {
      const r = aplicarMatriz(deXyz, xyz);
      const v = volta(limitar([r[0] / escala, r[1] / escala, r[2] / escala], picoN));
      return aplicarMatriz(ap1ParaAp0, limitar(aplicarMatriz(ap0ParaAp1, v), teto));
    },
  ];
}

function builtinAces2(estilo: string): (() => [Fn, Fn]) | undefined {
  const m = /^ACES-OUTPUT - ACES2065-1_to_CIE-XYZ-D65 - (SDR|HDR)-(\d+)nit-(REC709|P3|REC2020)(?:-(D65|D60))?(?:-in-(REC709|P3|REC2020|XYZ)-?(D65|E)?)?_2\.0$/.exec(estilo);
  if (!m) return undefined;
  const nits = Number(m[2]), cinema = nits === 108 || nits === 300;
  const lim = PRIMARIAS_ACES2[m[3] + (m[4] === 'D60' ? '-D60' : '')];
  const cod = m[5] ? PRIMARIAS_ACES2[m[5] === 'XYZ' ? 'XYZ-E' : m[5]] : lim;
  const simular = m[5] !== undefined && !(m[5] === 'XYZ' && nits === 100);
  return () => saidaAces2(cinema ? nits * (100 / 48) : nits, lim, cod, cinema ? 0.48 : 1, simular);
}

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
  'CANON_CLOG2-CGAMUT_to_ACES2065-1': () => codigoLimitado(paraAces('canon-clog2-cgamut')),
  'CURVE - CANON_CLOG2_to_LINEAR': () => codigoLimitado([porCanal(CURVAS.clog2.paraLinear), porCanal(CURVAS.clog2.deLinear)]),
  'CANON_CLOG3-CGAMUT_to_ACES2065-1': () => codigoLimitado(paraAces('canon-clog3-cgamut')),
  'CURVE - CANON_CLOG3_to_LINEAR': () => codigoLimitado([porCanal(CURVAS.clog3.paraLinear), porCanal(CURVAS.clog3.deLinear)]),
  'APPLE_LOG_to_ACES2065-1': () => paraAces('apple-log-rec2020'),
  'APPLE_LOG-APPLEWG_to_ACES2065-1': () => paraAces('apple-log2-applewg'),
  'CURVE - APPLE_LOG_to_LINEAR': () => [porCanal(CURVAS.applelog.paraLinear), porCanal(CURVAS.applelog.deLinear)],
  'DISPLAY - CIE-XYZ-D65_to_sRGB': () => tela('rec709', CURVAS.srgb.deLinear, CURVAS.srgb.paraLinear),
  'DISPLAY - CIE-XYZ-D65_to_sRGB - MIRROR NEGS': () => tela('rec709', espelho(CURVAS.srgb.deLinear), espelho(CURVAS.srgb.paraLinear)),
  'DISPLAY - CIE-XYZ-D65_to_DisplayP3': () => tela('p3d65', espelho(CURVAS.srgb.deLinear), espelho(CURVAS.srgb.paraLinear)),
  'DISPLAY - CIE-XYZ-D65_to_DisplayP3-HDR': () => tela('p3d65', espelho(CURVAS.srgb.deLinear), espelho(CURVAS.srgb.paraLinear)),
  'DISPLAY - CIE-XYZ-D65_to_REC.2100-PQ': () => tela('rec2020', linearParaPq, pqParaLinear),
  'DISPLAY - CIE-XYZ-D65_to_ST2084-P3-D65': () => tela('p3d65', linearParaPq, pqParaLinear),
  'DISPLAY - CIE-XYZ-D65_to_REC.2100-HLG-1000nit': hlg1000,
  'CURVE - LINEAR_to_ST-2084': () => [porCanal(linearParaPq), porCanal(pqParaLinear)],
  'CURVE - ST-2084_to_LINEAR': () => [porCanal(pqParaLinear), porCanal(linearParaPq)],
  'ADX10_to_ACES2065-1': () => adx(1023 / 500, -95 / 500),
  'ADX16_to_ACES2065-1': () => adx(65535 / 8000, -1520 / 8000),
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

function normalizarCaminho(caminho: string): string {
  const partes: string[] = [], barras = caminho.replace(/\\/g, '/');
  for (const p of barras.split('/')) {
    if (!p || p === '.') continue;
    if (p === '..' && partes.length && partes[partes.length - 1] !== '..') partes.pop();
    else partes.push(p);
  }
  return (barras.startsWith('/') ? '/' : '') + partes.join('/');
}

function expandirVariaveis(texto: string, variaveis: Record<string, string>): string {
  const nomes = Object.keys(variaveis).sort((a, b) => b.length - a.length);
  for (let i = 0; i < 32; i++) {
    const antes = texto;
    for (const n of nomes) for (const forma of [`\${${n}}`, `$${n}`, `%${n}%`]) texto = texto.split(forma).join(variaveis[n]);
    if (texto === antes) break;
  }
  return texto;
}

const absoluto = (caminho: string) => /^([/\\]|[a-z]:)/i.test(caminho);

const indices = new WeakMap<Record<string, string>, { chaves: Map<string, string>; cubos: Map<string, ArquivoCube> }>();

function indice(arquivos: Record<string, string>) {
  let i = indices.get(arquivos);
  if (!i) indices.set(arquivos, i = { chaves: new Map(Object.keys(arquivos).map((k) => [normalizarCaminho(k), k])), cubos: new Map() });
  return i;
}

function localizar(config: ConfigOcio, src: string): string | undefined {
  const { chaves } = indice(config.arquivos), nome = expandirVariaveis(src, config.variaveis);
  if (absoluto(nome)) return chaves.get(normalizarCaminho(nome));
  for (const pasta of config.caminhos) {
    const chave = chaves.get(normalizarCaminho(`${expandirVariaveis(pasta, config.variaveis).trim() || '.'}/${nome}`));
    if (chave !== undefined) return chave;
  }
  return undefined;
}

/** Extensões de LUT que `FileTransform` sabe ler. */
export const EXTENSOES_DE_LUT = /\.(cube|spi1d|spi3d)$/i;
const LEITORES: Record<string, (texto: string) => ArquivoCube> = { cube: parseCubeFile, spi1d: parseSpi1d, spi3d: parseSpi3d };
const extensao = (config: ConfigOcio, src: string) => EXTENSOES_DE_LUT.exec(expandirVariaveis(src, config.variaveis))?.[1].toLowerCase();

const inversas = new WeakMap<ArquivoCube, Fn>();
/** A LUT 1D vem antes da 3D, então na volta a 3D é desfeita primeiro. Montada só quando alguém usa. */
function inversaDoArquivo(cube: ArquivoCube): Fn {
  return (rgb) => {
    let f = inversas.get(cube);
    if (!f) {
      const { um, tres } = cube, volta3 = tres && invertCube3d(tres), volta1 = um && invertCube1d(um);
      inversas.set(cube, f = (v) => { const x = volta3 ? volta3(v) : v; return volta1 ? volta1(x) : x; });
    }
    return f(rgb);
  };
}

function arquivo(t: Transformacao, config: ConfigOcio | undefined): [Fn, Fn] {
  const src = String(t.src ?? '');
  if (!config) throw new NaoSuportado('FileTransform sem configuração');
  const tipo = extensao(config, src);
  if (!tipo) throw new NaoSuportado(`FileTransform "${src}" (só .cube, .spi1d e .spi3d)`);
  const chave = localizar(config, src);
  if (chave === undefined) throw new ArquivoAusente(src);
  const { cubos } = indice(config.arquivos);
  let cube = cubos.get(chave);
  if (!cube) {
    try { cube = LEITORES[tipo](config.arquivos[chave]); } catch (e) { throw new Error(`${chave}: ${(e as Error).message}`); }
    cubos.set(chave, cube);
  }
  const lido = cube, modo = /^(tetrahedral|best)$/i.test(String(t.interpolation)) ? 'tetraedrica' : 'trilinear';
  return [
    (v) => applyCubeFile(lido, v, modo),
    inversaDoArquivo(lido),
  ];
}

/** Arquivos de LUT citados na configuração. `chave` é a entrada de `arquivos` que corresponde a cada um, ou `undefined` se faltar. */
export function referencedFiles(config: ConfigOcio): { src: string; chave?: string }[] {
  const srcs = new Set<string>();
  const visitar = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(visitar);
    else if (v && typeof v === 'object') {
      const t = v as Transformacao;
      if (t.tipo === 'FileTransform') srcs.add(String(t.src ?? ''));
      else Object.values(t).forEach(visitar);
    }
  };
  visitar(config.espacos); visitar(config.transformacoesDeVista);
  return [...srcs].filter((s) => extensao(config, s)).map((src) => ({ src, chave: localizar(config, src) }));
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
        const b = BUILTINS[String(t.style)] ?? builtinAces2(String(t.style));
        if (!b) throw new NaoSuportado(`BuiltinTransform "${t.style}"`);
        return b();
      }
      case 'ColorSpaceTransform': {
        if (!ctx.config) throw new NaoSuportado('ColorSpaceTransform sem configuração');
        if ((ctx.profundidade ?? 0) > 8) throw new NaoSuportado('ColorSpaceTransform em ciclo');
        const c = { ...ctx, profundidade: (ctx.profundidade ?? 0) + 1 };
        return [createProcessor(ctx.config, String(t.src), String(t.dst), c), createProcessor(ctx.config, String(t.dst), String(t.src), c)];
      }
      case 'FileTransform': return arquivo(t, ctx.config);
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

function vistaPadrao(config: ConfigOcio, nome?: string) {
  if (nome !== undefined && !config.transformacoesDeVista.some((x) => x.nome === nome)) throw new Error(`a configuração não tem a vista "${nome}"`);
  const v = config.transformacoesDeVista.find((x) => x.nome === (nome ?? config.vistaPadrao)) ?? config.transformacoesDeVista[0];
  if (!v) throw new NaoSuportado('configuração sem view_transforms para ligar cena e tela');
  return v;
}

/** Converte entre dois espaços da configuração. Entre cena e tela, passa pela vista indicada ou pela vista padrão. */
export function createProcessor(config: ConfigOcio, de: string, para: string, ctx: Contexto = {}, vista?: string): Fn {
  const c = { ...ctx, config };
  const A = findColorSpace(config, de), B = findColorSpace(config, para);
  if (A === B || A.dados || B.dados) return (v) => v;
  const ida = paraCena(A, c), volta = daCena(B, c);
  let ponte: Fn = (v) => v;
  if (A.referencia !== B.referencia) {
    const vt = vistaPadrao(config, vista);
    ponte = A.referencia === 'scene'
      ? (vt.daCena ? transformToFunction(vt.daCena, false, c) : transformToFunction(vt.paraCena, true, c))
      : (vt.paraCena ? transformToFunction(vt.paraCena, false, c) : transformToFunction(vt.daCena, true, c));
  }
  return (v) => volta(ponte(ida(v)));
}

/** Espaços que convertem da referência e para ela. Com `sentido`, basta converter como `entrada` ou como `saida` (uma LUT 3D, por exemplo, só vale num sentido). */
export function supportedColorSpaces(config: ConfigOcio, sentido: 'ambos' | 'entrada' | 'saida' = 'ambos'): string[] {
  const ref = config.papeis.scene_linear ?? config.espacos.find((e) => e.referencia === 'scene')?.nome;
  return config.espacos.filter((e) => {
    try {
      if (sentido !== 'saida') createProcessor(config, e.nome, ref ?? e.nome)([0.18, 0.18, 0.18]);
      if (sentido !== 'entrada') createProcessor(config, ref ?? e.nome, e.nome)([0.18, 0.18, 0.18]);
      return true;
    } catch { return false; }
  }).map((e) => e.nome);
}
