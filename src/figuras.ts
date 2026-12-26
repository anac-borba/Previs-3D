import * as THREE_ from 'three';
const THREE: any = THREE_;

export type PoseAtor = 'pe' | 'sentado' | 'andando';
export type Corpo = 'feminino' | 'masculino';
export type Forma = 'caixa' | 'mesa' | 'mesaPosta' | 'cadeira' | 'luminaria' | 'cilindro' | 'esfera';
export const POSES: PoseAtor[] = ['pe', 'sentado', 'andando'];
export const CORPOS: Corpo[] = ['feminino', 'masculino'];
export const FORMAS: Forma[] = ['caixa', 'mesa', 'mesaPosta', 'cadeira', 'luminaria', 'cilindro', 'esfera'];

interface Modelo { topo: number; partes: Record<string, any> }
const modelos: Record<string, Modelo> = {};
const CORES: Record<string, number> = { calca: 0x2b2f36, sapato: 0x171718, cabelo: 0x1c1512, cabelo2: 0x1c1512, olho: 0xc4beb7, iris: 0x1d1613 };
export const PELE: Record<Corpo, string> = { feminino: '#b07d63', masculino: '#9a6c52' };

export async function carregarAtores(endereco: string): Promise<void> {
  const buf = await (await fetch(endereco)).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true), base = 4 + n;
  const cab = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Record<string, { topo: number; partes: Record<string, [number, number, number, number]> }>;
  for (const [nome, m] of Object.entries(cab)) {
    const partes: Record<string, any> = {};
    for (const [parte, [pv, nv, pf, nf]] of Object.entries(m.partes)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(buf, base + pv, nv), (v) => v / 20000), 3));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, base + pf, nf), 1));
      g.computeVertexNormals();
      partes[parte] = g;
    }
    modelos[nome] = { topo: m.topo, partes };
  }
}

export const corpoDe = (i: { corpo?: Corpo; altura: number }): Corpo => (CORPOS.includes(i.corpo!) ? i.corpo! : i.altura >= 1.74 ? 'masculino' : 'feminino');
export const poseDe = (i: { pose?: PoseAtor }): PoseAtor => (POSES.includes(i.pose!) ? i.pose! : 'pe');
export const alturaDaCabeca = (i: { pose?: PoseAtor; altura: number }) => i.altura * (poseDe(i) === 'sentado' ? 0.778 : 1);

const malha = (g: any, material: any) => { const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true; return m; };
const materia = (cor: any, roughness = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color: cor, roughness, ...extra });

export function criarAtor(i: { corpo?: Corpo; pose?: PoseAtor; altura: number; cor?: string; pele?: string }): any {
  const g = new THREE.Group(), corpo = corpoDe(i), modelo = modelos[`${corpo}-${poseDe(i)}`];
  if (!modelo) return g;
  for (const [parte, geo] of Object.entries(modelo.partes)) {
    const cor = parte === 'camisa' ? i.cor : parte === 'pele' ? i.pele ?? PELE[corpo] : CORES[parte];
    const m = malha(geo, materia(cor, parte === 'pele' ? 0.6 : 0.85, { side: THREE.DoubleSide }));
    m.userData.fixa = true;
    g.add(m);
  }
  g.scale.setScalar(i.altura / (poseDe(i) === 'sentado' ? 1 : modelo.topo));
  return g;
}

export function criarObjeto(i: { forma?: Forma; largura?: number; altura: number; profundidade?: number; cor?: string }): any {
  const g = new THREE.Group(), l = i.largura ?? 1, a = i.altura, p = i.profundidade ?? 1, m = materia(i.cor, 0.6);
  const caixa = (w: number, h: number, d: number, x: number, y: number, z: number, mat = m) => { const o = malha(new THREE.BoxGeometry(w, h, d), mat); o.position.set(x, y, z); g.add(o); };
  const pes = (e: number, topo: number) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => caixa(e, topo, e, x * (l / 2 - e), topo / 2, z * (p / 2 - e)));
  const forma = i.forma ?? 'caixa';
  if (forma === 'mesa' || forma === 'mesaPosta') {
    caixa(l, 0.05, p, 0, a - 0.025, 0);
    pes(0.06, a - 0.05);
    if (forma === 'mesaPosta') {
      const louca = materia(0xe4e0d8, 0.35), vidro = materia(0xcfd6d6, 0.1, { transparent: true, opacity: 0.45, side: THREE.DoubleSide });
      const perfil = [[0.03, 0], [0.03, 0.004], [0.004, 0.008], [0.004, 0.08], [0.03, 0.1], [0.036, 0.14], [0.03, 0.18]].map(([x, y]) => new THREE.Vector2(x, y));
      [-1, 1].forEach((s) => {
        const prato = malha(new THREE.CylinderGeometry(0.12, 0.08, 0.018, 40), louca); prato.position.set(s * (l / 2 - 0.3), a + 0.009, 0); g.add(prato);
        const taca = malha(new THREE.LatheGeometry(perfil, 28), vidro); taca.castShadow = false; taca.position.set(s * (l / 2 - 0.43), a, -p * 0.22); g.add(taca);
      });
    }
  } else if (forma === 'cadeira') {
    const assento = a * 0.485;
    caixa(l, 0.045, p, 0, assento, 0);
    pes(0.035, assento);
    caixa(l, a - assento, 0.035, 0, assento + (a - assento) / 2, p / 2 - 0.018);
  } else if (forma === 'luminaria') {
    const cupula = malha(new THREE.ConeGeometry(l / 2, l * 0.42, 40, 1, true), materia(i.cor, 0.7, { side: THREE.DoubleSide })); cupula.position.y = a; cupula.castShadow = false; g.add(cupula);
    const fio = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 3, 6), materia(0x111111)); fio.position.y = a + 1.5 + l * 0.2; g.add(fio);
    const lampada = new THREE.Mesh(new THREE.SphereGeometry(l * 0.12, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffe3bd })); lampada.position.y = a - l * 0.1; g.add(lampada);
  } else if (forma === 'cilindro') {
    const raio = p / 2, tubo = malha(new THREE.CylinderGeometry(raio, raio, l, 48), materia(i.cor, 0.35)); tubo.rotation.z = Math.PI / 2; tubo.position.y = a - raio; g.add(tubo);
    [-0.36, -0.12, 0.12, 0.36].forEach((k) => { const aro = malha(new THREE.CylinderGeometry(raio * 1.08, raio * 1.08, l * 0.035, 48), materia(0x9a9a98, 0.3)); aro.rotation.z = Math.PI / 2; aro.position.set(k * l, a - raio, 0); g.add(aro); });
    if (a > p + 0.1) { caixa(l * 1.06, 0.05, p * 1.2, 0, a - p - 0.025, 0, materia(0x3a3a3a)); pes(0.05, a - p - 0.05); }
  } else if (forma === 'esfera') {
    const bola = malha(new THREE.SphereGeometry(l / 2, 40, 28), materia(i.cor, 0.35)); bola.position.y = a; g.add(bola);
    const haste = new THREE.Mesh(new THREE.CylinderGeometry(l * 0.07, l * 0.07, 3, 16), materia(i.cor, 0.5)); haste.position.y = a + 1.5 + l * 0.45; g.add(haste);
  } else caixa(l, a, p, 0, a / 2, 0);
  return g;
}
