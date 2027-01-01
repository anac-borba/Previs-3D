const BANCO = 'lumiere-previs', CAIXA = 'arquivos';

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, falha) => {
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(CAIXA);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  });
}
async function usar<T>(modo: IDBTransactionMode, fazer: (c: IDBObjectStore) => IDBRequest): Promise<T> {
  const banco = await abrir();
  try {
    return await new Promise<T>((ok, falha) => {
      const tr = banco.transaction(CAIXA, modo), r = fazer(tr.objectStore(CAIXA));
      tr.oncomplete = () => ok(r.result as T);
      tr.onerror = tr.onabort = () => falha(tr.error);
    });
  } finally { banco.close(); }
}

const nestaVisita = new Map<string, Blob>();

/**
 * Arquivos grandes demais para o projeto: objetos 3D e o som do Animatic. Ficam só neste navegador.
 * Vão como bytes, porque o Safari em janela privada não guarda Blob. Se nem isso der, valem até fechar a página.
 */
export async function guardar(chave: string, dados: Blob) {
  nestaVisita.set(chave, dados);
  const bytes = await dados.arrayBuffer();
  await usar<void>('readwrite', (c) => c.put(bytes, chave));
}
export async function buscar(chave: string): Promise<Blob | undefined> {
  const aqui = nestaVisita.get(chave);
  if (aqui) return aqui;
  const v = await usar<ArrayBuffer | Blob | undefined>('readonly', (c) => c.get(chave)).catch(() => undefined);
  return v && new Blob([v]);
}
export async function apagar(chave: string) {
  nestaVisita.delete(chave);
  await usar<void>('readwrite', (c) => c.delete(chave)).catch(() => undefined);
}
