export interface Quadro { largura: number; altura: number; cinza: Float32Array }

export function toGray(rgba: Uint8ClampedArray, largura: number, altura: number): Quadro {
  const cinza = new Float32Array(largura * altura);
  for (let i = 0, p = 0; p < cinza.length; i += 4, p++) cinza[p] = (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) / 255;
  return { largura, altura, cinza };
}

export interface Rastro { x: number; y: number; confianca: number }

function ncc(a: Quadro, ax: number, ay: number, b: Quadro, bx: number, by: number, r: number, mediaA: number, desvioA: number): number {
  let sb = 0, sb2 = 0, sab = 0, n = 0;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const va = a.cinza[(ay + dy) * a.largura + ax + dx], vb = b.cinza[(by + dy) * b.largura + bx + dx];
    sb += vb; sb2 += vb * vb; sab += va * vb; n++;
  }
  const mediaB = sb / n, desvioB = Math.sqrt(Math.max(1e-12, sb2 / n - mediaB * mediaB));
  return (sab / n - mediaA * mediaB) / (desvioA * desvioB);
}

export function trackPoint(a: Quadro, b: Quadro, x: number, y: number, op: { janela?: number; busca?: number } = {}): Rastro {
  const r = op.janela ?? 8, s = op.busca ?? 24;
  const ax = Math.round(x), ay = Math.round(y);
  const dentro = (px: number, py: number, q: Quadro) => px - r >= 0 && py - r >= 0 && px + r < q.largura && py + r < q.altura;
  if (!dentro(ax, ay, a)) return { x, y, confianca: 0 };
  let sa = 0, sa2 = 0, n = 0;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const v = a.cinza[(ay + dy) * a.largura + ax + dx]; sa += v; sa2 += v * v; n++; }
  const mediaA = sa / n, desvioA = Math.sqrt(Math.max(1e-12, sa2 / n - mediaA * mediaA));
  if (desvioA < 0.01) return { x, y, confianca: 0 };
  let melhor = -2, bx = ax, by = ay;
  const mapa = new Map<number, number>();
  for (let dy = -s; dy <= s; dy++) for (let dx = -s; dx <= s; dx++) {
    const px = ax + dx, py = ay + dy;
    if (!dentro(px, py, b)) continue;
    const v = ncc(a, ax, ay, b, px, py, r, mediaA, desvioA);
    mapa.set(py * b.largura + px, v);
    if (v > melhor) { melhor = v; bx = px; by = py; }
  }
  const val = (px: number, py: number) => mapa.get(py * b.largura + px);
  const sub = (m: number | undefined, c: number, p: number | undefined) => (m === undefined || p === undefined ? 0 : Math.max(-0.5, Math.min(0.5, (m - p) / (2 * (m - 2 * c + p) || 1))));
  return { x: bx + sub(val(bx - 1, by), melhor, val(bx + 1, by)), y: by + sub(val(bx, by - 1), melhor, val(bx, by + 1)), confianca: Math.max(0, melhor) };
}

export interface OpcoesChroma { cor?: [number, number, number]; tolerancia?: number; suavidade?: number; derramamento?: number }

export function chromaKey(r: number, g: number, b: number, op: OpcoesChroma = {}): { alfa: number; rgb: [number, number, number] } {
  const [kr, kg, kb] = op.cor ?? [0, 1, 0];
  const tol = op.tolerancia ?? 0.25, suave = op.suavidade ?? 0.2, spill = op.derramamento ?? 0.8;
  const verde = kg >= kb;
  const forca = verde ? g - Math.max(r, b) : b - Math.max(r, g);
  const ref = Math.max(0.05, verde ? kg - Math.max(kr, kb) : kb - Math.max(kr, kg));
  const t = forca / ref;
  const alfa = 1 - Math.max(0, Math.min(1, (t - tol) / Math.max(1e-6, suave)));
  let rgb: [number, number, number] = [r, g, b];
  if (spill > 0 && forca > 0) rgb = verde ? [r, g - forca * spill, b] : [r, g, b - forca * spill];
  return { alfa, rgb };
}
