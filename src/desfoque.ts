import * as THREE_ from 'three';
const THREE: any = THREE_;

const VERTICE = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const FRAGMENTO = `
varying vec2 v;
uniform sampler2D cor; uniform sampler2D prof;
uniform vec2 pixel; uniform float perto; uniform float longe; uniform float foco; uniform float escala; uniform float maior;
float metros(vec2 p){ float z = texture2D(prof, p).x * 2. - 1.; return 2. * perto * longe / (longe + perto - z * (longe - perto)); }
float raio(float d){ return min(maior, escala * abs(d - foco) / d); }
void main(){
  float d0 = metros(v), r0 = raio(d0), total = 1.;
  vec3 soma = texture2D(cor, v).rgb;
  for (int i = 0; i < 72; i++) {
    float f = float(i) + .5, r = maior * sqrt(f / 72.), a = f * 2.39996;
    vec2 p = v + vec2(cos(a), sin(a)) * r * pixel;
    float d = metros(p), c = raio(d);
    if (d > d0) c = min(c, r0 * 2.);
    vec3 x = texture2D(cor, p).rgb;
    soma += mix(soma / total, x, smoothstep(r - 1., r + 1., c));
    total += 1.;
  }
  gl_FragColor = vec4(soma / total, 1.);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}`;

/** Passe que desfoca o quadro pela distância de cada ponto até o plano de foco. */
export function criarDesfoque(renderer: any) {
  const u = { cor: { value: null }, prof: { value: null }, pixel: { value: new THREE.Vector2() }, perto: { value: 0 }, longe: { value: 0 }, foco: { value: 1 }, escala: { value: 0 }, maior: { value: 1 } } as Record<string, { value: any }>;
  const cena = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const malha = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERTICE, fragmentShader: FRAGMENTO, depthTest: false, depthWrite: false }));
  malha.frustumCulled = false;
  cena.add(malha);
  const tam = new THREE.Vector2();
  let alvo: any = null;
  return {
    /** `escala` é o raio do borrão no infinito, em pixels do canvas. */
    desenhar(oque: any, cam: any, foco: number, escala: number) {
      renderer.getDrawingBufferSize(tam);
      if (!alvo || alvo.width !== tam.x || alvo.height !== tam.y) {
        alvo?.dispose();
        alvo = new THREE.WebGLRenderTarget(tam.x, tam.y, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
        alvo.depthTexture = new THREE.DepthTexture(tam.x, tam.y, THREE.UnsignedIntType);
      }
      renderer.setRenderTarget(alvo); renderer.render(oque, cam); renderer.setRenderTarget(null);
      u.cor.value = alvo.texture; u.prof.value = alvo.depthTexture;
      u.pixel.value.set(1 / tam.x, 1 / tam.y);
      u.perto.value = cam.near; u.longe.value = cam.far; u.foco.value = foco; u.escala.value = escala;
      u.maior.value = Math.max(2, tam.y * 0.045);
      renderer.render(cena, camera);
    },
    largar() { alvo?.dispose(); alvo = null; },
  };
}
