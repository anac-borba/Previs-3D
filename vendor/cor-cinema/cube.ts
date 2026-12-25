import { applyLut, type Interpolacao, type Lut } from './lut.js';
import type { Rgb } from './espacos.js';

type Dominio = { min: Rgb; max: Rgb };

/** Conteúdo completo de um `.cube`: LUT 1D, LUT 3D ou as duas (a 1D é aplicada antes, como no DaVinci Resolve). */
export interface ArquivoCube {
  um?: Dominio & { tamanho: number; dados: Float32Array };
  tres?: Dominio & { lut: Lut };
}

/** Lê `.cube` 1D e 3D nas variantes Iridas/Adobe (`DOMAIN_MIN`, `DOMAIN_MAX`) e Resolve (`LUT_*_INPUT_RANGE`). O domínio é o da entrada, como no OpenColorIO. */
export function parseCubeFile(texto: string): ArquivoCube {
  let n1 = 0, n3 = 0;
  const d1: Dominio = { min: [0, 0, 0], max: [1, 1, 1] }, d3: Dominio = { min: [0, 0, 0], max: [1, 1, 1] };
  const valores: number[] = [];
  const invalido = (motivo: string) => new Error(`Arquivo .cube inválido: ${motivo}.`);
  for (const bruta of texto.split(/\r?\n/)) {
    const l = bruta.trim();
    if (!l || l[0] === '#') continue;
    const [chave, ...resto] = l.split(/\s+/), nome = chave.toUpperCase();
    if (nome === 'TITLE') continue;
    const numeros = (/^[A-Z]/i.test(chave) ? resto : [chave, ...resto]).map(Number);
    const exigir = (n: number) => { if (numeros.length !== n || !numeros.every(Number.isFinite)) throw invalido(`linha "${l}"`); };
    if (nome === 'LUT_1D_SIZE') { exigir(1); n1 = numeros[0]; }
    else if (nome === 'LUT_3D_SIZE') { exigir(1); n3 = numeros[0]; }
    else if (nome === 'DOMAIN_MIN') { exigir(3); d1.min = d3.min = numeros as Rgb; }
    else if (nome === 'DOMAIN_MAX') { exigir(3); d1.max = d3.max = numeros as Rgb; }
    else if (nome === 'LUT_1D_INPUT_RANGE' || nome === 'LUT_3D_INPUT_RANGE') {
      exigir(2);
      const d = nome === 'LUT_1D_INPUT_RANGE' ? d1 : d3, [a, b] = numeros;
      d.min = [a, a, a]; d.max = [b, b, b];
    } else if (/^[A-Z]/i.test(chave)) throw invalido(`linha "${l}"`);
    else { exigir(3); valores.push(...numeros); }
  }
  const tamanhoValido = (n: number) => n === 0 || (Number.isInteger(n) && n >= 2);
  if (!(n1 || n3) || !tamanhoValido(n1) || !tamanhoValido(n3)) throw invalido('tamanho da LUT ausente ou incorreto');
  if (valores.length !== (n1 + n3 ** 3) * 3) throw invalido(`esperava ${n1 + n3 ** 3} cores e encontrou ${valores.length / 3}`);
  for (const d of [d1, d3]) if (d.min.some((v, c) => v === d.max[c])) throw invalido('domínio vazio');
  return {
    um: n1 ? { ...d1, tamanho: n1, dados: Float32Array.from(valores.slice(0, n1 * 3)) } : undefined,
    tres: n3 ? { ...d3, lut: { tamanho: n3, dados: Float32Array.from(valores.slice(n1 * 3)) } } : undefined,
  };
}

const lim = (v: number) => Math.min(1, Math.max(0, v));
const normalizar = (d: Dominio, rgb: Rgb) => rgb.map((v, c) => (v - d.min[c]) / (d.max[c] - d.min[c])) as Rgb;

export function applyCubeFile(cube: ArquivoCube, rgb: Rgb, interpolacao: Interpolacao = 'trilinear'): Rgb {
  const { um, tres } = cube;
  if (um) {
    const m = um.tamanho - 1;
    rgb = normalizar(um, rgb).map((v, c) => {
      const x = lim(v) * m, i = Math.min(m - 1, Math.floor(x)), a = um.dados[i * 3 + c];
      return a + (um.dados[i * 3 + 3 + c] - a) * (x - i);
    }) as Rgb;
  }
  return tres ? applyLut(tres.lut, ...normalizar(tres, rgb), interpolacao) : rgb;
}

/**
 * Inversa da parte 1D de um `.cube`, com as regras do OpenColorIO: trechos que voltam atrás são achatados,
 * e um trecho plano na ponta devolve o valor mais próximo do centro da LUT.
 */
export function invertCube1d(um: NonNullable<ArquivoCube['um']>): (rgb: Rgb) => Rgb {
  const n = um.tamanho;
  const canais = [0, 1, 2].map((c) => {
    const v = Array.from({ length: n }, (_, i) => um.dados[i * 3 + c]);
    const sinal = v[0] < v[n - 1] ? 1 : -1;
    for (let i = 0; i < n; i++) v[i] = i ? Math.max(v[i - 1], v[i] * sinal) : v[i] * sinal;
    let fim = n - 1, inicio = 0;
    while (fim > 0 && v[fim - 1] === v[fim]) fim--;
    while (inicio < fim && v[inicio + 1] === v[inicio]) inicio++;
    return (y: number) => {
      const alvo = Math.min(v[fim], Math.max(v[inicio], y * sinal));
      let a = inicio, b = fim;
      while (b - a > 1) { const meio = (a + b) >> 1; if (v[meio] < alvo) a = meio; else b = meio; }
      const x = (a + (v[b] > v[a] ? (alvo - v[a]) / (v[b] - v[a]) : 0)) / (n - 1);
      return um.min[c] + x * (um.max[c] - um.min[c]);
    };
  });
  return ([r, g, b]) => [canais[0](r), canais[1](g), canais[2](b)];
}
