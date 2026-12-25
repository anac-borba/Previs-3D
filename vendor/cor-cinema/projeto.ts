import type { Cdl } from './cdl.js';

export type Ferramenta = 'caderno' | 'previs' | 'continuidade' | 'analisador' | 'lut';

export interface Plano {
  id: string;
  nome: string;
  camera?: string;
  sensor?: { largura: number; altura: number };
  focal?: number;
  proporcao?: number;
  posicao?: [number, number, number];
  alvo?: [number, number, number];
  rotacao?: [number, number, number];
  lente?: string;
  anamorfico?: number;
  tipo?: string;
  sujeito?: string;
  hfov?: number;
  movimento?: { posicao: [number, number, number]; rotacao: [number, number, number]; focal?: number; duracao: number } | null;
  notas?: string;
  quadro?: string;
  luzes?: Luz[];
  escala?: string;
  descricao?: string;
}

export interface Luz {
  id: string;
  tipo: 'principal' | 'preenchimento' | 'contraluz' | 'janela' | 'pratico';
  angulo: number;
  altura: number;
  distancia: number;
  intensidade: number;
  kelvin: number;
  difusa?: boolean;
}

export interface Referencia {
  id: string;
  plano?: string;
  filme?: string;
  nome: string;
  imagem: string;
  origem: Ferramenta;
}

export interface Analise {
  id: string;
  plano?: string;
  filme?: string;
  nome: string;
  ritmo?: { planos: number; duracaoMedia: number; mediana: number };
  silencio?: number;
  escalas?: Record<string, number>;
  proporcao?: string;
  paleta?: string[];
  luz?: string;
  cortes?: number[];
  faixaDeCor?: string[];
  exposicao?: { media: number; contraste: number; zonas: number[] };
}

export interface Look {
  id: string;
  plano?: string;
  filme?: string;
  nome: string;
  espacoEntrada: string;
  espacoSaida: string;
  cdl?: Cdl;
  referencia?: string;
  intensidade?: number;
}

export interface Diferenca {
  tipo: string;
  x: number;
  y: number;
  largura: number;
  altura: number;
  deltaE?: number;
}

export interface Comparacao {
  id: string;
  plano?: string;
  filme?: string;
  takeA: string;
  takeB: string;
  diferencas: Diferenca[];
  tamanho?: [number, number];
}

export interface Filme {
  id: string;
  titulo: string;
  diretor?: string;
  ano?: number;
  fotografia?: string;
  pais?: string;
  notas?: string;
  tags?: string[];
  capa?: string;
  criadoEm?: string;
}

export interface Projeto {
  formato: 'lumiere';
  versao: 1;
  titulo: string;
  criadoEm: string;
  atualizadoEm: string;
  planos: Plano[];
  referencias: Referencia[];
  analises: Analise[];
  looks: Look[];
  comparacoes: Comparacao[];
  filmes: Filme[];
  extras?: Record<string, unknown>;
}

export type Secao = 'planos' | 'referencias' | 'analises' | 'looks' | 'comparacoes' | 'filmes';
const SECOES: Secao[] = ['planos', 'referencias', 'analises', 'looks', 'comparacoes', 'filmes'];
export const CHAVE_NAVEGADOR = 'lumiere:projeto';
/** Onde fica o texto de um projeto salvo que não pôde ser lido, para não ser apagado pelo próximo. */
export const CHAVE_RECUPERAR = 'lumiere:projeto:recuperar';

export function novoId(prefixo = 'id'): string {
  const aleatorio = globalThis.crypto?.randomUUID?.().slice(0, 8) ?? Math.random().toString(36).slice(2, 10);
  return `${prefixo}-${aleatorio}`;
}

export function createProject(titulo = 'Projeto sem título'): Projeto {
  const agora = new Date().toISOString();
  return { formato: 'lumiere', versao: 1, titulo, criadoEm: agora, atualizadoEm: agora, planos: [], referencias: [], analises: [], looks: [], comparacoes: [], filmes: [] };
}

export function validateProject(obj: unknown): { ok: boolean; erros: string[] } {
  const erros: string[] = [];
  const p = obj as Partial<Projeto> | null;
  if (!p || typeof p !== 'object') return { ok: false, erros: ['O arquivo não é um objeto JSON.'] };
  if (p.formato !== 'lumiere') erros.push('O campo "formato" precisa ser "lumiere".');
  if (p.versao !== 1) erros.push(`Versão ${String(p.versao)} não suportada (esperado 1).`);
  if (typeof p.titulo !== 'string') erros.push('O projeto precisa de um título.');
  for (const s of SECOES) {
    const lista = (p as Record<string, unknown>)[s];
    if (lista === undefined) continue;
    if (!Array.isArray(lista)) { erros.push(`"${s}" precisa ser uma lista.`); continue; }
    const ids = new Set<string>();
    lista.forEach((item, i) => {
      if (typeof item?.id !== 'string') erros.push(`${s}[${i}] não tem id.`);
      else if (ids.has(item.id)) erros.push(`${s}: id repetido "${item.id}".`);
      else ids.add(item.id);
    });
  }
  type Item = { id: string; plano?: string; filme?: string };
  const itens = (s: Secao) => { const l = (p as Record<string, unknown>)[s]; return Array.isArray(l) ? (l as (Item | null)[]).filter((x): x is Item => typeof x?.id === 'string') : []; };
  const planos = new Set(itens('planos').map((x) => x.id));
  const filmes = new Set(itens('filmes').map((x) => x.id));
  for (const s of SECOES.filter((x) => x !== 'planos' && x !== 'filmes'))
    for (const item of itens(s)) {
      if (item.plano && !planos.has(item.plano)) erros.push(`${s} "${item.id}" aponta para um plano que não existe ("${item.plano}").`);
      if (item.filme && !filmes.has(item.filme)) erros.push(`${s} "${item.id}" aponta para um filme que não existe ("${item.filme}").`);
    }
  return { ok: erros.length === 0, erros };
}

export function parseProject(texto: string): Projeto {
  let obj: unknown;
  try { obj = JSON.parse(texto); } catch { throw new Error('O arquivo não é um JSON válido.'); }
  const { ok, erros } = validateProject(obj);
  if (!ok) throw new Error(erros.join(' '));
  const p = obj as Projeto;
  for (const s of SECOES) p[s] = (p[s] ?? []) as never;
  return p;
}

export function serializeProject(p: Projeto): string {
  return JSON.stringify(p, null, 2);
}

export function addToProject<S extends Secao>(p: Projeto, secao: S, item: Projeto[S][number]): Projeto {
  const lista = (p[secao] as { id: string }[]).filter((x) => x.id !== (item as { id: string }).id);
  return { ...p, [secao]: [...lista, item], atualizadoEm: new Date().toISOString() };
}

export function removeFromProject(p: Projeto, secao: Secao, id: string): Projeto {
  return { ...p, [secao]: (p[secao] as { id: string }[]).filter((x) => x.id !== id), atualizadoEm: new Date().toISOString() };
}

function armazenamento(): Storage | null {
  try { return (globalThis as { localStorage?: Storage }).localStorage ?? null; } catch { return null; }
}

export function loadFromBrowser(): Projeto | null {
  const guarda = armazenamento(), t = guarda?.getItem(CHAVE_NAVEGADOR);
  if (!guarda || !t) return null;
  try { return parseProject(t); } catch {
    try { guarda.setItem(CHAVE_RECUPERAR, t); } catch { return null; }
    return null;
  }
}

export function saveToBrowser(p: Projeto): boolean {
  const guarda = armazenamento();
  if (!guarda) return false;
  try { guarda.setItem(CHAVE_NAVEGADOR, serializeProject(p)); return true; } catch { return false; }
}
