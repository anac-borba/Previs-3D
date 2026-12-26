import { novoId, parseProject, type Projeto } from 'cor-cinema';

type Obj = Record<string, unknown>;
type Regra = (v: unknown) => unknown;

const ehObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const texto: Regra = (v) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : undefined);
const numero: Regra = (v) => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};
const booleano: Regra = (v) => (typeof v === 'boolean' ? v : undefined);
const lista = (r: Regra): Regra => (v) => (Array.isArray(v) ? v.map(r).filter((x) => x !== undefined) : undefined);
const fixa = (r: Regra, n: number): Regra => (v) => {
  const l = lista(r)(v) as unknown[] | undefined;
  return l?.length === n ? l : undefined;
};
const mapa = (r: Regra): Regra => (v) => (ehObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r(x)]).filter(([, x]) => x !== undefined)) : undefined);
const objeto = (obrigatorios: Record<string, Regra>, opcionais: Record<string, Regra> = {}): Regra => (v) => {
  if (!ehObj(v)) return undefined;
  const o = campos(v, { ...obrigatorios, ...opcionais });
  return Object.keys(obrigatorios).every((k) => o[k] !== undefined) ? o : undefined;
};

function campos(v: Obj, regras: Record<string, Regra>): Obj {
  const o: Obj = { ...v };
  for (const [k, regra] of Object.entries(regras)) {
    const x = o[k] === null ? undefined : regra(o[k]);
    if (x === undefined) delete o[k]; else o[k] = x;
  }
  return o;
}

const trio = fixa(numero, 3);
const REGRAS: Record<string, { padrao: Obj; regras: Record<string, Regra> }> = {
  planos: {
    padrao: { nome: 'Sem nome' },
    regras: {
      nome: texto, camera: texto, lente: texto, tipo: texto, sujeito: texto, notas: texto, quadro: texto, escala: texto, descricao: texto,
      focal: numero, proporcao: numero, anamorfico: numero, hfov: numero, posicao: trio, alvo: trio, rotacao: trio,
      sensor: objeto({ largura: numero, altura: numero }),
      movimento: objeto({ posicao: trio, rotacao: trio, duracao: numero }, { focal: numero }),
      luzes: lista(objeto({ id: texto, tipo: texto, angulo: numero, altura: numero, distancia: numero, intensidade: numero, kelvin: numero }, { difusa: booleano })),
    },
  },
  referencias: { padrao: { nome: 'Sem nome', imagem: '', origem: 'caderno' }, regras: { nome: texto, imagem: texto, origem: texto } },
  analises: {
    padrao: { nome: 'Sem nome' },
    regras: {
      nome: texto, proporcao: texto, luz: texto, silencio: numero, paleta: lista(texto), faixaDeCor: lista(texto), cortes: lista(numero), escalas: mapa(numero),
      ritmo: objeto({ planos: numero, duracaoMedia: numero, mediana: numero }), exposicao: objeto({ media: numero, contraste: numero, zonas: lista(numero) }),
    },
  },
  looks: {
    padrao: { nome: 'Sem nome' },
    regras: { nome: texto, espacoEntrada: texto, espacoSaida: texto, referencia: texto, intensidade: numero, cdl: objeto({ slope: trio, offset: trio, power: trio, saturacao: numero }) },
  },
  comparacoes: {
    padrao: { takeA: '', takeB: '', diferencas: [] },
    regras: { takeA: texto, takeB: texto, tamanho: fixa(numero, 2), diferencas: lista(objeto({ tipo: texto, x: numero, y: numero, largura: numero, altura: numero }, { deltaE: numero })) },
  },
  filmes: { padrao: { titulo: 'Sem título' }, regras: { titulo: texto, diretor: texto, ano: numero, fotografia: texto, pais: texto, notas: texto, capa: texto, criadoEm: texto, tags: lista(texto) } },
};

/** Conserta o que dá em vez de recusar o projeto inteiro: tira itens vazios, troca ids repetidos, descarta campos de tipo errado e ligações para o que não existe mais. */
export function sanear(p: Projeto): Projeto {
  const agora = new Date().toISOString();
  const o = campos(p as unknown as Obj, { titulo: texto, criadoEm: texto, atualizadoEm: texto, extras: (v) => (ehObj(v) ? v : undefined) });
  o.titulo ??= 'Projeto sem título';
  o.criadoEm ??= o.atualizadoEm ?? agora;
  o.atualizadoEm ??= agora;
  for (const [secao, { padrao, regras }] of Object.entries(REGRAS)) {
    const vistos = new Set<string>();
    o[secao] = (Array.isArray(o[secao]) ? (o[secao] as unknown[]) : []).filter(ehObj).map((item) => {
      const x = { ...padrao, ...campos(item, { id: texto, plano: texto, filme: texto, ...regras }) } as Obj & { id: string };
      if (!x.id || vistos.has(x.id)) x.id = novoId(secao);
      vistos.add(x.id);
      return x;
    });
  }
  const s = o as unknown as Projeto, planos = new Set(s.planos.map((x) => x.id)), filmes = new Set(s.filmes.map((x) => x.id));
  for (const item of [...s.referencias, ...s.analises, ...s.looks, ...s.comparacoes]) {
    if (item.plano !== undefined && !planos.has(item.plano)) delete item.plano;
    if (item.filme !== undefined && !filmes.has(item.filme)) delete item.filme;
  }
  return s;
}

/** Lê um arquivo .lumiere. Só recusa o que não é um projeto; `consertado` avisa que algo precisou ser arrumado. */
export function lerProjeto(conteudo: string): { projeto: Projeto; consertado: boolean } {
  let bruto: unknown;
  try { bruto = JSON.parse(conteudo); } catch { return { projeto: parseProject(conteudo), consertado: false }; }
  if (!ehObj(bruto) || bruto.formato !== 'lumiere' || bruto.versao !== 1) return { projeto: parseProject(conteudo), consertado: false };
  const projeto = sanear(bruto as unknown as Projeto);
  const completo = { ...Object.fromEntries(Object.keys(REGRAS).map((k) => [k, []])), ...bruto };
  return { projeto, consertado: !igual(completo, projeto) };
}

function igual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => igual(x, b[i]));
  if (!ehObj(a) || !ehObj(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => igual(a[k] ?? undefined, b[k] ?? undefined));
}
