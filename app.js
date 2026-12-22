/* Previs 3D — cena, câmera virtual com óptica real e storyboard. */
(() => {
  const O = window.Optica;
  const $ = (id) => document.getElementById(id);
  const CAMADA_SET = 1; // itens que só aparecem na vista do set (rótulos, corpo da câmera, guias)
  const rad = (g) => (g * Math.PI) / 180;

  // ---------- Estado ----------
  let proximoId = 1;
  const estado = {
    camera: { x: 0, z: 5.2, altura: 1.6, pan: 0, tilt: -4, roll: 0, focal: 35, sensor: 'Super 35', proporcao: '2.39:1' },
    itens: [],
    planos: [],
  };
  let selecionado = null;

  // ---------- Cena ----------
  const cena = new THREE.Scene();
  cena.background = new THREE.Color(0x0c0d10);
  cena.fog = new THREE.Fog(0x0c0d10, 18, 45);
  cena.add(new THREE.HemisphereLight(0x8a96b0, 0x1a1712, 0.35));
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.95 }));
  chao.rotation.x = -Math.PI / 2;
  chao.receiveShadow = true;
  cena.add(chao);
  const grade = new THREE.GridHelper(40, 40, 0x3a3d45, 0x24262c);
  grade.position.y = 0.002;
  cena.add(grade);
  // Parede de fundo, para a luz ter onde bater.
  const parede = new THREE.Mesh(new THREE.PlaneGeometry(20, 6), new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 1 }));
  parede.position.set(0, 3, -4);
  parede.receiveShadow = true;
  cena.add(parede);

  const grupoItens = new THREE.Group();
  cena.add(grupoItens);

  // ---------- Renderizadores ----------
  function criarRenderer(canvas) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.outputEncoding = THREE.sRGBEncoding;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    return r;
  }
  const rSet = criarRenderer($('cSet'));
  const rCam = criarRenderer($('cCam'));

  const camSet = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  camSet.layers.enable(CAMADA_SET);
  const orbita = { alvo: new THREE.Vector3(0, 0.6, 1), dist: 14, teta: rad(35), fi: rad(52) };
  function atualizarOrbita() {
    const { alvo, dist, teta, fi } = orbita;
    camSet.position.set(alvo.x + dist * Math.sin(fi) * Math.sin(teta), alvo.y + dist * Math.cos(fi), alvo.z + dist * Math.sin(fi) * Math.cos(teta));
    camSet.lookAt(alvo);
  }

  const camFilme = new THREE.PerspectiveCamera(30, 1, 0.05, 200); // o que a câmera vê (camada 0)
  const camOtica = new THREE.PerspectiveCamera(30, 2.39, 0.05, 200); // só a área útil, para medir

  // Corpo da câmera e pirâmide de visão (só no set).
  const corpoCamera = new THREE.Group();
  {
    const mat = new THREE.MeshStandardMaterial({ color: 0xe9b44c, roughness: 0.5 });
    const caixa = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.36), mat);
    const lente = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 16), mat);
    lente.rotation.x = Math.PI / 2;
    lente.position.z = -0.25;
    corpoCamera.add(caixa, lente);
    corpoCamera.traverse((o) => o.layers.set(CAMADA_SET));
    corpoCamera.userData.tipo = 'camera';
    cena.add(corpoCamera);
  }
  const piramide = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xe9b44c, transparent: true, opacity: 0.7 }));
  piramide.layers.set(CAMADA_SET);
  cena.add(piramide);

  // ---------- Itens ----------
  function kelvinParaCor(k) {
    // Aproximação de Tanner Helland para a cor de um corpo negro.
    const t = k / 100;
    let r, g, b;
    if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; }
    else { r = 329.7 * Math.pow(t - 60, -0.1332); g = 288.12 * Math.pow(t - 60, -0.0755); b = 255; }
    const c = (v) => Math.max(0, Math.min(255, v)) / 255;
    return new THREE.Color(c(r), c(g), c(b));
  }

  function rotuloSprite(texto) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 64;
    const g = cv.getContext('2d');
    g.font = '600 30px Inter, sans-serif';
    g.textAlign = 'center';
    g.fillStyle = 'rgba(10,11,13,.75)';
    const w = g.measureText(texto).width + 28;
    g.fillRect(128 - w / 2, 8, w, 48);
    g.fillStyle = '#e8e6e1';
    g.fillText(texto, 128, 43);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false }));
    s.scale.set(1.2, 0.3, 1);
    s.layers.set(CAMADA_SET);
    s.renderOrder = 10;
    return s;
  }

  function construir(item) {
    const g = new THREE.Group();
    g.userData = { item };
    if (item.tipo === 'ator') {
      const mat = new THREE.MeshStandardMaterial({ color: item.cor, roughness: 0.7 });
      const h = item.altura;
      const corpo = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, h * 0.82, 20), mat);
      corpo.position.y = (h * 0.82) / 2;
      const cabeca = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 14), mat);
      cabeca.position.y = h - 0.11;
      const nariz = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.08), new THREE.MeshStandardMaterial({ color: 0x111111 }));
      nariz.position.set(0, h - 0.1, -0.12); // frente do ator = -Z local
      [corpo, cabeca, nariz].forEach((m) => { m.castShadow = true; m.receiveShadow = true; g.add(m); });
      const r = rotuloSprite(item.nome);
      r.position.y = h + 0.35;
      g.add(r);
    } else if (item.tipo === 'objeto') {
      const m = new THREE.Mesh(new THREE.BoxGeometry(item.largura, item.altura, item.profundidade), new THREE.MeshStandardMaterial({ color: item.cor, roughness: 0.8 }));
      m.position.y = item.altura / 2;
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      const r = rotuloSprite(item.nome);
      r.position.y = item.altura + 0.3;
      g.add(r);
    } else if (item.tipo === 'luz') {
      const cor = kelvinParaCor(item.kelvin);
      const luz = new THREE.SpotLight(cor, item.intensidade, 25, rad(item.abertura), 0.45, 1.6);
      luz.position.y = item.altura;
      luz.castShadow = true;
      luz.shadow.mapSize.set(1024, 1024);
      luz.shadow.bias = -0.0005;
      const alvo = new THREE.Object3D();
      alvo.position.set(0, 1.1, -3.4);
      luz.target = alvo;
      g.add(luz, alvo);
      const lampada = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), new THREE.MeshBasicMaterial({ color: cor }));
      lampada.position.y = item.altura;
      lampada.layers.set(CAMADA_SET);
      const haste = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, item.altura, 6), new THREE.MeshBasicMaterial({ color: 0x555a66 }));
      haste.position.y = item.altura / 2;
      haste.layers.set(CAMADA_SET);
      const dir = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, item.altura, 0), alvo.position]), new THREE.LineBasicMaterial({ color: cor }));
      dir.layers.set(CAMADA_SET);
      g.add(lampada, haste, dir);
      const r = rotuloSprite(item.nome);
      r.position.y = item.altura + 0.35;
      g.add(r);
    }
    g.position.set(item.x, 0, item.z);
    g.rotation.y = rad(item.rot);
    return g;
  }

  function reconstruirCena() {
    while (grupoItens.children.length) {
      const g = grupoItens.children.pop();
      g.traverse((o) => { o.geometry && o.geometry.dispose(); o.material && (o.material.map && o.material.map.dispose(), o.material.dispose()); });
    }
    estado.itens.forEach((it) => grupoItens.add(construir(it)));
    desenharLista();
    desenharProps();
  }

  const PADROES = {
    ator: () => ({ tipo: 'ator', nome: 'Ator ' + contar('ator'), altura: 1.7, cor: '#' + new THREE.Color().setHSL(Math.random(), 0.45, 0.55).getHexString() }),
    objeto: () => ({ tipo: 'objeto', nome: 'Objeto ' + contar('objeto'), largura: 1, altura: 0.75, profundidade: 0.6, cor: '#6b5a48' }),
    luz: () => ({ tipo: 'luz', nome: 'Luz ' + contar('luz'), altura: 2.6, kelvin: 3200, intensidade: 2.5, abertura: 35 }),
  };
  const contar = (tipo) => estado.itens.filter((i) => i.tipo === tipo).length + 1;
  function adicionar(tipo, extra) {
    const it = Object.assign({ id: proximoId++, x: 0, z: 0, rot: 0 }, PADROES[tipo](), extra || {});
    estado.itens.push(it);
    selecionado = it.id;
    reconstruirCena();
    salvarLocal();
  }

  // ---------- Câmera ----------
  function areaDaJanela() {
    const v = $('vCam');
    const W = v.clientWidth, H = v.clientHeight, A = O.PROPORCOES[estado.camera.proporcao];
    return W / H > A ? { w: H * A, h: H, W, H } : { w: W, h: W / A, W, H };
  }

  function atualizarCamera() {
    const c = estado.camera;
    const A = O.PROPORCOES[c.proporcao];
    const fov = O.campoDeVisao(c.focal, O.SENSORES[c.sensor], A);
    const pos = new THREE.Vector3(c.x, c.altura, c.z);
    const euler = new THREE.Euler(rad(c.tilt), rad(c.pan), rad(c.roll), 'YXZ');
    [camFilme, camOtica, corpoCamera].forEach((o) => { o.position.copy(pos); o.rotation.copy(euler); });

    // A câmera do canvas vê um pouco além da área útil; a janela com tarja mostra o quadro exato.
    const j = areaDaJanela();
    camFilme.aspect = j.W / j.H;
    camFilme.fov = 2 * Math.atan(Math.tan(rad(fov.vertical) / 2) * (j.H / j.h)) * 180 / Math.PI;
    camFilme.updateProjectionMatrix();
    camOtica.fov = fov.vertical;
    camOtica.aspect = A;
    camOtica.updateProjectionMatrix();
    camOtica.updateMatrixWorld();
    $('janela').style.width = j.w + 'px';
    $('janela').style.height = j.h + 'px';

    // Pirâmide de visão com 6 m de comprimento.
    const d = 6, th = Math.tan(rad(fov.vertical) / 2) * d, tw = th * A;
    const cantos = [[-tw, th], [tw, th], [tw, -th], [-tw, -th]].map(([x, y]) => new THREE.Vector3(x, y, -d));
    const pts = [];
    cantos.forEach((p, i) => pts.push(new THREE.Vector3(), p, p, cantos[(i + 1) % 4]));
    piramide.geometry.setFromPoints(pts);
    piramide.position.copy(pos);
    piramide.rotation.copy(euler);

    const s = sujeito(fov.vertical);
    estado._leitura = { fov, sujeito: s, ff: O.focalEquivalenteFF(c.focal, O.SENSORES[c.sensor], A) };
    desenharHud();
  }

  // Ator mais próximo dentro do quadro e o plano que ele ocupa.
  function sujeito(fovV) {
    let melhor = null;
    estado.itens.filter((i) => i.tipo === 'ator').forEach((a) => {
      const p = new THREE.Vector3(a.x, a.altura * 0.75, a.z);
      const ndc = p.clone().project(camOtica);
      if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1.15 || ndc.z > 1 || ndc.z < -1) return;
      const prof = p.clone().applyMatrix4(camOtica.matrixWorldInverse).z * -1;
      if (prof <= 0.1) return;
      if (!melhor || prof < melhor.prof) melhor = { nome: a.nome, prof };
    });
    if (!melhor) return null;
    const hq = O.alturaDoQuadro(melhor.prof, fovV);
    return { nome: melhor.nome, distancia: melhor.prof, plano: O.tipoDePlano(hq) };
  }

  const fmt = (n, d = 1) => n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  function desenharHud() {
    const c = estado.camera, l = estado._leitura;
    const s = l.sujeito;
    $('hud').innerHTML = [
      `<span><b>${c.focal} mm</b> (${fmt(l.ff, 0)} mm FF)</span>`,
      `<span>${c.sensor} · ${c.proporcao}</span>`,
      `<span>HFOV ${fmt(l.fov.horizontal)}°</span>`,
      `<span>Altura ${fmt(c.altura, 2)} m · Tilt ${c.tilt}°</span>`,
      s ? `<span><b>${s.plano}</b> · ${s.nome} a ${fmt(s.distancia)} m</span>` : '<span>Nenhum ator no quadro</span>',
    ].join('');
  }

  // ---------- Controles da câmera ----------
  const CONTROLES = [
    ['focal', 'oFocal', (v) => v + ' mm'],
    ['altura', 'oAltura', (v) => fmt(+v, 2) + ' m'],
    ['pan', 'oPan', (v) => v + '°'],
    ['tilt', 'oTilt', (v) => v + '°'],
    ['roll', 'oRoll', (v) => v + '°'],
  ];
  Object.keys(O.SENSORES).forEach((n) => $('sensor').add(new Option(n, n)));
  Object.keys(O.PROPORCOES).forEach((n) => $('proporcao').add(new Option(n, n)));
  function sincronizarControles() {
    CONTROLES.forEach(([id, saida, f]) => { $(id).value = estado.camera[id]; $(saida).textContent = f(estado.camera[id]); });
    $('sensor').value = estado.camera.sensor;
    $('proporcao').value = estado.camera.proporcao;
  }
  CONTROLES.forEach(([id, saida, f]) => $(id).addEventListener('input', (e) => {
    estado.camera[id] = +e.target.value;
    $(saida).textContent = f(e.target.value);
    atualizarCamera(); salvarLocal();
  }));
  ['sensor', 'proporcao'].forEach((id) => $(id).addEventListener('change', (e) => { estado.camera[id] = e.target.value; atualizarCamera(); salvarLocal(); }));

  $('mirar').addEventListener('click', () => {
    const it = estado.itens.find((i) => i.id === selecionado);
    if (!it) return;
    const c = estado.camera;
    const alvoY = it.tipo === 'ator' ? it.altura * 0.85 : (it.altura || 1) * 0.6;
    const dx = it.x - c.x, dz = it.z - c.z, dy = alvoY - c.altura;
    c.pan = Math.round((Math.atan2(-dx, -dz) * 180) / Math.PI);
    c.tilt = Math.round((Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI);
    sincronizarControles(); atualizarCamera(); salvarLocal();
  });

  // ---------- Lista e propriedades ----------
  const CORES_TIPO = { luz: '#f3d28a', objeto: '#8a7a68' };
  function desenharLista() {
    const ul = $('lista');
    ul.innerHTML = '';
    estado.itens.forEach((it) => {
      const li = document.createElement('li');
      li.className = it.id === selecionado ? 'sel' : '';
      li.innerHTML = `<i style="background:${it.tipo === 'ator' ? it.cor : CORES_TIPO[it.tipo]}"></i>${escapar(it.nome)}`;
      li.onclick = () => { selecionado = it.id; desenharLista(); desenharProps(); };
      ul.appendChild(li);
    });
  }
  const escapar = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const CAMPOS = {
    ator: [['altura', 'Altura', 1.0, 2.1, 0.01, 'm'], ['rot', 'Direção', -180, 180, 1, '°']],
    objeto: [['largura', 'Largura', 0.2, 6, 0.05, 'm'], ['profundidade', 'Profund.', 0.2, 6, 0.05, 'm'], ['altura', 'Altura', 0.1, 3, 0.05, 'm'], ['rot', 'Direção', -180, 180, 1, '°']],
    luz: [['altura', 'Altura', 0.5, 6, 0.05, 'm'], ['rot', 'Direção', -180, 180, 1, '°'], ['kelvin', 'Temperatura', 1800, 9000, 100, 'K'], ['intensidade', 'Intensidade', 0, 8, 0.1, ''], ['abertura', 'Abertura', 10, 70, 1, '°']],
  };
  function desenharProps() {
    const box = $('props');
    const it = estado.itens.find((i) => i.id === selecionado);
    if (!it) { box.innerHTML = ''; return; }
    let h = `<div class="campo"><label>Nome</label><input type="text" id="pNome" value="${escapar(it.nome)}" style="grid-column:2/4"></div>`;
    CAMPOS[it.tipo].forEach(([k, rot, min, max, passo, un]) => {
      h += `<div class="campo"><label>${rot}</label><input type="range" data-k="${k}" min="${min}" max="${max}" step="${passo}" value="${it[k]}"><output>${it[k]}${un ? ' ' + un : ''}</output></div>`;
    });
    if (it.tipo !== 'luz') h += `<div class="campo"><label>Cor</label><input type="color" id="pCor" value="${it.cor}" style="grid-column:2/4;width:100%;height:28px;background:none;border:0"></div>`;
    box.innerHTML = h;
    box.querySelectorAll('input[data-k]').forEach((inp) => inp.addEventListener('input', () => {
      const [, , , , , un] = CAMPOS[it.tipo].find(([k]) => k === inp.dataset.k);
      it[inp.dataset.k] = +inp.value;
      inp.nextElementSibling.textContent = inp.value + (un ? ' ' + un : '');
      atualizarItem(it);
    }));
    $('pNome').addEventListener('change', (e) => { it.nome = e.target.value.trim() || it.nome; atualizarItem(it); desenharLista(); });
    const cor = $('pCor');
    if (cor) cor.addEventListener('input', (e) => { it.cor = e.target.value; atualizarItem(it); desenharLista(); });
  }
  function atualizarItem(it) {
    const i = grupoItens.children.findIndex((g) => g.userData.item === it);
    if (i >= 0) {
      const velho = grupoItens.children[i];
      grupoItens.remove(velho);
      velho.traverse((o) => { o.geometry && o.geometry.dispose(); o.material && o.material.dispose(); });
    }
    grupoItens.add(construir(it));
    atualizarCamera();
    salvarLocal();
  }
  document.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => {
    const r = 1.5 + Math.random();
    const a = Math.random() * Math.PI * 2;
    adicionar(b.dataset.add, { x: +(Math.cos(a) * r).toFixed(2), z: +(Math.sin(a) * r).toFixed(2) });
    atualizarCamera();
  }));
  $('remover').addEventListener('click', () => {
    estado.itens = estado.itens.filter((i) => i.id !== selecionado);
    selecionado = null;
    reconstruirCena(); atualizarCamera(); salvarLocal();
  });

  // ---------- Interação na vista do set ----------
  const ray = new THREE.Raycaster();
  ray.layers.enableAll();
  const planoChao = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let arrasto = null;
  function pontoNoChao(e) {
    const r = $('cSet').getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camSet);
    return ray;
  }
  $('cSet').addEventListener('pointerdown', (e) => {
    $('cSet').setPointerCapture(e.pointerId);
    pontoNoChao(e);
    const alvos = [corpoCamera, ...grupoItens.children];
    const hit = ray.intersectObjects(alvos, true).find((h) => h.object.type === 'Mesh');
    if (hit) {
      let o = hit.object;
      while (o.parent && o !== corpoCamera && !o.userData.item) o = o.parent;
      const p = ray.ray.intersectPlane(planoChao, new THREE.Vector3());
      if (o === corpoCamera) arrasto = { tipo: 'camera', dx: estado.camera.x - p.x, dz: estado.camera.z - p.z };
      else {
        const it = o.userData.item;
        selecionado = it.id; desenharLista(); desenharProps();
        arrasto = { tipo: 'item', it, g: o, dx: it.x - p.x, dz: it.z - p.z };
      }
    } else arrasto = { tipo: 'orbita', x: e.clientX, y: e.clientY };
  });
  $('cSet').addEventListener('pointermove', (e) => {
    if (!arrasto) return;
    if (arrasto.tipo === 'orbita') {
      orbita.teta -= (e.clientX - arrasto.x) * 0.008;
      orbita.fi = Math.min(rad(85), Math.max(rad(8), orbita.fi - (e.clientY - arrasto.y) * 0.008));
      arrasto.x = e.clientX; arrasto.y = e.clientY;
      atualizarOrbita();
      return;
    }
    const p = pontoNoChao(e).ray.intersectPlane(planoChao, new THREE.Vector3());
    if (!p) return;
    const x = +(p.x + arrasto.dx).toFixed(2), z = +(p.z + arrasto.dz).toFixed(2);
    if (arrasto.tipo === 'camera') { estado.camera.x = x; estado.camera.z = z; }
    else { arrasto.it.x = x; arrasto.it.z = z; arrasto.g.position.set(x, 0, z); }
    atualizarCamera();
  });
  const soltar = () => { if (arrasto && arrasto.tipo !== 'orbita') salvarLocal(); arrasto = null; };
  $('cSet').addEventListener('pointerup', soltar);
  $('cSet').addEventListener('pointercancel', soltar);
  $('cSet').addEventListener('wheel', (e) => {
    e.preventDefault();
    orbita.dist = Math.min(40, Math.max(3, orbita.dist * (1 + Math.sign(e.deltaY) * 0.1)));
    atualizarOrbita();
  }, { passive: false });

  // ---------- Storyboard ----------
  function capturarQuadro() {
    rCam.render(cena, camFilme);
    const j = areaDaJanela();
    const fonte = $('cCam');
    const escala = fonte.width / j.W;
    const cv = document.createElement('canvas');
    cv.width = 480; cv.height = Math.round(480 / O.PROPORCOES[estado.camera.proporcao]);
    cv.getContext('2d').drawImage(fonte, ((j.W - j.w) / 2) * escala, ((j.H - j.h) / 2) * escala, j.w * escala, j.h * escala, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.85);
  }
  $('salvarPlano').addEventListener('click', () => {
    const l = estado._leitura;
    estado.planos.push({
      img: capturarQuadro(),
      camera: Object.assign({}, estado.camera),
      plano: l.sujeito ? l.sujeito.plano : 'Sem ator',
      sujeito: l.sujeito ? l.sujeito.nome : '',
      hfov: l.fov.horizontal,
    });
    desenharStoryboard(); salvarLocal();
    $('storyboard').scrollLeft = 1e6;
  });
  function legenda(p) {
    const c = p.camera;
    return `${c.focal} mm · ${c.sensor} · ${c.proporcao} · altura ${fmt(c.altura, 2)} m · tilt ${c.tilt}°`;
  }
  function desenharStoryboard() {
    const sb = $('storyboard');
    sb.innerHTML = estado.planos.length ? '' : '<span class="vazio">Os planos salvos aparecem aqui, com os dados técnicos de cada um.</span>';
    estado.planos.forEach((p, i) => {
      const d = document.createElement('div');
      d.className = 'cartao';
      d.title = 'Clique para voltar a este enquadramento';
      d.innerHTML = `<img src="${p.img}" alt=""><div><button class="x" title="Remover">×</button><b>${i + 1}. ${escapar(p.plano)}${p.sujeito ? ' · ' + escapar(p.sujeito) : ''}</b><small>${legenda(p)}</small></div>`;
      d.onclick = (e) => {
        if (e.target.classList.contains('x')) { estado.planos.splice(i, 1); desenharStoryboard(); salvarLocal(); return; }
        Object.assign(estado.camera, p.camera); sincronizarControles(); atualizarCamera(); salvarLocal();
      };
      sb.appendChild(d);
    });
  }

  // Folha de storyboard em PNG: três quadros por linha, com os dados técnicos.
  $('exportar').addEventListener('click', async () => {
    if (!estado.planos.length) { alertaSuave('Salve pelo menos um plano antes de exportar.'); return; }
    const imgs = await Promise.all(estado.planos.map((p) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.src = p.img; })));
    const col = 3, larg = 480, margem = 32, texto = 64;
    const altQ = Math.max(...imgs.map((im) => im.height));
    const linhas = Math.ceil(imgs.length / col);
    const cv = document.createElement('canvas');
    cv.width = margem + col * (larg + margem);
    cv.height = 96 + linhas * (altQ + texto + margem);
    const g = cv.getContext('2d');
    g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#16130b'; g.font = '600 30px Inter, sans-serif';
    g.fillText('Storyboard', margem, 56);
    imgs.forEach((im, i) => {
      const x = margem + (i % col) * (larg + margem);
      const y = 88 + Math.floor(i / col) * (altQ + texto + margem);
      g.fillStyle = '#000'; g.fillRect(x, y, larg, altQ);
      g.drawImage(im, x, y + (altQ - im.height) / 2);
      const p = estado.planos[i];
      g.fillStyle = '#16130b'; g.font = '600 17px Inter, sans-serif';
      g.fillText(`${i + 1}. ${p.plano}${p.sujeito ? ' · ' + p.sujeito : ''}`, x, y + altQ + 26);
      g.fillStyle = '#5b5850'; g.font = '13px JetBrains Mono, monospace';
      g.fillText(legenda(p), x, y + altQ + 48);
    });
    baixar(cv.toDataURL('image/png'), 'storyboard.png');
  });
  function baixar(url, nome) { const a = document.createElement('a'); a.href = url; a.download = nome; a.click(); }
  function alertaSuave(msg) { const s = $('storyboard'); const v = s.innerHTML; s.innerHTML = `<span class="vazio">${msg}</span>`; setTimeout(() => desenharStoryboard(), 2200); }

  // ---------- Projeto ----------
  const CHAVE = 'previs3d.v1';
  function salvarLocal() { try { localStorage.setItem(CHAVE, JSON.stringify({ camera: estado.camera, itens: estado.itens, planos: estado.planos })); } catch (e) { /* sem armazenamento */ } }
  function carregar(dados) {
    if (!dados || !Array.isArray(dados.itens)) return false;
    Object.assign(estado.camera, dados.camera || {});
    estado.itens = dados.itens;
    estado.planos = Array.isArray(dados.planos) ? dados.planos : [];
    proximoId = Math.max(0, ...estado.itens.map((i) => i.id)) + 1;
    selecionado = null;
    return true;
  }
  $('salvarProjeto').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ camera: estado.camera, itens: estado.itens, planos: estado.planos }, null, 2)], { type: 'application/json' });
    baixar(URL.createObjectURL(blob), 'previs.json');
  });
  $('abrirProjeto').addEventListener('click', () => $('arquivo').click());
  $('arquivo').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { if (carregar(JSON.parse(await f.text()))) iniciarTela(); } catch (err) { alertaSuave('Não foi possível abrir este arquivo.'); }
    e.target.value = '';
  });

  // ---------- Cena inicial ----------
  function cenaExemplo() {
    adicionar('ator', { nome: 'Marta', x: -0.75, z: 0.4, rot: -90, cor: '#b86a5b' });
    adicionar('ator', { nome: 'Davi', x: 0.75, z: 0.4, rot: 90, altura: 1.78, cor: '#5b7fb8' });
    adicionar('objeto', { nome: 'Mesa', x: 0, z: 0.4, largura: 0.9, profundidade: 0.7, altura: 0.75, cor: '#6b5a48' });
    adicionar('luz', { nome: 'Principal', x: -2.6, z: 2.4, rot: -52, altura: 2.8, kelvin: 3200, intensidade: 3.4, abertura: 32 });
    adicionar('luz', { nome: 'Contra', x: 2.4, z: -2.6, rot: 141, altura: 3, kelvin: 5600, intensidade: 2.6, abertura: 30 });
    selecionado = null;
  }

  function iniciarTela() { reconstruirCena(); sincronizarControles(); atualizarCamera(); desenharStoryboard(); }

  function redimensionar() {
    [[rSet, 'vSet', camSet], [rCam, 'vCam', null]].forEach(([r, id, cam]) => {
      const v = $(id);
      r.setSize(v.clientWidth, v.clientHeight, false);
      if (cam) { cam.aspect = v.clientWidth / v.clientHeight; cam.updateProjectionMatrix(); }
    });
    atualizarCamera();
  }
  addEventListener('resize', redimensionar);

  let salvo = null;
  try { salvo = JSON.parse(localStorage.getItem(CHAVE)); } catch (e) { salvo = null; }
  if (!carregar(salvo)) cenaExemplo();
  atualizarOrbita();
  iniciarTela();
  redimensionar();

  (function laco() {
    rSet.render(cena, camSet);
    rCam.render(cena, camFilme);
    requestAnimationFrame(laco);
  })();
  window.__previs = { estado, atualizarCamera, sincronizarControles };
})();
