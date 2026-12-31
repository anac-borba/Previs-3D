export interface MalhaUsd { nome: string; cor: [number, number, number]; opacidade: number; rugosidade: number; dupla: boolean; pontos: ArrayLike<number>; triangulos: ArrayLike<number> }
export interface GrupoUsd { nome: string; rotulo: string; malhas: MalhaUsd[] }
export interface LuzUsd { nome: string; rotulo: string; posicao: [number, number, number]; alvo: [number, number, number]; kelvin: number; intensidade: number; abertura: number; difusa: boolean }
export interface SolUsd { direcao: [number, number, number]; kelvin: number; intensidade: number }
/** Uma amostra por quadro: posição em metros, pan, tilt e roll em graus, e a focal em milímetros. */
export interface AmostraUsd { posicao: [number, number, number]; rotacao: [number, number, number]; focal: number }
export interface CameraUsd { nome: string; rotulo: string; janela: [number, number]; amostras: AmostraUsd[]; dados: Record<string, string | number> }
export interface CenaUsd { titulo: string; fps: number; grupos: GrupoUsd[]; luzes: LuzUsd[]; sol: SolUsd | null; ambiente?: { cor: [number, number, number]; intensidade: number }; cameras: CameraUsd[] }

const n = (v: number) => (Number.isFinite(v) ? String(+v.toFixed(5)) : '0');
const v3 = (v: ArrayLike<number>) => `(${n(v[0])}, ${n(v[1])}, ${n(v[2])})`;
const texto = (s: string) => `"${s.replace(/[\\"]/g, '\\$&').replace(/[\r\n]+/g, ' ')}"`;

/** O USD só aceita letras sem acento, números e sublinhado, e cada nome uma vez só. O nome de verdade vai junto, para a tela. */
export function nomeador() {
  const usados = new Set<string>();
  return (s: string) => {
    let base = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'item';
    if (/^\d/.test(base)) base = '_' + base;
    let nome = base;
    for (let i = 2; usados.has(nome.toLowerCase()); i++) nome = `${base}_${i}`;
    usados.add(nome.toLowerCase());
    return nome;
  };
}

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** A cor de `#rrggbb` na escala linear que o USD usa. */
export const corLinear = (hex: string): [number, number, number] => [1, 3, 5].map((i) => +linear((parseInt(hex.slice(i, i + 2), 16) || 0) / 255).toFixed(5)) as [number, number, number];

/** A direção para onde a luz aponta, como giro em X e Y. No USD, as luzes apontam para -Z. */
function mirar(de: ArrayLike<number>, para: ArrayLike<number>): [number, number, number] {
  const [x, y, z] = [0, 1, 2].map((i) => para[i] - de[i]);
  return [(Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI, (Math.atan2(-x, -z) * 180) / Math.PI, 0];
}

const RAIO = 0.12;
/** O alcance em metros e a queda dos refletores da página. */
export const ALCANCE = 25, QUEDA = 1.6;
/**
 * A radiância da esfera que dá, no ponto para onde a luz aponta, a mesma claridade que a página mostra.
 * Na página, uma superfície de frente para a luz devolve cor · intensidade · (1 - d / 25)^1,6; no USD, cor · radiância · (raio / d)².
 */
export function radiancia(intensidade: number, distancia: number, raio: number): number {
  const d = Math.max(0.3, distancia);
  return intensidade * Math.max(0, 1 - d / ALCANCE) ** QUEDA * (d / raio) ** 2;
}

/**
 * A cena em USD, em texto. As câmeras vêm em sequência na linha do tempo, cada plano logo depois do anterior,
 * na mesma ordem e com a mesma duração do arquivo .otio.
 */
export function gerarUsda(c: CenaUsd): string {
  const l: string[] = [], linha = (nivel: number, s: string) => l.push('    '.repeat(nivel) + s);
  const quadros = c.cameras.reduce((s, x) => s + x.amostras.length, 0);
  l.push('#usda 1.0', '(', '    defaultPrim = "Cena"', `    doc = ${texto(`${c.titulo} · Previs 3D, Projeto Lumière`)}`, '    metersPerUnit = 1', '    upAxis = "Y"', '    startTimeCode = 1', `    endTimeCode = ${Math.max(1, quadros)}`, `    timeCodesPerSecond = ${c.fps}`, `    framesPerSecond = ${c.fps}`, ')', '');
  linha(0, 'def Xform "Cena" (kind = "assembly")'); linha(0, '{');

  linha(1, 'def Scope "Set"'); linha(1, '{');
  for (const g of c.grupos) {
    linha(2, `def Xform "${g.nome}" (`); linha(3, `displayName = ${texto(g.rotulo)}`); linha(2, ')'); linha(2, '{');
    for (const m of g.malhas) {
      const mat = `/Cena/Set/${g.nome}/${m.nome}_material`;
      linha(3, `def Mesh "${m.nome}" (prepend apiSchemas = ["MaterialBindingAPI"])`); linha(3, '{');
      if (m.dupla) linha(4, 'uniform bool doubleSided = 1');
      linha(4, 'uniform token subdivisionScheme = "none"');
      linha(4, `int[] faceVertexCounts = [${new Array(m.triangulos.length / 3).fill(3).join(', ')}]`);
      linha(4, `int[] faceVertexIndices = [${Array.from(m.triangulos).join(', ')}]`);
      const pontos: string[] = [], min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < m.pontos.length; i += 3) {
        const p = [m.pontos[i], m.pontos[i + 1], m.pontos[i + 2]];
        p.forEach((x, k) => { min[k] = Math.min(min[k], x); max[k] = Math.max(max[k], x); });
        pontos.push(v3(p));
      }
      linha(4, `point3f[] points = [${pontos.join(', ')}]`);
      linha(4, `float3[] extent = [${v3(min)}, ${v3(max)}]`);
      linha(4, `color3f[] primvars:displayColor = [${v3(m.cor)}]`);
      linha(4, `rel material:binding = <${mat}>`);
      linha(3, '}');
      linha(3, `def Material "${m.nome}_material"`); linha(3, '{');
      linha(4, `token outputs:surface.connect = <${mat}/cor.outputs:surface>`);
      linha(4, 'def Shader "cor"'); linha(4, '{');
      linha(5, 'uniform token info:id = "UsdPreviewSurface"');
      linha(5, `color3f inputs:diffuseColor = ${v3(m.cor)}`);
      linha(5, `float inputs:roughness = ${n(m.rugosidade)}`);
      if (m.opacidade < 1) linha(5, `float inputs:opacity = ${n(m.opacidade)}`);
      linha(5, 'token outputs:surface');
      linha(4, '}'); linha(3, '}');
    }
    linha(2, '}');
  }
  linha(1, '}');

  linha(1, 'def Scope "Luzes"'); linha(1, '{');
  for (const x of c.luzes) {
    const raio = x.difusa ? RAIO * 3 : RAIO;
    linha(2, `def SphereLight "${x.nome}" (`); linha(3, 'prepend apiSchemas = ["ShapingAPI"]'); linha(3, `displayName = ${texto(x.rotulo)}`); linha(2, ')'); linha(2, '{');
    linha(3, 'bool inputs:enableColorTemperature = 1');
    linha(3, `float inputs:colorTemperature = ${n(x.kelvin)}`);
    linha(3, `float inputs:intensity = ${n(radiancia(x.intensidade, Math.hypot(...x.posicao.map((v, i) => v - x.alvo[i])), raio))}`);
    linha(3, `float inputs:radius = ${n(raio)}`);
    linha(3, `float inputs:shaping:cone:angle = ${n(x.abertura)}`);
    linha(3, `float inputs:shaping:cone:softness = ${x.difusa ? 0.95 : 0.45}`);
    linha(3, `double3 xformOp:translate = ${v3(x.posicao)}`);
    linha(3, `float3 xformOp:rotateZXY = ${v3(mirar(x.posicao, x.alvo))}`);
    linha(3, 'uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:rotateZXY"]');
    linha(2, '}');
  }
  if (c.sol) {
    linha(2, 'def DistantLight "Sol"'); linha(2, '{');
    linha(3, 'bool inputs:enableColorTemperature = 1');
    linha(3, `float inputs:colorTemperature = ${n(c.sol.kelvin)}`);
    linha(3, `float inputs:intensity = ${n(Math.PI * c.sol.intensidade)}`);
    linha(3, 'float inputs:angle = 0.53');
    linha(3, 'bool inputs:normalize = 1');
    linha(3, `float3 xformOp:rotateZXY = ${v3(mirar(c.sol.direcao, [0, 0, 0]))}`);
    linha(3, 'uniform token[] xformOpOrder = ["xformOp:rotateZXY"]');
    linha(2, '}');
  }
  if (c.ambiente) {
    linha(2, 'def DomeLight "Ambiente"'); linha(2, '{');
    linha(3, `color3f inputs:color = ${v3(c.ambiente.cor)}`);
    linha(3, `float inputs:intensity = ${n(c.ambiente.intensidade)}`);
    linha(2, '}');
  }
  linha(1, '}');

  linha(1, 'def Scope "Cameras"'); linha(1, '{');
  let inicio = 1;
  for (const x of c.cameras) {
    const primeira = x.amostras[0], parada = x.amostras.every((a) => JSON.stringify(a) === JSON.stringify(primeira));
    const valor = (tipo: string, atributo: string, ler: (a: AmostraUsd) => string) => {
      if (parada) return linha(3, `${tipo} ${atributo} = ${ler(primeira)}`);
      linha(3, `${tipo} ${atributo}.timeSamples = {`);
      x.amostras.forEach((a, i) => linha(4, `${inicio + i}: ${ler(a)},`));
      linha(3, '}');
    };
    linha(2, `def Camera "${x.nome}" (`); linha(3, `displayName = ${texto(x.rotulo)}`); linha(3, 'customData = {'); linha(4, 'dictionary lumiere = {');
    linha(5, `int inicio = ${inicio}`); linha(5, `int fim = ${inicio + x.amostras.length - 1}`);
    for (const [k, v] of Object.entries(x.dados)) linha(5, typeof v === 'number' ? `double ${k} = ${n(v)}` : `string ${k} = ${texto(v)}`);
    linha(4, '}'); linha(3, '}'); linha(2, ')'); linha(2, '{');
    // No USD, a focal e a janela são em décimos da unidade da cena. Com a cena em metros, 35 mm viram 0,35.
    valor('float', 'focalLength', (a) => n(a.focal / 100));
    linha(3, `float horizontalAperture = ${n(x.janela[0] / 100)}`);
    linha(3, `float verticalAperture = ${n(x.janela[1] / 100)}`);
    linha(3, 'float2 clippingRange = (0.05, 200)');
    linha(3, 'token projection = "perspective"');
    valor('double3', 'xformOp:translate', (a) => v3(a.posicao));
    valor('float3', 'xformOp:rotateZXY', (a) => v3([a.rotacao[1], a.rotacao[0], a.rotacao[2]]));
    linha(3, 'uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:rotateZXY"]');
    linha(2, '}');
    inicio += x.amostras.length;
  }
  linha(1, '}'); linha(0, '}');
  return l.join('\n') + '\n';
}
