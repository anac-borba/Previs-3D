export type Funcao = 'principal' | 'preenchimento' | 'contraluz' | 'janela' | 'pratico';

export interface DefLuz { funcao: Funcao; angulo: number; altura: number; distancia: number; intensidade: number; kelvin: number; abertura: number; difusa?: boolean }

export const ESQUEMAS: Record<string, DefLuz[]> = {
  tresPontos: [
    { funcao: 'principal', angulo: 45, altura: 2.3, distancia: 2.2, intensidade: 3, kelvin: 3200, abertura: 40 },
    { funcao: 'preenchimento', angulo: -40, altura: 1.7, distancia: 2.6, intensidade: 0.9, kelvin: 3200, abertura: 60, difusa: true },
    { funcao: 'contraluz', angulo: 160, altura: 2.8, distancia: 2.2, intensidade: 2, kelvin: 3200, abertura: 35 },
  ],
  rembrandt: [
    { funcao: 'principal', angulo: 50, altura: 2.6, distancia: 2, intensidade: 3.2, kelvin: 3200, abertura: 35 },
    { funcao: 'preenchimento', angulo: -25, altura: 1.6, distancia: 3, intensidade: 0.4, kelvin: 3200, abertura: 60, difusa: true },
  ],
  janela: [
    { funcao: 'janela', angulo: 85, altura: 2, distancia: 2, intensidade: 4, kelvin: 5600, abertura: 70, difusa: true },
  ],
  pratico: [
    { funcao: 'pratico', angulo: 60, altura: 1, distancia: 1.2, intensidade: 0.9, kelvin: 2700, abertura: 70, difusa: true },
    { funcao: 'contraluz', angulo: 170, altura: 2.5, distancia: 2.5, intensidade: 1.2, kelvin: 4300, abertura: 35 },
  ],
};

export interface Ponto { x: number; z: number }
export interface LuzNoSet { funcao?: Funcao; x: number; z: number; altura: number; intensidade: number; kelvin: number; difusa?: boolean }

export function posicionar(def: DefLuz, sujeito: Ponto, camera: Ponto): { x: number; z: number } {
  const base = Math.atan2(camera.x - sujeito.x, camera.z - sujeito.z);
  const a = base + (def.angulo * Math.PI) / 180;
  return { x: +(sujeito.x + Math.sin(a) * def.distancia).toFixed(2), z: +(sujeito.z + Math.cos(a) * def.distancia).toFixed(2) };
}

export function iluminancia(luz: LuzNoSet, rosto: { x: number; y: number; z: number }, camera: Ponto): number {
  const dx = luz.x - rosto.x, dy = luz.altura - rosto.y, dz = luz.z - rosto.z;
  const d = Math.hypot(dx, dy, dz);
  if (d < 0.05) return 0;
  const nx = camera.x - rosto.x, nz = camera.z - rosto.z, nl = Math.hypot(nx, nz) || 1;
  const cos = (dx * nx + dz * nz) / (d * nl);
  return (luz.intensidade * Math.max(0, cos)) / (d * d);
}

export function razaoDeContraste(luzes: LuzNoSet[], rosto: { x: number; y: number; z: number }, camera: Ponto): { razao: number; stops: number } | null {
  const e = luzes.map((l) => iluminancia(l, rosto, camera)).filter((v) => v > 0).sort((a, b) => b - a);
  if (!e.length) return null;
  const principal = e[0], resto = e.slice(1).reduce((a, b) => a + b, 0);
  if (resto <= principal * 0.01) return { razao: Infinity, stops: Infinity };
  const razao = (principal + resto) / resto;
  return { razao, stops: Math.log2(razao) };
}

export interface ItemDiagrama { tipo: 'ator' | 'objeto' | 'luz'; nome: string; x: number; z: number; rot: number; largura?: number; profundidade?: number; cor?: string; kelvin?: number; intensidade?: number; funcao?: string; corLuz?: string; abertura?: number; mira?: [number, number, number] }

export interface MaisDiagrama { comodo?: { largura: number; profundidade: number }; planos?: { n: number; x: number; z: number; pan: number }[]; rota?: [number, number][]; andam?: { de: [number, number]; para: [number, number] }[] }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export function diagramaSvg(itens: ItemDiagrama[], camera: { x: number; z: number; pan: number; hfov: number; rotulo: string }, titulo: string, rotuloLuz: (i: ItemDiagrama) => string, mais: MaisDiagrama = {}): string {
  const { comodo, planos = [], rota = [], andam = [] } = mais, cl = comodo ? comodo.largura / 2 : 0, cp = comodo ? comodo.profundidade / 2 : 0;
  const pontos = [...planos.map((p) => [p.x, p.z]), ...rota, ...andam.map((a) => a.para), ...(comodo ? [[-cl, -cp], [cl, cp]] : [])];
  const xs = [camera.x, ...itens.map((i) => i.x), ...pontos.map((p) => p[0])], zs = [camera.z, ...itens.map((i) => i.z), ...pontos.map((p) => p[1])];
  const m = 1.5, x0 = Math.min(...xs) - m, x1 = Math.max(...xs) + m, z0 = Math.min(...zs) - m, z1 = Math.max(...zs) + m;
  const W = 900, H = 640, topo = 56, e = Math.min(W / (x1 - x0), (H - topo - 30) / (z1 - z0));
  const px = (x: number) => ((x - x0) * e + (W - (x1 - x0) * e) / 2).toFixed(1);
  const pz = (z: number) => ((z - z0) * e + topo).toFixed(1);
  const partes: string[] = [];
  for (let g = Math.ceil(x0); g <= x1; g++) partes.push(`<line x1="${px(g)}" y1="${pz(z0)}" x2="${px(g)}" y2="${pz(z1)}" class="grade"/>`);
  for (let g = Math.ceil(z0); g <= z1; g++) partes.push(`<line x1="${px(x0)}" y1="${pz(g)}" x2="${px(x1)}" y2="${pz(g)}" class="grade"/>`);
  if (comodo) {
    partes.push(`<rect x="${px(-cl)}" y="${pz(-cp)}" width="${(cl * 2 * e).toFixed(1)}" height="${(cp * 2 * e).toFixed(1)}" fill="none" stroke="#222" stroke-width="4"/>`);
    partes.push(`<text x="${px(0)}" y="${(+pz(-cp) - 10).toFixed(1)}" class="rot">${comodo.largura.toFixed(2)} m</text><text transform="translate(${(+px(-cl) - 10).toFixed(1)} ${pz(0)}) rotate(-90)" class="rot">${comodo.profundidade.toFixed(2)} m</text>`);
  }
  if (rota.length) partes.push(`<polyline points="${rota.map(([x, z]) => `${px(x)},${pz(z)}`).join(' ')}" class="rota"/>`);
  for (const a of andam) partes.push(`<line x1="${px(a.de[0])}" y1="${pz(a.de[1])}" x2="${px(a.para[0])}" y2="${pz(a.para[1])}" class="rota"/><circle cx="${px(a.para[0])}" cy="${pz(a.para[1])}" r="5" fill="none" stroke="#222"/>`);
  for (const c of planos) partes.push(`<g transform="translate(${px(c.x)} ${pz(c.z)})"><path d="M0 0 L-7 -14 L7 -14 Z" transform="rotate(${-c.pan})" fill="#222" opacity=".45"/><text y="16" class="rot pequeno">${c.n}</text></g>`);
  const p = (camera.pan * Math.PI) / 180, h = (camera.hfov * Math.PI) / 360, alc = 5;
  const raio = (ang: number) => [camera.x - Math.sin(ang) * alc, camera.z - Math.cos(ang) * alc];
  const [ax, az] = raio(p + h), [bx, bz] = raio(p - h);
  partes.push(`<path d="M${px(camera.x)} ${pz(camera.z)} L${px(ax)} ${pz(az)} L${px(bx)} ${pz(bz)} Z" class="campo"/>`);
  for (const i of itens.filter((x) => x.tipo === 'luz')) {
    const alvo = i.mira ?? [i.x - Math.sin((i.rot * Math.PI) / 180) * 3, 0, i.z - Math.cos((i.rot * Math.PI) / 180) * 3];
    const ang = Math.atan2(alvo[0] - i.x, alvo[2] - i.z), ab = ((i.abertura ?? 40) * Math.PI) / 360, r = 1.4;
    const c1 = [i.x + Math.sin(ang - ab) * r, i.z + Math.cos(ang - ab) * r], c2 = [i.x + Math.sin(ang + ab) * r, i.z + Math.cos(ang + ab) * r];
    partes.push(`<path d="M${px(i.x)} ${pz(i.z)} L${px(c1[0])} ${pz(c1[1])} L${px(c2[0])} ${pz(c2[1])} Z" fill="${i.corLuz}" opacity=".22"/>`);
    partes.push(`<circle cx="${px(i.x)}" cy="${pz(i.z)}" r="9" fill="${i.corLuz}" stroke="#222" stroke-width="1.5"/>`);
    partes.push(`<text x="${px(i.x)}" y="${(+pz(i.z) - 16).toFixed(1)}" class="rot">${esc(rotuloLuz(i))}</text>`);
  }
  for (const i of itens.filter((x) => x.tipo === 'objeto')) {
    const w = (i.largura ?? 1) * e, d = (i.profundidade ?? 1) * e;
    partes.push(`<rect x="${(+px(i.x) - w / 2).toFixed(1)}" y="${(+pz(i.z) - d / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${d.toFixed(1)}" fill="${esc(i.cor ?? '')}" opacity=".7" transform="rotate(${-i.rot} ${px(i.x)} ${pz(i.z)})"/>`);
    partes.push(`<text x="${px(i.x)}" y="${pz(i.z)}" class="rot pequeno">${esc(i.nome)}</text>`);
  }
  for (const i of itens.filter((x) => x.tipo === 'ator')) {
    const a = (i.rot * Math.PI) / 180, nx = i.x - Math.sin(a) * 0.32, nz = i.z - Math.cos(a) * 0.32;
    partes.push(`<circle cx="${px(i.x)}" cy="${pz(i.z)}" r="${(0.22 * e).toFixed(1)}" fill="${esc(i.cor ?? '')}" stroke="#222" stroke-width="1.5"/><line x1="${px(i.x)}" y1="${pz(i.z)}" x2="${px(nx)}" y2="${pz(nz)}" stroke="#222" stroke-width="2"/>`);
    partes.push(`<text x="${px(i.x)}" y="${(+pz(i.z) + 0.22 * e + 16).toFixed(1)}" class="rot">${esc(i.nome)}</text>`);
  }
  partes.push(`<g transform="translate(${px(camera.x)} ${pz(camera.z)}) rotate(${-camera.pan})"><rect x="-11" y="-8" width="22" height="16" rx="2" fill="#222"/><path d="M-6 -8 L6 -8 L9 -15 L-9 -15 Z" fill="#222"/></g>`);
  partes.push(`<text x="${px(camera.x)}" y="${(+pz(camera.z) + 26).toFixed(1)}" class="rot">${esc(camera.rotulo)}</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Inter, Helvetica, Arial, sans-serif">
<style>.grade{stroke:#e4e1da;stroke-width:1}.campo{fill:#7a8fb8;opacity:.18;stroke:#7a8fb8;stroke-width:1}.rot{font-size:12px;fill:#222;text-anchor:middle}.pequeno{font-size:10px}.rota{fill:none;stroke:#222;stroke-width:1.5;stroke-dasharray:6 4}</style>
<rect width="${W}" height="${H}" fill="#fbfaf7"/><text x="24" y="34" font-size="20" fill="#222">${esc(titulo)}</text><text x="${W - 24}" y="34" font-size="11" fill="#777" text-anchor="end">1 m</text><line x1="${W - 24 - e}" y1="42" x2="${W - 24}" y2="42" stroke="#777" stroke-width="2"/>
${partes.join('\n')}
</svg>`;
}
