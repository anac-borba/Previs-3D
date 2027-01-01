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

/** Lê a LUT 1D `.spi1d` da Sony Pictures Imageworks, com um ou três canais. */
export function parseSpi1d(texto: string): ArquivoCube {
  const invalido = (motivo: string) => new Error(`Arquivo .spi1d inválido: ${motivo}.`);
  let de = 0, ate = 1, tamanho = 0, canais = 0, dentro = false, fechou = false;
  const valores: number[] = [];
  for (const bruta of texto.split(/\r?\n/)) {
    const l = bruta.trim();
    if (!l || l[0] === '#') continue;
    if (l === '{') { dentro = true; continue; }
    if (l === '}') { fechou = true; break; }
    const partes = l.split(/\s+/), numeros = (dentro ? partes : partes.slice(1)).map(Number);
    if (!numeros.every(Number.isFinite)) throw invalido(`linha "${l}"`);
    if (dentro) {
      if (numeros.length !== canais) throw invalido(`linha "${l}"`);
      valores.push(...numeros);
    } else if (/^from$/i.test(partes[0]) && numeros.length === 2) [de, ate] = numeros;
    else if (/^length$/i.test(partes[0])) tamanho = numeros[0];
    else if (/^components$/i.test(partes[0])) canais = numeros[0];
    else if (!/^version$/i.test(partes[0])) throw invalido(`linha "${l}"`);
  }
  if (!Number.isInteger(tamanho) || tamanho < 2 || ![1, 2, 3].includes(canais)) throw invalido('Length ou Components ausente ou incorreto');
  if (!fechou || valores.length !== tamanho * canais) throw invalido(`esperava ${tamanho} linhas e encontrou ${Math.floor(valores.length / canais)}`);
  if (de === ate) throw invalido('domínio vazio');
  const dados = new Float32Array(tamanho * 3);
  for (let i = 0; i < tamanho; i++) for (let c = 0; c < 3; c++) dados[i * 3 + c] = canais === 1 ? valores[i] : c < canais ? valores[i * canais + c] : 0;
  return { um: { min: [de, de, de], max: [ate, ate, ate], tamanho, dados } };
}

/** Lê a LUT 3D `.spi3d` da Sony Pictures Imageworks. Cada linha diz a posição e a cor, em qualquer ordem. */
export function parseSpi3d(texto: string): ArquivoCube {
  const invalido = (motivo: string) => new Error(`Arquivo .spi3d inválido: ${motivo}.`);
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && l[0] !== '#');
  if (!/^SPILUT/i.test(linhas[0] ?? '')) throw invalido('falta SPILUT na primeira linha');
  const lados = (linhas[2] ?? '').split(/\s+/).map(Number), n = lados[0];
  if (lados.length !== 3 || lados.some((l) => l !== n) || !Number.isInteger(n) || n < 2 || n > 256) throw invalido('tamanho da LUT ausente ou incorreto');
  if (linhas.length < 3 + n ** 3) throw invalido(`esperava ${n ** 3} cores e encontrou ${Math.max(0, linhas.length - 3)}`);
  const dados = new Float32Array(n ** 3 * 3), vistos = new Uint8Array(n ** 3);
  for (const l of linhas.slice(3, 3 + n ** 3)) {
    const v = l.split(/\s+/).map(Number), [r, g, b] = v;
    if (v.length !== 6 || !v.every(Number.isFinite) || [r, g, b].some((x) => !Number.isInteger(x) || x < 0 || x >= n)) throw invalido(`linha "${l}"`);
    const i = (b * n + g) * n + r;
    if (vistos[i]++) throw invalido(`a posição ${r} ${g} ${b} aparece duas vezes`);
    dados.set(v.slice(3), i * 3);
  }
  return { tres: { min: [0, 0, 0], max: [1, 1, 1], lut: { tamanho: n, dados } } };
}

/** Os seis tetraedros de uma célula: caminhos do canto 000 ao 111, um eixo por vez. */
const CAMINHOS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

/**
 * Inversa exata de uma LUT 3D com interpolação tetraédrica: acha o tetraedro que contém a cor e resolve a posição dentro dele.
 * Uma cor que a LUT nunca produz é aproximada da cor do centro até entrar no que ela alcança.
 */
export function invertCube3d({ min, max, lut }: NonNullable<ArquivoCube['tres']>): (rgb: Rgb) => Rgb {
  const n = lut.tamanho, d = lut.dados, m = n - 1, passo = [3, n * 3, n * n * 3];
  const baixo = [Infinity, Infinity, Infinity], alto = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < d.length; i++) { const c = i % 3; baixo[c] = Math.min(baixo[c], d[i]); alto[c] = Math.max(alto[c], d[i]); }
  const G = Math.min(32, Math.max(2, m)), caixa = (v: number, c: number) => Math.min(G - 1, Math.max(0, Math.floor(((v - baixo[c]) / (alto[c] - baixo[c] || 1)) * G)));
  const grade: number[][] = Array.from({ length: G ** 3 }, () => []);
  const canto = (i: number, k: number) => i + (k & 1 ? passo[0] : 0) + (k & 2 ? passo[1] : 0) + (k & 4 ? passo[2] : 0);
  for (let z = 0; z < m; z++) for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
    const i = ((z * n + y) * n + x) * 3, de = [G, G, G], ate = [-1, -1, -1];
    for (let k = 0; k < 8; k++) for (let c = 0; c < 3; c++) { const q = caixa(d[canto(i, k) + c], c); de[c] = Math.min(de[c], q); ate[c] = Math.max(ate[c], q); }
    for (let r = de[0]; r <= ate[0]; r++) for (let g = de[1]; g <= ate[1]; g++) for (let b = de[2]; b <= ate[2]; b++) grade[(b * G + g) * G + r].push(i);
  }
  const FOLGA = 1e-5;

  const dentro = (p: Rgb): Rgb | null => {
    if (p.some((v, c) => v < baixo[c] - FOLGA || v > alto[c] + FOLGA)) return null;
    for (const i of grade[(caixa(p[2], 2) * G + caixa(p[1], 1)) * G + caixa(p[0], 0)]) for (const [a, b, c] of CAMINHOS) {
      const i1 = i + passo[a], i2 = i1 + passo[b], i3 = i2 + passo[c];
      const ux = d[i1] - d[i], uy = d[i1 + 1] - d[i + 1], uz = d[i1 + 2] - d[i + 2];
      const vx = d[i2] - d[i1], vy = d[i2 + 1] - d[i1 + 1], vz = d[i2 + 2] - d[i1 + 2];
      const wx = d[i3] - d[i2], wy = d[i3 + 1] - d[i2 + 1], wz = d[i3 + 2] - d[i2 + 2];
      const det = ux * (vy * wz - vz * wy) - vx * (uy * wz - uz * wy) + wx * (uy * vz - uz * vy);
      if (Math.abs(det) < 1e-18) continue;
      const px = p[0] - d[i], py = p[1] - d[i + 1], pz = p[2] - d[i + 2];
      const fa = (px * (vy * wz - vz * wy) - vx * (py * wz - pz * wy) + wx * (py * vz - pz * vy)) / det;
      if (fa < -FOLGA || fa > 1 + FOLGA) continue;
      const fb = (ux * (py * wz - pz * wy) - px * (uy * wz - uz * wy) + wx * (uy * pz - uz * py)) / det;
      if (fb < -FOLGA || fb > fa + FOLGA) continue;
      const fc = (ux * (vy * pz - vz * py) - vx * (uy * pz - uz * py) + px * (uy * vz - uz * vy)) / det;
      if (fc < -FOLGA || fc > fb + FOLGA) continue;
      const t = i / 3, base = [t % n, Math.floor(t / n) % n, Math.floor(t / (n * n))];
      base[a] += fa; base[b] += fb; base[c] += fc;
      return base.map((v, k) => min[k] + lim(v / m) * (max[k] - min[k])) as Rgb;
    }
    return null;
  };

  const centro = applyLut({ tamanho: n, dados: d }, 0.5, 0.5, 0.5, 'tetraedrica');
  return (rgb) => {
    const direto = dentro(rgb);
    if (direto) return direto;
    let perto = 0, longe = 1, melhor: Rgb = min.map((v, c) => (v + max[c]) / 2) as Rgb;
    for (let k = 0; k < 24; k++) {
      const t = (perto + longe) / 2, r = dentro(centro.map((v, c) => v + (rgb[c] - v) * t) as Rgb);
      if (r) { perto = t; melhor = r; } else longe = t;
    }
    return melhor;
  };
}
