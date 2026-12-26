import { novoId, type Projeto } from 'cor-cinema';
import { sanear } from './sanear';

const BANCO = 'lumiere', LOJA = 'projetos';
let conexao: Promise<IDBDatabase | null> | null = null;

function abrir(): Promise<IDBDatabase | null> {
  conexao ??= new Promise((ok) => {
    try {
      const pedido = indexedDB.open(BANCO, 1);
      pedido.onupgradeneeded = () => { pedido.result.createObjectStore(LOJA); };
      pedido.onsuccess = () => { pedido.result.onversionchange = () => { pedido.result.close(); conexao = null; }; ok(pedido.result); };
      pedido.onerror = () => ok(null);
      pedido.onblocked = () => ok(null);
    } catch { ok(null); }
  });
  return conexao;
}

export function uidDe(p: Projeto): string {
  const uid = p.extras?.uid;
  return typeof uid === 'string' && /^[\w-]{1,64}$/.test(uid) ? uid : '';
}

export function comUid(p: Projeto, uid = uidDe(p) || novoId('projeto')): Projeto {
  return uidDe(p) === uid ? p : { ...p, extras: { ...(p.extras ?? {}), uid } };
}

export function totalDeItens(p: Projeto): number {
  return p.planos.length + p.referencias.length + p.analises.length + p.looks.length + p.comparacoes.length + (p.filmes?.length ?? 0);
}

export function temConteudo(p: Projeto): boolean {
  return totalDeItens(p) > 0 || !!p.extras?.previs || !['Projeto sem título', 'Untitled project'].includes(p.titulo);
}

export async function arquivar(p: Projeto): Promise<boolean> {
  const uid = uidDe(p), bd = uid ? await abrir() : null;
  if (!bd) return false;
  return new Promise((ok) => {
    try {
      const tx = bd.transaction(LOJA, 'readwrite'), loja = tx.objectStore(LOJA), atual = loja.get(uid);
      atual.onsuccess = () => {
        const salvo = atual.result as Projeto | undefined;
        if (!salvo || salvo.atualizadoEm <= p.atualizadoEm) loja.put(p, uid);
      };
      tx.oncomplete = () => ok(true);
      tx.onerror = tx.onabort = () => ok(false);
    } catch { ok(false); }
  });
}

async function ler<T>(consulta: (loja: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const bd = await abrir();
  if (!bd) return null;
  return new Promise((ok) => {
    try {
      const r = consulta(bd.transaction(LOJA, 'readonly').objectStore(LOJA));
      r.onsuccess = () => ok(r.result ?? null);
      r.onerror = () => ok(null);
    } catch { ok(null); }
  });
}

export async function buscarNaBiblioteca(uid: string): Promise<Projeto | null> {
  const p = await ler<Projeto>((loja) => loja.get(uid));
  return p && sanear(p);
}

export async function listarBiblioteca(): Promise<Projeto[]> {
  const todos = (await ler<Projeto[]>((loja) => loja.getAll())) ?? [];
  return todos.filter(Boolean).map(sanear).sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
}

export async function tirarDaBiblioteca(uid: string): Promise<boolean> {
  const bd = await abrir();
  if (!bd) return false;
  return new Promise((ok) => {
    const tx = bd.transaction(LOJA, 'readwrite');
    tx.objectStore(LOJA).delete(uid);
    tx.oncomplete = () => ok(true);
    tx.onerror = tx.onabort = () => ok(false);
  });
}

export async function prepararImportado(p: Projeto): Promise<Projeto> {
  const uid = uidDe(p), salvo = uid ? await buscarNaBiblioteca(uid) : null;
  return !uid || (salvo && salvo.atualizadoEm !== p.atualizadoEm) ? comUid(p, novoId('projeto')) : p;
}
