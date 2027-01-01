import { ACES_CCT, APPLE_LOG, CLOG2, CLOG3, idLogC3, LOGC3_POR_EI, LOGC4, ESPACOS, espaco, matrizDaConversao, type ConstantesLogC3, type OpcoesDeConversao } from './espacos.js';
import { withoutDomain, type Lut } from './lut.js';

const f = (n: number) => {
  const s = Number.isInteger(n) ? n.toFixed(1) : n.toPrecision(10).replace(/0+$/, '').replace(/\.$/, '.0');
  return s.includes('e') ? `${Number(n).toExponential(8)}f` : `${s}f`;
};

const porEi = (escrever: (k: ConstantesLogC3) => string) => Object.fromEntries(Object.entries(LOGC3_POR_EI).map(([ei, k]) => [idLogC3(+ei), escrever(k)]));

const PARA_LINEAR: Record<string, string> = {
  linear: 'return v;',
  srgb: 'return v <= 0.04045f ? v / 12.92f : _powf((v + 0.055f) / 1.055f, 2.4f);',
  'srgb-espelho': 'float a = _fabs(v); float r = a <= 0.04045f ? a / 12.92f : _powf((a + 0.055f) / 1.055f, 2.4f); return v < 0.0f ? -r : r;',
  g24: 'return v > 0.0f ? _powf(v, 2.4f) : 0.0f;',
  g22: 'return v > 0.0f ? _powf(v, 2.2f) : 0.0f;',
  g26: 'return v > 0.0f ? _powf(v, 2.6f) : 0.0f;',
  ...porEi((k) => `return v > ${f(k.e * k.cut + k.f)} ? (_powf(10.0f, (v - ${f(k.d)}) / ${f(k.c)}) - ${f(k.b)}) / ${f(k.a)} : (v - ${f(k.f)}) / ${f(k.e)};`),
  logc4: `return v >= 0.0f ? (_powf(2.0f, 14.0f * (v - ${f(LOGC4.c)}) / ${f(LOGC4.b)} + 6.0f) - 64.0f) / ${f(LOGC4.a)} : v * ${f(LOGC4.s)} + ${f(LOGC4.t)};`,
  slog3: 'return v >= 171.2102946929f / 1023.0f ? _powf(10.0f, (v * 1023.0f - 420.0f) / 261.5f) * 0.19f - 0.01f : (v * 1023.0f - 95.0f) * 0.01125f / (171.2102946929f - 95.0f);',
  vlog: 'return v < 0.181f ? (v - 0.125f) / 5.6f : _powf(10.0f, (v - 0.598206f) / 0.241514f) - 0.00873f;',
  log3g10: 'return v < 0.0f ? v / 15.1927f - 0.01f : (_powf(10.0f, v / 0.224282f) - 1.0f) / 155.975327f - 0.01f;',
  clog2: `float d = v - ${f(CLOG2.meio)}; float x = (_powf(10.0f, _fabs(d) / ${f(CLOG2.b)}) - 1.0f) / ${f(CLOG2.a)} * ${f(CLOG2.branco)}; return d < 0.0f ? -x : x;`,
  clog3: `if (v < ${f(CLOG3.corteBaixo)}) return (1.0f - _powf(10.0f, (${f(CLOG3.baixo)} - v) / ${f(CLOG3.b)})) / ${f(CLOG3.a)} * ${f(CLOG3.branco)}; if (v <= ${f(CLOG3.corteAlto)}) return (v - ${f(CLOG3.meio)}) / ${f(CLOG3.incl)} * ${f(CLOG3.branco)}; return (_powf(10.0f, (v - ${f(CLOG3.alto)}) / ${f(CLOG3.b)}) - 1.0f) / ${f(CLOG3.a)} * ${f(CLOG3.branco)};`,
  applelog: `if (v >= ${f(APPLE_LOG.pt)}) return _powf(2.0f, (v - ${f(APPLE_LOG.delta)}) / ${f(APPLE_LOG.gama)}) - ${f(APPLE_LOG.beta)}; return _sqrtf(_fmaxf(v, 0.0f) / ${f(APPLE_LOG.c)}) - ${f(-APPLE_LOG.r0)};`,
  acescct: `if (v <= ${f(ACES_CCT.yb)}) return (v - ${f(ACES_CCT.b)}) / ${f(ACES_CCT.a)}; return _fminf(_powf(2.0f, v * 17.52f - 9.72f), 65504.0f);`,
  acescc: 'if (v < (9.72f - 15.0f) / 17.52f) return (_powf(2.0f, v * 17.52f - 9.72f) - _powf(2.0f, -16.0f)) * 2.0f; return _fminf(_powf(2.0f, v * 17.52f - 9.72f), 65504.0f);',
};

const DE_LINEAR: Record<string, string> = {
  linear: 'return v;',
  srgb: 'return v <= 0.0031308f ? 12.92f * v : 1.055f * _powf(v, 1.0f / 2.4f) - 0.055f;',
  'srgb-espelho': 'float a = _fabs(v); float r = a <= 0.0031308f ? 12.92f * a : 1.055f * _powf(a, 1.0f / 2.4f) - 0.055f; return v < 0.0f ? -r : r;',
  g24: 'return v > 0.0f ? _powf(v, 1.0f / 2.4f) : 0.0f;',
  g22: 'return v > 0.0f ? _powf(v, 1.0f / 2.2f) : 0.0f;',
  g26: 'return v > 0.0f ? _powf(v, 1.0f / 2.6f) : 0.0f;',
  ...porEi((k) => `return v > ${f(k.cut)} ? ${f(k.c)} * _log10f(${f(k.a)} * v + ${f(k.b)}) + ${f(k.d)} : ${f(k.e)} * v + ${f(k.f)};`),
  logc4: `return v >= ${f(LOGC4.t)} ? (_log2f(${f(LOGC4.a)} * v + 64.0f) - 6.0f) / 14.0f * ${f(LOGC4.b)} + ${f(LOGC4.c)} : (v - ${f(LOGC4.t)}) / ${f(LOGC4.s)};`,
  slog3: 'return v >= 0.01125f ? (420.0f + _log10f((v + 0.01f) / 0.19f) * 261.5f) / 1023.0f : (v * (171.2102946929f - 95.0f) / 0.01125f + 95.0f) / 1023.0f;',
  vlog: 'return v < 0.01f ? 5.6f * v + 0.125f : 0.241514f * _log10f(v + 0.00873f) + 0.598206f;',
  log3g10: 'float x = v + 0.01f; return x < 0.0f ? x * 15.1927f : 0.224282f * _log10f(x * 155.975327f + 1.0f);',
  clog2: `float x = ${f(CLOG2.b)} * _log10f(${f(CLOG2.a)} * _fabs(v) / ${f(CLOG2.branco)} + 1.0f); return ${f(CLOG2.meio)} + (v < 0.0f ? -x : x);`,
  clog3: `float r = v / ${f(CLOG3.branco)}; if (r < -${f(CLOG3.corte)}) return ${f(CLOG3.baixo)} - ${f(CLOG3.b)} * _log10f(1.0f - ${f(CLOG3.a)} * r); if (r <= ${f(CLOG3.corte)}) return ${f(CLOG3.incl)} * r + ${f(CLOG3.meio)}; return ${f(CLOG3.b)} * _log10f(${f(CLOG3.a)} * r + 1.0f) + ${f(CLOG3.alto)};`,
  applelog: `if (v >= ${f(APPLE_LOG.rt)}) return ${f(APPLE_LOG.gama)} * _log2f(v + ${f(APPLE_LOG.beta)}) + ${f(APPLE_LOG.delta)}; float d = _fmaxf(v + ${f(-APPLE_LOG.r0)}, 0.0f); return ${f(APPLE_LOG.c)} * d * d;`,
  acescct: `return v <= ${f(ACES_CCT.xb)} ? ${f(ACES_CCT.a)} * v + ${f(ACES_CCT.b)} : (_log2f(v) + 9.72f) / 17.52f;`,
  acescc: 'if (v <= 0.0f) return (-16.0f + 9.72f) / 17.52f; if (v < _powf(2.0f, -15.0f)) return (_log2f(_powf(2.0f, -16.0f) + v * 0.5f) + 9.72f) / 17.52f; return (_log2f(v) + 9.72f) / 17.52f;',
};

export interface OpcoesDctl extends OpcoesDeConversao {
  /** Título que aparece no comentário do arquivo. */
  titulo?: string;
  /** Uma LUT 3D aplicada depois da conversão, já no espaço de saída, embutida no arquivo. */
  lut?: Lut;
}

/** Um DCTL do DaVinci Resolve com a conversão entre dois espaços de cor da Cor Cinema, em ponto flutuante e sem LUT. */
export function toDctl(de: string, para: string, opcoes: OpcoesDctl = {}): string {
  const A = espaco(de), B = espaco(para);
  const M = matrizDaConversao(de, para);
  const suave = opcoes.altasLuzes === 'suave' && B.tipo === 'tela' && A.tipo !== 'tela', joelho = opcoes.joelho ?? 0.8;
  const linhas: string[] = [];
  linhas.push(`// ${opcoes.titulo ?? `${ESPACOS[de].nome} para ${ESPACOS[para].nome}`}`);
  linhas.push('// Gerado pela Cor Cinema (Projeto Lumière): https://anac-borba.github.io/Gerador-de-LUT/');
  linhas.push(`// Entrada: ${A.nome}. Saída: ${B.nome}.${suave ? ` Altas luzes suaves a partir de ${joelho}.` : ''}`);
  linhas.push('');
  if (opcoes.lut) {
    const lut = withoutDomain(opcoes.lut), n = lut.tamanho;
    linhas.push('DEFINE_CUBE_LUT(visual)', '{', `LUT_3D_SIZE ${n}`);
    for (let i = 0; i < lut.dados.length; i += 3) linhas.push(`${lut.dados[i].toFixed(6)} ${lut.dados[i + 1].toFixed(6)} ${lut.dados[i + 2].toFixed(6)}`);
    linhas.push('}', '');
  }
  linhas.push(`__DEVICE__ float para_linear(float v) { ${PARA_LINEAR[A.curva]} }`);
  linhas.push(`__DEVICE__ float de_linear(float v) { ${DE_LINEAR[B.curva]} }`);
  linhas.push('');
  linhas.push('__DEVICE__ float3 transform(int p_Width, int p_Height, int p_X, int p_Y, float p_R, float p_G, float p_B)', '{');
  linhas.push('    float r = para_linear(p_R), g = para_linear(p_G), b = para_linear(p_B);');
  if (M) {
    linhas.push(`    float r2 = ${f(M[0])} * r + ${f(M[1])} * g + ${f(M[2])} * b;`);
    linhas.push(`    float g2 = ${f(M[3])} * r + ${f(M[4])} * g + ${f(M[5])} * b;`);
    linhas.push(`    float b2 = ${f(M[6])} * r + ${f(M[7])} * g + ${f(M[8])} * b;`);
    linhas.push('    r = r2; g = g2; b = b2;');
  }
  if (A.curva === 'acescc' && B.gamut === 'ap0') linhas.push('    r = _fmaxf(r, 0.0f); g = _fmaxf(g, 0.0f); b = _fmaxf(b, 0.0f);');
  if (suave) {
    const j = f(joelho), resto = f(1 - joelho);
    linhas.push('    float m = _fmaxf(r, _fmaxf(g, b));');
    linhas.push(`    if (m > ${j}) { float x = (m - ${j}) / ${resto}; float k = (${j} + ${resto} * x / (1.0f + x)) / m; r *= k; g *= k; b *= k; }`);
  }
  if (opcoes.lut) {
    linhas.push('    float3 saida = make_float3(de_linear(r), de_linear(g), de_linear(b));');
    linhas.push('    return APPLY_LUT(_saturatef(saida.x), _saturatef(saida.y), _saturatef(saida.z), visual);');
  } else {
    linhas.push('    return make_float3(de_linear(r), de_linear(g), de_linear(b));');
  }
  linhas.push('}', '');
  return linhas.join('\n');
}
