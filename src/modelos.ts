import * as THREE_ from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buscar } from './guardados';

const THREE: any = THREE_;
const lidos = new Map<string, Promise<any>>();

export const LIMITE_MB = 30;

/** Lê um .glb e o deixa em pé no chão, no centro, com um metro de altura. */
export async function lerModelo(arquivo: Blob): Promise<any> {
  const dados = await arquivo.arrayBuffer();
  const gltf: any = await new Promise((ok, falha) => new GLTFLoader().parse(dados, '', ok, falha));
  const caixa = new THREE.Box3().setFromObject(gltf.scene), tam = caixa.getSize(new THREE.Vector3()), meio = caixa.getCenter(new THREE.Vector3());
  if (!Number.isFinite(tam.y) || Math.max(tam.x, tam.y, tam.z) <= 0) throw new Error('vazio');
  const alto = tam.y || Math.max(tam.x, tam.z), fora = new THREE.Group();
  gltf.scene.position.sub(new THREE.Vector3(meio.x, caixa.min.y, meio.z));
  fora.add(gltf.scene);
  fora.scale.setScalar(1 / alto);
  const raiz = new THREE.Group();
  raiz.add(fora);
  raiz.userData.altura = alto;
  return raiz;
}

export function modelo(id: string): Promise<any> {
  if (!lidos.has(id)) lidos.set(id, buscar(`modelo:${id}`).then((b) => (b ? lerModelo(b) : null)).catch(() => null));
  return lidos.get(id)!;
}
export const esquecer = (id: string) => lidos.delete(id);

/** Cópia para pôr na cena. A geometria é dividida entre as cópias, o material não. */
export function copiar(raiz: any, altura: number): any {
  const c = raiz.clone(true);
  c.scale.setScalar(altura);
  c.traverse((o: any) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.userData = { fixa: true };
    o.material = Array.isArray(o.material) ? o.material[0].clone() : o.material.clone();
  });
  return c;
}
