type V = number[];
const suave = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const passo = (a: V, b: V) => Math.max(0.05, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) + (Math.abs(a[3] - b[3]) + Math.abs(a[4] - b[4])) / 90);

/** Passa por todos os pontos numa curva só, sem parar em cada um. Com dois pontos é uma reta. */
export function interpolarRota(pontos: V[], t: number): V {
  const n = pontos.length - 1;
  if (n < 1) return [...pontos[0]];
  const nos = [0];
  for (let i = 0; i < n; i++) nos.push(nos[i] + passo(pontos[i], pontos[i + 1]));
  const s = suave(t) * nos[n];
  let i = 0;
  while (i < n - 1 && s > nos[i + 1]) i++;
  const h = nos[i + 1] - nos[i], u = (s - nos[i]) / h, a = pontos[i], b = pontos[i + 1];
  const inclinacao = (j: number, k: number) => {
    const de = Math.max(0, j - 1), ate = Math.min(n, j + 1);
    return (pontos[ate][k] - pontos[de][k]) / (nos[ate] - nos[de]);
  };
  const u2 = u * u, u3 = u2 * u;
  return a.map((v, k) => (n === 1 ? v + (b[k] - v) * u : (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * h * inclinacao(i, k) + (-2 * u3 + 3 * u2) * b[k] + (u3 - u2) * h * inclinacao(i + 1, k)));
}

export interface Comodo { largura: number; profundidade: number; altura: number }
export interface Equipamento { tipo: 'tripe' | 'trilho' | 'grua' | 'zoom'; percurso: number; subida: number; trilho: number; velocidade: number; folga: number | null }

/** O que o movimento pede no set. Os pontos são [x, altura, z, ...]; a folga é a menor distância até uma parede. */
export function equipamento(pontos: V[], duracao: number, comodo: Comodo | null): Equipamento {
  const am = Array.from({ length: 61 }, (_, i) => interpolarRota(pontos, i / 60));
  let percurso = 0, chao = 0, maior = 0;
  for (let i = 1; i < am.length; i++) {
    const [x, y, z] = am[i], [a, b, c] = am[i - 1], d = Math.hypot(x - a, y - b, z - c);
    percurso += d; chao += Math.hypot(x - a, z - c); maior = Math.max(maior, d);
  }
  const ys = am.map((p) => p[1]), subida = Math.max(...ys) - Math.min(...ys);
  const tipo = subida > 0.5 ? 'grua' : chao > 0.1 ? 'trilho' : percurso < 0.1 && Math.abs(pontos[0][6] - pontos[pontos.length - 1][6]) > 1 ? 'zoom' : 'tripe';
  const folga = comodo ? Math.min(...am.map(([x, y, z]) => Math.min(comodo.largura / 2 - Math.abs(x), comodo.profundidade / 2 - Math.abs(z), comodo.altura - y))) : null;
  return { tipo, percurso, subida, trilho: tipo === 'trilho' ? Math.ceil(chao + 1) : 0, velocidade: (maior * 60) / Math.max(0.1, duracao), folga };
}
