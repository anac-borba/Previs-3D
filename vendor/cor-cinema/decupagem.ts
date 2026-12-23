export interface PlanoParaOrdem { id: string; posicao?: [number, number, number]; alvo?: [number, number, number]; luzes?: unknown[] }

export interface Setup { numero: number; planos: string[] }

function direcao(p: PlanoParaOrdem): number {
  const [px, , pz] = p.posicao ?? [0, 0, 0], [ax, , az] = p.alvo ?? [0, 0, -1];
  return Math.atan2(ax - px, az - pz);
}

export function shootingOrder(planos: PlanoParaOrdem[], op: { distancia?: number; angulo?: number } = {}): Setup[] {
  const dMax = op.distancia ?? 1.5, aMax = ((op.angulo ?? 35) * Math.PI) / 180;
  const grupos: PlanoParaOrdem[][] = [];
  for (const p of planos) {
    const g = grupos.find((gr) => {
      const q = gr[0];
      const [x1, , z1] = p.posicao ?? [0, 0, 0], [x2, , z2] = q.posicao ?? [0, 0, 0];
      let da = Math.abs(direcao(p) - direcao(q));
      if (da > Math.PI) da = 2 * Math.PI - da;
      return Math.hypot(x1 - x2, z1 - z2) <= dMax && da <= aMax && JSON.stringify(p.luzes ?? []) === JSON.stringify(q.luzes ?? []);
    });
    if (g) g.push(p); else grupos.push([p]);
  }
  return grupos.map((g, i) => ({ numero: i + 1, planos: g.map((p) => p.id) }));
}

export function kelvinToRgb(k: number): [number, number, number] {
  const t = Math.max(1000, Math.min(40000, k)) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [r, g, b].map((v) => Math.max(0, Math.min(255, v)) / 255) as [number, number, number];
}
