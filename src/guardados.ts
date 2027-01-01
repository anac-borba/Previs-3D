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

/** Arquivos grandes demais para o projeto: objetos 3D e o som do Animatic. Ficam só neste navegador. */
export const guardar = (chave: string, dados: Blob) => usar<void>('readwrite', (c) => c.put(dados, chave));
export const buscar = (chave: string) => usar<Blob | undefined>('readonly', (c) => c.get(chave)).catch(() => undefined);
export const apagar = (chave: string) => usar<void>('readwrite', (c) => c.delete(chave)).catch(() => undefined);
