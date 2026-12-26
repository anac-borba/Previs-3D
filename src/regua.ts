export interface Marca { valor: number; peso: 0 | 1 | 2 }
export interface Escala { paraPx: (v: number) => number; dePx: (px: number) => number; marcas: () => Marca[]; paradas?: () => number[] }

const faixa = (de: number, ate: number, passo: number, peso: (v: number) => Marca['peso']): Marca[] =>
  Array.from({ length: Math.round((ate - de) / passo) + 1 }, (_, i) => +(de + i * passo).toFixed(3)).map((valor) => ({ valor, peso: peso(valor) }));

export const linear = (de: number, ate: number, passo: number, forte: number, px: number): Escala => ({
  paraPx: (v) => v * px,
  dePx: (p) => p / px,
  marcas: () => faixa(de, ate, passo, (v) => (v === 0 ? 2 : Math.abs(v / forte - Math.round(v / forte)) < 1e-6 ? 1 : 0)),
});

const CLASSICAS = [18, 24, 35, 50, 75, 100, 150, 200, 280];
const ZOOM: Marca[] = [...new Set([...faixa(12, 24, 1, () => 0), ...faixa(24, 50, 2, () => 0), ...faixa(50, 100, 5, () => 0), ...faixa(100, 280, 10, () => 0)].map((m) => m.valor).concat(CLASSICAS))]
  .map((valor) => ({ valor, peso: CLASSICAS.includes(valor) ? 1 : 0 }));

/** Distâncias focais em escala logarítmica, como no anel de uma zoom. Com lente fixa, só existem as marcas da série. */
export const focal = (serie: () => number[]): Escala => ({
  paraPx: (v) => 170 * Math.log(v / 12),
  dePx: (p) => 12 * Math.exp(p / 170),
  marcas: () => (serie().length ? serie().map((valor) => ({ valor, peso: 1 })) : ZOOM),
  paradas: serie,
});

const calmo = matchMedia('(prefers-reduced-motion: reduce)');

/** Régua que gira sob um ponteiro fixo. O controle nativo continua por baixo, para teclado e leitor de tela. */
export function criarRegua(input: HTMLInputElement, escala: Escala) {
  const caixa = document.createElement('div'), tela = document.createElement('canvas'), g = tela.getContext('2d')!;
  caixa.className = 'regua';
  tela.setAttribute('aria-hidden', 'true');
  input.replaceWith(caixa);
  caixa.append(tela, input);

  const min = +input.min, max = +input.max, passo = +input.step;
  const ini = escala.paraPx(min), fim = escala.paraPx(max);
  const prender = (p: number) => Math.max(ini, Math.min(fim, p));
  let pos = escala.paraPx(+input.value), vel = 0, alvo = pos, tau = 0, brilho = 0;
  let modo: 'parada' | 'arrasto' | 'solta' | 'mola' = 'parada';
  let quadro = 0, antes = 0, emitindo = false, perto = false, cor = '#fff', W = 0, H = 0;

  function valorEm(px: number) {
    const v = escala.dePx(prender(px)), paradas = escala.paradas?.() ?? [];
    if (paradas.length) return paradas.reduce((a, b) => (Math.abs(escala.paraPx(b) - px) < Math.abs(escala.paraPx(a) - px) ? b : a));
    return Math.max(min, Math.min(max, +(min + Math.round((v - min) / passo) * passo).toFixed(3)));
  }

  function emitir() {
    const v = valorEm(pos);
    if (v === +input.value) return;
    input.value = String(v);
    emitindo = true;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    emitindo = false;
  }

  function desenhar() {
    if (!W) return;
    const meio = W / 2, raio = meio * 1.02, base = H - 2;
    g.clearRect(0, 0, W, H);
    g.fillStyle = cor;
    for (const { valor, peso } of escala.marcas()) {
      const angulo = (escala.paraPx(valor) - pos) / raio;
      if (Math.abs(angulo) >= Math.PI / 2) continue;
      const frente = Math.cos(angulo), alto = peso === 2 ? 12 : peso ? 10 : 6;
      g.globalAlpha = Math.min(1, frente ** 1.6 * (peso ? 0.85 : 0.55) * (0.85 + 0.3 * brilho));
      const largo = Math.max(0.5, frente);
      g.fillRect(meio + raio * Math.sin(angulo) - largo / 2, base - alto, largo, alto);
    }
    const ponteiro = 14 + 3 * brilho;
    g.globalAlpha = 1;
    g.clearRect(meio - 2.5, 0, 5, H);
    g.fillRect(meio - 0.75, base - ponteiro, 1.5, ponteiro);
  }

  function passoDeAnimacao(agora: number) {
    const dt = Math.min(0.04, (agora - antes) / 1000 || 0.016);
    antes = agora;
    if (modo === 'solta') {
      pos = alvo + (pos - alvo) * Math.exp(-dt / tau);
      if (Math.abs(pos - alvo) < 0.15) { pos = alvo; modo = 'parada'; }
      emitir();
    } else if (modo === 'mola') {
      const w = 17, x = pos - alvo, c = (vel + w * x) * dt, e = Math.exp(-w * dt);
      pos = alvo + (x + c) * e;
      vel = (vel - w * c) * e;
      if (Math.abs(pos - alvo) < 0.05 && Math.abs(vel) < 2) { pos = alvo; vel = 0; modo = 'parada'; }
    }
    const meta = modo === 'arrasto' || modo === 'solta' ? 1 : perto ? 0.5 : 0;
    brilho += (meta - brilho) * (1 - Math.exp(-dt / 0.07));
    if (Math.abs(meta - brilho) < 0.01) brilho = meta;
    desenhar();
    quadro = modo !== 'parada' || brilho !== meta ? requestAnimationFrame(passoDeAnimacao) : 0;
  }
  function animar() {
    if (quadro) return;
    antes = performance.now();
    quadro = requestAnimationFrame(passoDeAnimacao);
  }

  function irPara(px: number, tempo: number) {
    alvo = escala.paraPx(valorEm(px));
    vel = 0;
    if (calmo.matches) { pos = alvo; modo = 'parada'; emitir(); } else { tau = tempo; modo = 'solta'; }
    animar();
  }

  function sincronizar() {
    if (emitindo || modo === 'arrasto') return;
    const px = escala.paraPx(+input.value);
    if (modo === 'solta' && valorEm(pos) === +input.value) return;
    if (modo !== 'mola') vel = 0;
    alvo = px;
    if (!W || calmo.matches) { pos = alvo; modo = 'parada'; desenhar(); return; }
    if (Math.abs(pos - alvo) > 0.05) modo = 'mola';
    animar();
  }

  let x0 = 0, pos0 = 0, andou = false, rastro: { t: number; x: number }[] = [];
  const area = input.closest<HTMLElement>('.leitura')!;
  area.classList.add('gira');
  area.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || modo === 'arrasto' || !(e.target as Element).closest('.regua, output')) return;
    e.preventDefault();
    input.focus({ preventScroll: true });
    area.setPointerCapture(e.pointerId);
    x0 = e.clientX; pos0 = pos; andou = false; vel = 0; modo = 'arrasto';
    rastro = [{ t: e.timeStamp, x: e.clientX }];
    area.classList.add('girando');
    animar();
  });
  area.addEventListener('pointermove', (e) => {
    if (modo !== 'arrasto') return;
    if (!andou && Math.abs(e.clientX - x0) < 3) return;
    if (!andou) { andou = true; x0 = e.clientX; }
    const livre = pos0 - (e.clientX - x0), preso = prender(livre), fora = livre - preso;
    pos = preso + Math.sign(fora) * 26 * (1 - Math.exp(-Math.abs(fora) / 60));
    rastro.push({ t: e.timeStamp, x: e.clientX });
    while (rastro.length > 2 && e.timeStamp - rastro[0].t > 90) rastro.shift();
    emitir();
  });
  const soltar = (e: PointerEvent) => {
    if (modo !== 'arrasto') return;
    area.classList.remove('girando');
    if (!andou) {
      const r = caixa.getBoundingClientRect(), d = (e.clientX - r.left - r.width / 2) / (r.width * 0.51);
      const tocou = e.type === 'pointerup' && e.clientY >= r.top - 4 && Math.abs(d) < 1;
      irPara(tocou ? pos + Math.asin(d) * r.width * 0.51 : pos, 0.1);
      return;
    }
    const a = rastro[0], b = rastro[rastro.length - 1], parou = e.timeStamp - b.t > 60;
    const v = parou || b.t === a.t || calmo.matches ? 0 : Math.max(-2400, Math.min(2400, (-(b.x - a.x) / (b.t - a.t)) * 1000));
    const longe = Math.abs(v) > 90 && pos === prender(pos);
    irPara(longe ? pos + v * 0.24 : pos, longe ? 0.24 : 0.09);
  };
  area.addEventListener('pointerup', soltar);
  area.addEventListener('pointercancel', soltar);
  area.addEventListener('pointerenter', () => { perto = true; animar(); });
  area.addEventListener('pointerleave', () => { perto = false; animar(); });
  input.addEventListener('input', sincronizar);

  const colorir = () => { cor = getComputedStyle(caixa).color; desenhar(); };
  new MutationObserver(colorir).observe(document.documentElement, { attributes: true, attributeFilter: ['data-modo'] });
  new ResizeObserver(() => {
    const d = Math.min(3, devicePixelRatio || 1);
    W = caixa.clientWidth; H = caixa.clientHeight;
    tela.width = Math.round(W * d); tela.height = Math.round(H * d);
    g.setTransform(d, 0, 0, d, 0, 0);
    colorir();
  }).observe(caixa);
  return { sincronizar };
}
