import * as THREE_ from 'three';
const THREE: any = THREE_;
const rad = (g: number) => (g * Math.PI) / 180, grau = (r: number) => (r * 180) / Math.PI;

/** Para onde a câmera traseira do celular aponta, em panorâmica, inclinação e rolagem. */
export function orientacao(alfa: number, beta: number, gama: number, tela = 0): { pan: number; tilt: number; roll: number } {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(beta), rad(alfa), -rad(gama), 'YXZ'));
  q.multiply(new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -rad(tela)));
  const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
  return { pan: grau(e.y), tilt: grau(e.x), roll: grau(e.z) };
}

export const volta = (g: number) => ((((g + 180) % 360) + 360) % 360) - 180;

export const temSensor = () => 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches;

/** Liga o celular como visor. Devolve a função que desliga, ou null quando o aparelho não deixa. */
export async function ligarVisor(pan: number, mover: (p: { pan: number; tilt: number; roll: number }) => void): Promise<(() => void) | null> {
  const E = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
  if (E.requestPermission && (await E.requestPermission().catch(() => 'denied')) !== 'granted') return null;
  let desvio: number | null = null;
  return new Promise((ok) => {
    const ouvir = (e: DeviceOrientationEvent) => {
      if (e.alpha === null || e.beta === null || e.gamma === null) return;
      const o = orientacao(e.alpha, e.beta, e.gamma, screen.orientation?.angle ?? 0);
      if (desvio === null) { desvio = pan - o.pan; clearTimeout(espera); ok(desligar); }
      mover({ pan: Math.round(volta(o.pan + desvio)), tilt: Math.round(Math.max(-60, Math.min(60, o.tilt))), roll: Math.round(Math.max(-30, Math.min(30, o.roll))) });
    };
    const desligar = () => removeEventListener('deviceorientation', ouvir);
    const espera = setTimeout(() => { desligar(); ok(null); }, 2500);
    addEventListener('deviceorientation', ouvir);
  });
}
