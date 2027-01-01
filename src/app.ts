import { addToProject, removeFromProject, novoId, type Plano, type Projeto } from 'cor-cinema';
import { esc, imagem, iniciar, arquivoParaDataUrl, miniatura, t, idiomaAtual, avisar, baixar, obterProjeto, atualizarProjeto, aoMudarProjeto } from '../lumiere-ui/ui';
import { criarTour } from '../lumiere-ui/tour';
import * as O from './optica';
import { ESQUEMAS, posicionar, razaoDeContraste, diagramaSvg, type Funcao } from './luz';
import { shootingOrder, toOtio } from 'cor-cinema';
import { posicaoDoSol, faseDaLuz, direcaoNaCena, resumoDoDia, emHorarioDeVeraoEuropeu, hhmm } from './sol';
import { gerarPdf, dataUrlParaBytes } from './pdf';
import { alturaDaCabeca, carregarAtores, corpoDe, criarAtor, criarObjeto, poseDe, CORPOS, FORMAS, PELE, POSES, type Corpo, type Forma, type PoseAtor } from './figuras';
import { criarAnimatic } from './animatic';
import { duracaoDe } from './sequencia';
import { criarHistorico } from './historico';
import { criarRegua, focal, linear } from './regua';
import { ALCANCE, QUEDA, gerarUsda, nomeador, type GrupoUsd, type LuzUsd } from './usd';
import { TEXTOS } from './textos';
import { ABERTURAS, borrao, circuloDeConfusao, zonaNitida } from './foco';
import { equipamento, interpolarRota, type Comodo } from './rota';
import { cobertura, ladoDoEixo } from './dialogo';
import { criarDesfoque } from './desfoque';
import { copiar, lerModelo, modelo, esquecer, LIMITE_MB } from './modelos';
import { guardar } from './guardados';
import { ligarVisor, temSensor } from './visor';

import * as THREE_ from 'three';
const THREE: any = THREE_;

type Tipo = 'ator' | 'objeto' | 'luz';
interface Item { id: number; tipo: Tipo; nome: string; x: number; z: number; rot: number; altura: number; cor?: string; largura?: number; profundidade?: number; kelvin?: number; intensidade?: number; abertura?: number; funcao?: Funcao; mira?: [number, number, number]; difusa?: boolean; pose?: PoseAtor; corpo?: Corpo; pele?: string; forma?: Forma; vaiPara?: [number, number]; modelo?: string }
interface CameraEstado { x: number; z: number; altura: number; pan: number; tilt: number; roll: number; focal: number; sensor: string; lente: string; proporcao: string; abertura: number; foco: number; desfoque: boolean }
interface Pose { x: number; z: number; altura: number; pan: number; tilt: number; roll: number; focal: number }
interface SolEstado { ativo: boolean; lugar: string; lat: number; lon: number; fuso: number; data: string; hora: string; norte: number }
interface Referencia { imagem: string; modo: 'lado' | 'sobre'; opacidade: number }
interface Estado { referencia: Referencia | null; camera: CameraEstado; itens: Item[]; movimento: { inicio: Pose | null; pontos?: Pose[]; fim: Pose | null; duracao: number }; sol: SolEstado; comodo: Comodo & { ativo: boolean }; eixo: { ativo: boolean; a: number; b: number; lado: number } }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const CAMADA_SET = 1;
const rad = (g: number) => (g * Math.PI) / 180;
const LUGARES: Record<string, [number, number, number]> = {
  goiania: [-16.6869, -49.2648, -3], saopaulo: [-23.5505, -46.6333, -3], rio: [-22.9068, -43.1729, -3], lisboa: [38.7223, -9.1393, 0], losangeles: [34.0522, -118.2437, -8], toquio: [35.6762, 139.6503, 9],
  estocolmo: [59.3293, 18.0686, 1], faro: [57.9167, 19.1667, 1], uppsala: [59.8586, 17.6389, 1], reykjavik: [64.1466, -21.9426, 0],
};
const EUROPEUS = new Set(['lisboa', 'estocolmo', 'faro', 'uppsala']);

function fusoDoLugar() {
  const s = estado.sol, base = LUGARES[s.lugar];
  if (!base) return;
  const [a, m, d] = s.data.split('-').map(Number);
  s.fuso = base[2] + (EUROPEUS.has(s.lugar) && emHorarioDeVeraoEuropeu(a, m, d) ? 1 : 0);
  $<HTMLInputElement>('fuso').value = String(s.fuso);
}

function mostrarDia() {
  const s = estado.sol, [a, m, d] = s.data.split('-').map(Number);
  if (!s.ativo || !a) { $('diaSol').textContent = ''; return; }
  const r = resumoDoDia(a, m, d, s.lat, s.lon, s.fuso);
  const partes = [];
  if (r.nascer !== null) partes.push(t('nascer', { h: hhmm(r.nascer) }));
  if (r.por !== null) partes.push(t('por', { h: hhmm(r.por) }));
  partes.push(t('meioDia', { h: hhmm(r.meioDia), e: fmt(r.elevacaoMaxima, 0) }));
  $('diaSol').innerHTML = `${partes.join(' · ')}${r.noite !== 'normal' ? `<br><b>${t('noite-' + r.noite)}</b>` : ''}`;
}

let proximoId = 1;
const hoje = new Date();
const estado: Estado = {
  referencia: null,
  camera: { x: 0, z: 5, altura: 1.45, pan: 0, tilt: -5, roll: 0, focal: 35, sensor: 'alexa35', lente: 'livre', proporcao: '2.39:1', abertura: 2.8, foco: 4, desfoque: false },
  itens: [],
  movimento: { inicio: null, fim: null, duracao: 4 },
  sol: { ativo: false, lugar: 'goiania', lat: -16.6869, lon: -49.2648, fuso: -3, data: `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`, hora: '17:30', norte: 0 },
  comodo: { ativo: false, largura: 6, profundidade: 8, altura: 2.8 },
  eixo: { ativo: false, a: 0, b: 0, lado: 1 },
};
let selecionado: number | null = null;
let leitura: { fov: ReturnType<typeof O.campoDeVisao>; ff: number; sujeito: { nome: string; distancia: number; plano: string | null } | null; sol: { elevacao: number; azimute: number; fase: string } | null } | null = null;
let tocando = 0, vez = 0;

iniciar({ ferramenta: 'previs', titulo: { pt: 'Previs 3D', en: '3D Previs' }, textos: TEXTOS, offline: './sw.js', aoTrocarIdioma: () => { animatic.traduzir(); preencherSelects(); desenharLista(); desenharProps(); desenharHud(); desenharStoryboard(obterProjeto()); mostrarDia(); } });
criarTour('previs', [
  { alvo: '#vCam', pt: 'O que a câmera vê, já no formato do filme. Arraste para mudar o enquadramento.', en: 'What the camera sees, in the film’s format. Drag to change the framing.' },
  { alvo: '#trocarVistas', pt: 'Troque para ver o cenário de fora e arrastar atores, objetos e luzes.', en: 'Switch to see the set from outside and drag actors, objects and lights.' },
  { alvo: '#lente', pt: 'Troque a câmera e a lente. O quadro muda como mudaria no set.', en: 'Change the camera and lens. The frame changes as it would on set.' },
  { alvo: '.abas', pt: 'Aqui ficam luz, sol, foco, diálogo e movimento de câmera.', en: 'Light, sun, focus, dialogue and camera movement live here.' },
  { alvo: '#lm-menu', pt: 'O plano salvo fica no projeto e segue para as outras ferramentas.', en: 'A saved shot stays in the project and moves on to the other tools.' },
]);

const sensorDe = (id: string): O.Sensor => O.CAMERAS.find((c) => c.id === id)?.sensor ?? O.SENSORES[id] ?? O.SENSORES['Super 35'];
const nomeDoSensor = (id: string) => O.CAMERAS.find((c) => c.id === id)?.nome ?? id;
const serie = () => O.LENTES.find((l) => l.id === estado.camera.lente) ?? O.LENTES[0];
const squeeze = () => serie().anamorfico ?? 1;

const cena = new THREE.Scene();
cena.background = new THREE.Color(0x030303);
cena.fog = new THREE.Fog(0x030303, 16, 40);
const hemisferio = new THREE.HemisphereLight(0xb8c8dd, 0x3a2c22, 0.07);
cena.add(hemisferio);
const chao = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x4b4139, roughness: 0.7 }));
chao.rotation.x = -Math.PI / 2;
chao.receiveShadow = true;
cena.add(chao);
const grade = new THREE.GridHelper(40, 40, 0xffffff, 0xffffff);
grade.material.transparent = true; grade.material.opacity = 0.09;
grade.position.y = 0.004;
grade.layers.set(CAMADA_SET);
cena.add(grade);
const parede = new THREE.Mesh(new THREE.PlaneGeometry(40, 6), new THREE.MeshStandardMaterial({ color: 0x6f7672, roughness: 0.9 }));
parede.position.set(0, 3, -4);
parede.receiveShadow = true;
const rodape = new THREE.Mesh(new THREE.BoxGeometry(40, 0.12, 0.04), new THREE.MeshStandardMaterial({ color: 0x59605c, roughness: 0.8 }));
rodape.position.set(0, 0.06, -3.98);
rodape.receiveShadow = true;
cena.add(parede, rodape);
const grupoItens = new THREE.Group(), grupoRotas = new THREE.Group(), grupoEixo = new THREE.Group(), grupoComodo = new THREE.Group(), grupoTrilho = new THREE.Group();
cena.add(grupoItens, grupoRotas, grupoEixo, grupoComodo, grupoTrilho);
const noSet = (o: any) => { o.traverse((x: any) => x.layers.set(CAMADA_SET)); return o; };
const esvaziar = (g: any) => { while (g.children.length) descartar(g.children.pop()); };

function desenharComodo() {
  esvaziar(grupoComodo);
  const c = estado.comodo;
  parede.visible = rodape.visible = !c.ativo;
  if (!c.ativo) return;
  const lados: [number, number, number, number][] = [[c.largura, 0, -c.profundidade / 2, 0], [c.largura, 0, c.profundidade / 2, Math.PI], [c.profundidade, -c.largura / 2, 0, Math.PI / 2], [c.profundidade, c.largura / 2, 0, -Math.PI / 2]];
  for (const [w, x, z, giro] of lados) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, c.altura), new THREE.MeshStandardMaterial({ color: 0x6f7672, roughness: 0.9 }));
    m.position.set(x, c.altura / 2, z); m.rotation.y = giro; m.receiveShadow = true;
    grupoComodo.add(m);
  }
}

const atorDoEixo = (id: number) => estado.itens.find((i) => i.id === id && i.tipo === 'ator');
function paresDoEixo(): [Item, Item] | null {
  const atores = estado.itens.filter((i) => i.tipo === 'ator');
  if (atores.length < 2) return null;
  const a = atorDoEixo(estado.eixo.a) ?? atores[0], b = atorDoEixo(estado.eixo.b) ?? atores.find((x) => x !== a)!;
  return a === b ? [a, atores.find((x) => x !== a)!] : [a, b];
}
const cruza = (x: number, z: number) => {
  const par = estado.eixo.ativo && paresDoEixo();
  return !!par && ladoDoEixo(par[0], par[1], { x, z }) === -estado.eixo.lado;
};
function desenharEixo() {
  esvaziar(grupoEixo);
  const par = estado.eixo.ativo && paresDoEixo();
  if (!par) return;
  const [a, b] = par, d = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = (b.x - a.x) / d, uz = (b.z - a.z) / d, L = 7;
  const linha = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x - ux * L, 0.02, a.z - uz * L), new THREE.Vector3(b.x + ux * L, 0.02, b.z + uz * L)]), new THREE.LineBasicMaterial({ color: 0xffffff }));
  const meia = new THREE.Mesh(new THREE.CircleGeometry(L, 40, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false }));
  meia.rotation.set(-Math.PI / 2, 0, Math.atan2(-uz, ux) + (estado.eixo.lado > 0 ? Math.PI : 0));
  meia.position.set((a.x + b.x) / 2, 0.012, (a.z + b.z) / 2);
  grupoEixo.add(linha, meia);
  noSet(grupoEixo);
}

function desenharRotas() {
  esvaziar(grupoRotas);
  for (const it of estado.itens) {
    if (!it.vaiPara) continue;
    const [x, z] = it.vaiPara, linha = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(it.x, 0.03, it.z), new THREE.Vector3(x, 0.03, z)]), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.15, gapSize: 0.1 }));
    linha.computeLineDistances();
    const marca = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    marca.position.set(x, 0.02, z);
    const g = new THREE.Group();
    g.userData = { item: it, destino: true };
    g.add(linha, marca);
    grupoRotas.add(g);
  }
  noSet(grupoRotas);
}

interface Andar { id: number; de: [number, number]; para: [number, number] }
const quemAnda = (): Andar[] => estado.itens.filter((i) => i.tipo === 'ator' && i.vaiPara).map((i) => ({ id: i.id, de: [i.x, i.z], para: i.vaiPara! }));
/** Leva os atores para onde estariam nesta fração do plano. Sem lista, todos voltam para o lugar. */
function posicionarAtores(andam: Andar[], k: number) {
  for (const g of grupoItens.children) {
    const it = g.userData.item as Item, a = andam.find((x) => x.id === it.id);
    if (it.tipo !== 'ator') continue;
    g.position.set(a ? a.de[0] + (a.para[0] - a.de[0]) * k : it.x, 0, a ? a.de[1] + (a.para[1] - a.de[1]) * k : it.z);
    g.rotation.y = a ? Math.atan2(a.de[0] - a.para[0], a.de[1] - a.para[1]) : rad(it.rot);
  }
}

const sol = new THREE.DirectionalLight(0xffffff, 0);
sol.castShadow = true;
sol.shadow.mapSize.set(2048, 2048);
Object.assign(sol.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 0.5, far: 60 });
sol.shadow.bias = -0.0004;
cena.add(sol, sol.target);
const bussola = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-6, 0.02, 4), 1.6, 0xb4b4b4, 0.35, 0.22);
bussola.traverse((o: any) => o.layers.set(CAMADA_SET));
cena.add(bussola);

function criarRenderer(canvas: HTMLCanvasElement) {
  const contexto = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true, alpha: false }) ?? canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true, alpha: false });
  if (!contexto) {
    $('sem3d').hidden = false;
    return { render() {}, setSize() {} };
  }
  const r = new THREE.WebGLRenderer({ canvas, context: contexto as WebGLRenderingContext, antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 2));
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.outputEncoding = THREE.sRGBEncoding;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  return r;
}
const rSet = criarRenderer($<HTMLCanvasElement>('cSet'));
const rCam = criarRenderer($<HTMLCanvasElement>('cCam'));

const camSet = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
camSet.layers.enable(CAMADA_SET);
const orbita = { alvo: new THREE.Vector3(0, 0.8, 1.7), dist: 6.6, teta: rad(48), fi: rad(66) };
function atualizarOrbita() {
  const { alvo, dist, teta, fi } = orbita;
  camSet.position.set(alvo.x + dist * Math.sin(fi) * Math.sin(teta), alvo.y + dist * Math.cos(fi), alvo.z + dist * Math.sin(fi) * Math.cos(teta));
  camSet.lookAt(alvo);
}
const camFilme = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
const camOtica = new THREE.PerspectiveCamera(30, 2.39, 0.05, 200);

const corpoCamera = new THREE.Group();
{
  const mat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 });
  const caixa = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.36), mat);
  const lente = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 16), mat);
  lente.rotation.x = Math.PI / 2;
  lente.position.z = -0.25;
  corpoCamera.add(caixa, lente);
  corpoCamera.traverse((o: any) => o.layers.set(CAMADA_SET));
  cena.add(corpoCamera);
}
const piramide = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf2f2f2, transparent: true, opacity: 0.75 }));
piramide.layers.set(CAMADA_SET);
cena.add(piramide);
const trajeto = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xf2f2f2, dashSize: 0.2, gapSize: 0.12 }));
trajeto.layers.set(CAMADA_SET);
cena.add(trajeto);

function kelvinParaCor(k: number) {
  const tt = k / 100;
  let r: number, g: number, b: number;
  if (tt <= 66) { r = 255; g = 99.47 * Math.log(tt) - 161.12; b = tt <= 19 ? 0 : 138.52 * Math.log(tt - 10) - 305.04; }
  else { r = 329.7 * Math.pow(tt - 60, -0.1332); g = 288.12 * Math.pow(tt - 60, -0.0755); b = 255; }
  const c = (v: number) => Math.max(0, Math.min(255, v)) / 255;
  return new THREE.Color(c(r), c(g), c(b));
}

function rotuloSprite(texto: string) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const g = cv.getContext('2d')!;
  g.font = '500 32px Archivo, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = 'rgba(10,11,13,.75)';
  const w = g.measureText(texto).width + 28;
  g.fillRect(128 - w / 2, 8, w, 48);
  g.fillStyle = '#eceef0';
  g.fillText(texto, 128, 43);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false }));
  s.scale.set(1.2, 0.3, 1);
  s.layers.set(CAMADA_SET);
  s.renderOrder = 10;
  return s;
}

function construir(item: Item) {
  const g = new THREE.Group();
  g.userData = { item };
  if (item.tipo === 'ator') {
    g.add(criarAtor(item));
    const r = rotuloSprite(item.nome); r.position.y = alturaDaCabeca(item) + 0.3; g.add(r);
  } else if (item.tipo === 'objeto') {
    const caixa = criarObjeto(item);
    g.add(caixa);
    if (item.modelo) void modelo(item.modelo).then((m) => {
      if (!m || !g.parent) return;
      g.remove(caixa); descartar(caixa);
      g.add(copiar(m, item.altura));
    });
  } else {
    const cor = kelvinParaCor(item.kelvin!);
    const luz = new THREE.SpotLight(cor, item.intensidade, ALCANCE, rad(item.abertura!), item.difusa ? 0.95 : 0.45, QUEDA);
    luz.position.y = item.altura;
    luz.castShadow = true;
    luz.shadow.mapSize.set(1024, 1024);
    luz.shadow.bias = -0.0004; luz.shadow.normalBias = 0.02;
    const alvo = new THREE.Object3D();
    if (item.mira) alvo.position.set(item.mira[0] - item.x, item.mira[1], item.mira[2] - item.z);
    else alvo.position.set(0, 1.1, -3.4);
    if (item.difusa) luz.shadow.radius = 6;
    luz.target = alvo;
    g.add(luz, alvo);
    const lampada = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), new THREE.MeshBasicMaterial({ color: cor }));
    lampada.position.y = item.altura; lampada.layers.set(CAMADA_SET);
    const haste = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, item.altura, 6), new THREE.MeshBasicMaterial({ color: 0x555a66 }));
    haste.position.y = item.altura / 2; haste.layers.set(CAMADA_SET);
    const dir = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, item.altura, 0), alvo.position]), new THREE.LineBasicMaterial({ color: cor }));
    dir.layers.set(CAMADA_SET);
    g.add(lampada, haste, dir);
    const r = rotuloSprite(item.nome); r.position.y = item.altura + 0.35; g.add(r);
  }
  g.position.set(item.x, 0, item.z);
  g.rotation.y = item.tipo === 'luz' && item.mira ? 0 : rad(item.rot);
  return g;
}

function descartar(g: any) {
  g.traverse((o: any) => { if (!o.userData.fixa) o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } });
}

function reconstruirCena() {
  while (grupoItens.children.length) descartar(grupoItens.children.pop());
  estado.itens.forEach((it) => grupoItens.add(construir(it)));
  desenharRotas(); desenharEixo(); preencherEixo();
  desenharLista();
  desenharProps();
}

const contar = (tipo: Tipo) => estado.itens.filter((i) => i.tipo === tipo).length + 1;
const PADROES: Record<Tipo, () => Partial<Item>> = {
  ator: () => ({ tipo: 'ator', nome: `${t('ator')} ${contar('ator')}`, altura: 1.7, cor: ['#8a4b40', '#44566a', '#5d6350', '#7a6a55', '#4a4650'][contar('ator') % 5] }),
  objeto: () => ({ tipo: 'objeto', nome: `${t('objeto')} ${contar('objeto')}`, largura: 1, altura: 0.75, profundidade: 0.6, cor: '#6b5a48' }),
  luz: () => ({ tipo: 'luz', nome: `${t('luz')} ${contar('luz')}`, altura: 2.6, kelvin: 3200, intensidade: 2.5, abertura: 35 }),
};
function adicionar(tipo: Tipo, extra: Partial<Item> = {}) {
  const it = { id: proximoId++, x: 0, z: 0, rot: 0, ...PADROES[tipo](), ...extra } as Item;
  estado.itens.push(it);
  selecionado = it.id;
  reconstruirCena();
  salvarLocal();
}

function areaDaJanela() {
  const v = $('vCam');
  const W = v.clientWidth, H = v.clientHeight, A = O.PROPORCOES[estado.camera.proporcao];
  return W / H > A ? { w: H * A, h: H, W, H } : { w: W, h: W / A, W, H };
}

function atualizarSol() {
  const s = estado.sol;
  if (!s.ativo) { sol.intensity = 0; hemisferio.intensity = 0.07; leitura && (leitura.sol = null); return null; }
  const [a, m, d] = s.data.split('-').map(Number), [hh, mm] = s.hora.split(':').map(Number);
  const quando = new Date(Date.UTC(a, m - 1, d, hh - s.fuso, mm));
  const p = posicaoDoSol(quando, s.lat, s.lon);
  const fase = faseDaLuz(p.elevacao);
  const [dx, dy, dz] = direcaoNaCena(p, s.norte);
  sol.position.set(dx * 30, dy * 30, dz * 30);
  sol.target.position.set(0, 0, 0);
  sol.color = kelvinParaCor(fase === 'hora-dourada' ? 2600 : fase === 'hora-azul' ? 9000 : 5600);
  sol.intensity = p.elevacao <= 0 ? 0 : Math.min(2.6, 0.5 + p.elevacao / 18);
  hemisferio.intensity = fase === 'noite' ? 0.08 : fase === 'hora-azul' ? 0.25 : 0.45;
  bussola.setDirection(new THREE.Vector3(Math.sin(rad(-s.norte)), 0, -Math.cos(rad(-s.norte))));
  return { elevacao: p.elevacao, azimute: p.azimute, fase };
}

function atualizarCamera() {
  const c = estado.camera;
  const A = O.PROPORCOES[c.proporcao];
  const fov = O.campoDeVisao(c.focal, sensorDe(c.sensor), A, squeeze());
  const pos = new THREE.Vector3(c.x, c.altura, c.z);
  const euler = new THREE.Euler(rad(c.tilt), rad(c.pan), rad(c.roll), 'YXZ');
  [camFilme, camOtica, corpoCamera].forEach((o) => { o.position.copy(pos); o.rotation.copy(euler); });
  const j = areaDaJanela();
  camFilme.aspect = j.W / j.H;
  camFilme.fov = (2 * Math.atan(Math.tan(rad(fov.vertical) / 2) * (j.H / j.h)) * 180) / Math.PI;
  camFilme.updateProjectionMatrix();
  camOtica.fov = fov.vertical; camOtica.aspect = A;
  camOtica.updateProjectionMatrix(); camOtica.updateMatrixWorld();
  $('janela').style.width = j.w + 'px';
  $('janela').style.height = j.h + 'px';
  const d = 6, th = Math.tan(rad(fov.vertical) / 2) * d, tw = th * A;
  const cantos = [[-tw, th], [tw, th], [tw, -th], [-tw, -th]].map(([x, y]) => new THREE.Vector3(x, y, -d));
  const pts: any[] = [];
  cantos.forEach((p, i) => pts.push(new THREE.Vector3(), p, p, cantos[(i + 1) % 4]));
  piramide.geometry.setFromPoints(pts);
  piramide.position.copy(pos); piramide.rotation.copy(euler);
  leitura = { fov, sujeito: sujeito(fov.vertical), ff: O.focalEquivalenteFF(c.focal, sensorDe(c.sensor), A, squeeze()), sol: atualizarSol() };
  desenharHud(); mostrarFoco();
}

function atorEmFoco(): Item | undefined {
  const nome = leitura?.sujeito?.nome;
  const atores = estado.itens.filter((i) => i.tipo === 'ator');
  return atores.find((a) => a.nome === nome) ?? atores[0];
}

function luzesNoSet() {
  return estado.itens.filter((i) => i.tipo === 'luz').map((l) => ({ funcao: l.funcao, x: l.x, z: l.z, altura: l.altura, intensidade: l.intensidade!, kelvin: l.kelvin!, difusa: l.difusa }));
}

function razaoAtual() {
  const a = atorEmFoco();
  if (!a) return null;
  return razaoDeContraste(luzesNoSet(), { x: a.x, y: alturaDaCabeca(a) - 0.12, z: a.z }, { x: estado.camera.x, z: estado.camera.z });
}

function contrasteAtual() {
  const r = razaoAtual();
  if (!r) return '';
  if (!isFinite(r.razao)) return t('semPreenchimento');
  return `${fmt(r.razao, 1)}:1 (${fmt(r.stops, 1)} stops)`;
}

function montarEsquema(nome: string) {
  const a = atorEmFoco();
  if (!a) { avisar(t('precisaAtor')); return; }
  estado.itens = estado.itens.filter((i) => !(i.tipo === 'luz' && i.funcao));
  for (const d of ESQUEMAS[nome]) {
    const pos = posicionar(d, a, { x: estado.camera.x, z: estado.camera.z });
    estado.itens.push({ id: proximoId++, tipo: 'luz', nome: t('funcao-' + d.funcao), ...pos, rot: 0, altura: d.altura, kelvin: d.kelvin, intensidade: d.intensidade, abertura: d.abertura, funcao: d.funcao, difusa: d.difusa, mira: [a.x, alturaDaCabeca(a) - 0.12, a.z] });
  }
  selecionado = null;
  reconstruirCena(); atualizarCamera(); salvarLocal();
}

function luzesDoPlano(): Plano['luzes'] {
  const a = atorEmFoco(), luzes = estado.itens.filter((i) => i.tipo === 'luz');
  if (!luzes.length) return undefined;
  const base = a ? Math.atan2(estado.camera.x - a.x, estado.camera.z - a.z) : 0;
  return luzes.map((l) => {
    const dx = l.x - (a?.x ?? 0), dz = l.z - (a?.z ?? 0);
    let ang = ((Math.atan2(dx, dz) - base) * 180) / Math.PI;
    ang = ((ang + 540) % 360) - 180;
    return { id: String(l.id), tipo: l.funcao ?? 'principal', angulo: Math.round(ang), altura: l.altura, distancia: +Math.hypot(dx, dz).toFixed(2), intensidade: l.intensidade!, kelvin: l.kelvin!, difusa: l.difusa };
  });
}

function svgDaPlanta() {
  const c = estado.camera;
  return diagramaSvg(estado.itens.map((i) => ({ ...i, corLuz: i.tipo === 'luz' ? '#' + kelvinParaCor(i.kelvin!).getHexString() : undefined })), { x: c.x, z: c.z, pan: c.pan, hfov: leitura?.fov.horizontal ?? 40, rotulo: `${c.focal} mm` },
    `${t('plantaDeLuz')} · ${obterProjeto().titulo}${contrasteAtual() ? ' · ' + contrasteAtual() : ''}`,
    (i) => `${i.nome} · ${i.kelvin} K${i.funcao === 'preenchimento' || i.funcao === 'janela' || i.funcao === 'pratico' ? ' · ' + t('difusa') : ''}`,
    { comodo: estado.comodo.ativo ? estado.comodo : undefined, rota: estado.movimento.inicio && estado.movimento.fim ? Array.from({ length: 24 }, (_, k) => { const [x, z] = interpolarRota(rotaAtual(), k / 23); return [x, z] as [number, number]; }) : undefined, andam: quemAnda(), planos: obterProjeto().planos.flatMap((pl, n) => (pl.posicao && pl.rotacao ? [{ n: n + 1, x: pl.posicao[0], z: pl.posicao[2], pan: pl.rotacao[0] }] : [])) });
}

function sujeito(fovV: number) {
  let melhor: { nome: string; prof: number } | null = null;
  estado.itens.filter((i) => i.tipo === 'ator').forEach((a) => {
    const p = new THREE.Vector3(a.x, alturaDaCabeca(a) - a.altura * 0.2, a.z);
    const ndc = p.clone().project(camOtica);
    if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1.15 || ndc.z > 1 || ndc.z < -1) return;
    const prof = -p.clone().applyMatrix4(camOtica.matrixWorldInverse).z;
    if (prof <= 0.1) return;
    if (!melhor || prof < melhor.prof) melhor = { nome: a.nome, prof };
  });
  if (!melhor) return null;
  const m = melhor as { nome: string; prof: number };
  return { nome: m.nome, distancia: m.prof, plano: O.tipoDePlano(O.alturaDoQuadro(m.prof, fovV)) };
}

const fmt = (n: number, d = 1) => n.toLocaleString(idiomaAtual() === 'pt' ? 'pt-BR' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const nomePlano = (p: string | null) => (p ? t('plano-' + p) : t('semAtor'));

function desenharHud() {
  if (!leitura) return;
  const l = leitura, s = l.sujeito;
  $('hud').innerHTML = [
    s ? `<span><b>${nomePlano(s.plano)}</b>, ${esc(s.nome)} ${t('a')} ${fmt(s.distancia)} m</span>` : `<span>${t('nenhumAtor')}</span>`,
    `<span>${fmt(l.ff, 0)} mm FF${squeeze() > 1 ? `, ${t('anamorfica')} ${squeeze()}x` : ''}</span>`,
    `<span>HFOV ${fmt(l.fov.horizontal)}°</span>`,
    contrasteAtual() ? `<span>${t('contraste')} ${contrasteAtual()}</span>` : '',
    estado.camera.desfoque ? `<span>T${estado.camera.abertura}, ${textoDaZona()}</span>` : '',
    cruza(estado.camera.x, estado.camera.z) ? `<span class="alerta">${t('cruzouEixo')}</span>` : '',
    l.sol ? `<span>${t('sol')} ${fmt(l.sol.elevacao, 0)}°, ${t('fase-' + l.sol.fase)}</span>` : '',
  ].join('');
}

const CONTROLES: [keyof CameraEstado, string, (v: number) => string][] = [
  ['focal', 'oFocal', (v) => v + ' mm'],
  ['altura', 'oAltura', (v) => fmt(+v, 2) + ' m'],
  ['pan', 'oPan', (v) => v + '°'],
  ['tilt', 'oTilt', (v) => v + '°'],
  ['roll', 'oRoll', (v) => v + '°'],
];
const REGUAS = [
  criarRegua($<HTMLInputElement>('focal'), focal(() => serie().focais)),
  criarRegua($<HTMLInputElement>('altura'), linear(0.2, 6, 0.1, 0.5, 90)),
  criarRegua($<HTMLInputElement>('pan'), linear(-180, 180, 5, 45, 2.4)),
  criarRegua($<HTMLInputElement>('tilt'), linear(-60, 60, 2, 10, 5)),
  criarRegua($<HTMLInputElement>('roll'), linear(-30, 30, 1, 5, 8)),
];

const zonaAtual = () => zonaNitida(estado.camera.focal, estado.camera.abertura, estado.camera.foco, circuloDeConfusao(sensorDe(estado.camera.sensor)));
const textoDaZona = () => { const z = zonaAtual(); return isFinite(z.longe) ? t('zonaNitida', { a: fmt(z.perto, 2), b: fmt(z.longe, 2) }) : t('zonaInfinita', { a: fmt(z.perto, 2) }); };

function preencherEixo() {
  const atores = estado.itens.filter((i) => i.tipo === 'ator'), par = paresDoEixo();
  for (const [id, atual] of [['eixoA', par?.[0]], ['eixoB', par?.[1]]] as const) {
    const s = $<HTMLSelectElement>(id);
    s.innerHTML = atores.map((a) => `<option value="${esc(a.id)}">${esc(a.nome)}</option>`).join('');
    if (atual) s.value = String(atual.id);
    s.disabled = !par;
  }
  for (const id of ['eixoAtivo', 'montarCobertura', 'inverterLado']) ($(id) as HTMLButtonElement).disabled = !par;
  $<HTMLInputElement>('eixoAtivo').checked = estado.eixo.ativo && !!par;
  $('inverterLado').hidden = !estado.eixo.ativo || !par;
  $('eixoEstado').textContent = par ? '' : t('eixoFalta');
}

function preencherSelects() {
  const camSel = $<HTMLSelectElement>('sensor');
  camSel.innerHTML = `<optgroup label="${t('camerasCinema')}">${O.CAMERAS.map((c) => `<option value="${c.id}">${c.nome}</option>`).join('')}</optgroup><optgroup label="${t('formatos')}">${Object.keys(O.SENSORES).map((n) => `<option value="${n}">${n === 'Micro Quatro Terços' ? t('microQuatroTercos') : n}</option>`).join('')}</optgroup>`;
  $<HTMLSelectElement>('lente').innerHTML = O.LENTES.map((l) => `<option value="${l.id}">${l.id === 'livre' ? t('zoomLivre') : l.nome}</option>`).join('');
  $<HTMLSelectElement>('proporcao').innerHTML = Object.keys(O.PROPORCOES).map((n) => `<option>${n}</option>`).join('');
  $<HTMLSelectElement>('lugar').innerHTML = Object.keys(LUGARES).map((k) => `<option value="${k}">${t('lugar-' + k)}</option>`).join('') + `<option value="outro">${t('lugar-outro')}</option>`;
  sincronizarControles(); mostrarDia();
}

function sincronizarControles() {
  CONTROLES.forEach(([id, saida, f]) => { $<HTMLInputElement>(id).value = String(estado.camera[id]); $(saida).textContent = f(estado.camera[id] as number); });
  REGUAS.forEach((r) => r.sincronizar());
  $<HTMLSelectElement>('sensor').value = estado.camera.sensor;
  $<HTMLSelectElement>('lente').value = estado.camera.lente;
  $<HTMLSelectElement>('proporcao').value = estado.camera.proporcao;
  $<HTMLInputElement>('desfoque').checked = estado.camera.desfoque;
  $<HTMLSelectElement>('abertura').value = String(estado.camera.abertura);
  $<HTMLInputElement>('foco').value = String(estado.camera.foco);
  const co = estado.comodo;
  $<HTMLInputElement>('comodoAtivo').checked = co.ativo;
  $('comodoCampos').hidden = !co.ativo;
  for (const [id, k] of [['comodoL', 'largura'], ['comodoP', 'profundidade'], ['comodoA', 'altura']] as const) $<HTMLInputElement>(id).value = String(co[k]);
  const s = estado.sol;
  $<HTMLInputElement>('solAtivo').checked = s.ativo;
  $('solCampos').hidden = !s.ativo;
  $<HTMLSelectElement>('lugar').value = s.lugar;
  $<HTMLInputElement>('lat').value = String(s.lat); $<HTMLInputElement>('lon').value = String(s.lon); $<HTMLInputElement>('fuso').value = String(s.fuso);
  $('coordenadas').hidden = s.lugar !== 'outro';
  $<HTMLInputElement>('data').value = s.data; $<HTMLInputElement>('hora').value = s.hora;
  $<HTMLInputElement>('norte').value = String(s.norte); $('oNorte').textContent = s.norte + '°';
  $<HTMLInputElement>('duracao').value = String(estado.movimento.duracao);
  const pronto = !!(estado.movimento.inicio && estado.movimento.fim);
  $('estadoMov').textContent = pronto ? textoDoEquipamento() : estado.movimento.inicio ? t('movFalta') : quemAnda().length ? t('movAtores') : '';
  ($('tocar') as HTMLButtonElement).disabled = !pronto && !quemAnda().length;
  ($('marcarPonto') as HTMLButtonElement).disabled = !estado.movimento.inicio;
}

CONTROLES.forEach(([id, saida, f]) => $(id).addEventListener('input', (e) => {
  let v = +(e.target as HTMLInputElement).value;
  if (id === 'focal') v = O.focalMaisProxima(serie(), v);
  (estado.camera as any)[id] = v;
  $(saida).textContent = f(v);
  atualizarCamera(); salvarLocal();
}));
(['sensor', 'lente', 'proporcao'] as const).forEach((id) => $(id).addEventListener('change', (e) => {
  estado.camera[id] = (e.target as HTMLSelectElement).value;
  if (id === 'lente') { estado.camera.focal = O.focalMaisProxima(serie(), estado.camera.focal); if (squeeze() > 1) estado.camera.proporcao = '2.39:1'; sincronizarControles(); }
  atualizarCamera(); salvarLocal();
}));

$('mirar').addEventListener('click', () => {
  const it = estado.itens.find((i) => i.id === selecionado);
  if (!it) return;
  const c = estado.camera;
  const alvoY = it.tipo === 'ator' ? alturaDaCabeca(it) - it.altura * 0.1 : (it.altura || 1) * 0.6;
  const dx = it.x - c.x, dz = it.z - c.z, dy = alvoY - c.altura;
  c.pan = Math.round((Math.atan2(-dx, -dz) * 180) / Math.PI);
  c.tilt = Math.round((Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI);
  sincronizarControles(); atualizarCamera(); salvarLocal();
});

const pose = (): Pose => { const { x, z, altura, pan, tilt, roll, focal } = estado.camera; return { x, z, altura, pan, tilt, roll, focal }; };
const vetor = (p: Pose) => [p.x, p.z, p.altura, p.pan, p.tilt, p.roll, p.focal];
const rotaAtual = () => [estado.movimento.inicio!, ...(estado.movimento.pontos ?? []), estado.movimento.fim!].map(vetor);
const emEspaco = ([x, z, y, ...r]: number[]) => [x, y, z, ...r];
const equipamentoAtual = () => equipamento(rotaAtual().map(emEspaco), estado.movimento.duracao, estado.comodo.ativo ? estado.comodo : null);
function textoDoEquipamento() {
  const e = equipamentoAtual(), partes = [t('equip-' + e.tipo, { m: e.trilho })];
  if (e.tipo === 'trilho' || e.tipo === 'grua') partes.push(t('equipPercurso', { p: fmt(e.percurso), v: fmt(e.velocidade) }));
  if (e.tipo === 'grua') partes.push(t('equipSubida', { s: fmt(e.subida) }));
  if (e.velocidade > 1.5) partes.push(t('equipRapido'));
  if (e.folga !== null) partes.push(e.folga < 0 ? t('equipNaoCabe') : e.folga < 0.4 ? t('equipJusto', { f: fmt(e.folga, 2) }) : t('equipCabe'));
  return partes.join(' ');
}
function desenharTrajeto() {
  esvaziar(grupoTrilho);
  const { inicio, fim } = estado.movimento;
  trajeto.visible = !!(inicio && fim);
  if (!inicio || !fim) return;
  const pts = Array.from({ length: 24 }, (_, i) => { const [x, z, y] = interpolarRota(rotaAtual(), i / 23); return new THREE.Vector3(x, y, z); });
  trajeto.geometry.setFromPoints(pts);
  trajeto.computeLineDistances();
  if (equipamentoAtual().tipo !== 'trilho') return;
  for (const l of [-0.31, 0.31]) {
    const p2 = pts.map((p, i) => { const d = pts[Math.min(23, i + 1)].clone().sub(pts[Math.max(0, i - 1)]); d.y = 0; d.normalize(); return new THREE.Vector3(p.x - d.z * l, 0.03, p.z + d.x * l); });
    grupoTrilho.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(p2), new THREE.LineBasicMaterial({ color: 0xb4b4b4 })));
  }
  noSet(grupoTrilho);
}
$('marcarPonto').addEventListener('click', () => { (estado.movimento.pontos ??= []).push(pose()); desenharTrajeto(); sincronizarControles(); salvarLocal(); avisar(t('pontoMarcado', { n: estado.movimento.pontos.length })); });
$('marcarInicio').addEventListener('click', () => { estado.movimento.inicio = pose(); estado.movimento.pontos = []; desenharTrajeto(); sincronizarControles(); salvarLocal(); });
$('marcarFim').addEventListener('click', () => { estado.movimento.fim = pose(); desenharTrajeto(); sincronizarControles(); salvarLocal(); });
$('limparMov').addEventListener('click', () => { estado.movimento.inicio = estado.movimento.fim = null; estado.movimento.pontos = []; desenharTrajeto(); sincronizarControles(); salvarLocal(); });
$('duracao').addEventListener('change', (e) => { estado.movimento.duracao = Math.max(0.5, +(e.target as HTMLInputElement).value || 4); sincronizarControles(); salvarLocal(); });
$('tocar').addEventListener('click', () => {
  const { inicio, fim, duracao } = estado.movimento, rota = inicio && fim ? rotaAtual() : null, andam = quemAnda();
  if (!rota && !andam.length) return;
  const meu = tocando = ++vez, t0 = performance.now();
  const passo = () => {
    if (meu !== tocando) return;
    const k = (performance.now() - t0) / (duracao * 1000);
    if (rota) {
      const [x, z, altura, pan, tilt, roll, focal] = interpolarRota(rota, k);
      Object.assign(estado.camera, { x, z, altura, pan, tilt, roll, focal: Math.round(focal) });
      sincronizarControles(); atualizarCamera();
    }
    posicionarAtores(andam, Math.min(1, k));
    if (k < 1) requestAnimationFrame(passo);
    else { tocando = 0; setTimeout(() => { if (!tocando) posicionarAtores([], 0); }, 600); }
  };
  passo();
});

$('solAtivo').addEventListener('change', (e) => { estado.sol.ativo = (e.target as HTMLInputElement).checked; sincronizarControles(); atualizarCamera(); mostrarDia(); salvarLocal(); });
$('lugar').addEventListener('change', (e) => {
  const v = (e.target as HTMLSelectElement).value;
  estado.sol.lugar = v;
  if (LUGARES[v]) { [estado.sol.lat, estado.sol.lon, estado.sol.fuso] = LUGARES[v]; fusoDoLugar(); }
  sincronizarControles(); atualizarCamera(); mostrarDia(); salvarLocal();
});
(['lat', 'lon', 'fuso', 'data', 'hora', 'norte'] as const).forEach((id) => $(id).addEventListener('input', (e) => {
  const v = (e.target as HTMLInputElement).value;
  (estado.sol as any)[id] = id === 'data' || id === 'hora' ? v : +v;
  if (id === 'norte') $('oNorte').textContent = v + '°';
  if (id === 'data') fusoDoLugar();
  atualizarCamera(); mostrarDia(); salvarLocal();
}));
function irParaHora(qual: 'meio' | 'dourada') {
  const s = estado.sol, [a, m, d] = s.data.split('-').map(Number);
  const r = resumoDoDia(a, m, d, s.lat, s.lon, s.fuso);
  const minutos = qual === 'meio' ? r.meioDia : r.por !== null ? r.por - 40 : r.meioDia + 720;
  s.hora = hhmm(minutos).padStart(5, '0');
  $<HTMLInputElement>('hora').value = s.hora;
  atualizarCamera(); salvarLocal();
}
$('irMeioDia').addEventListener('click', () => irParaHora('meio'));
$('irDourada').addEventListener('click', () => irParaHora('dourada'));

const CORES_TIPO: Record<string, string> = { luz: '#ffcf5a', objeto: '#8a7a68' };
function desenharLista() {
  const ul = $('lista');
  ul.innerHTML = '';
  estado.itens.forEach((it) => {
    const li = document.createElement('li');
    li.className = it.id === selecionado ? 'sel' : '';
    li.innerHTML = `<i style="background:${esc(it.tipo === 'ator' ? it.cor : CORES_TIPO[it.tipo])}"></i>${esc(it.nome)}`;
    li.onclick = () => { selecionado = it.id; desenharLista(); desenharProps(); };
    ul.appendChild(li);
  });
}

const CAMPOS: Record<Tipo, [keyof Item, string, number, number, number, string][]> = {
  ator: [['altura', 'altura', 1.0, 2.1, 0.01, 'm'], ['rot', 'direcao', -180, 180, 1, '°']],
  objeto: [['largura', 'largura', 0.2, 6, 0.05, 'm'], ['profundidade', 'profundidade', 0.2, 6, 0.05, 'm'], ['altura', 'altura', 0.1, 3, 0.05, 'm'], ['rot', 'direcao', -180, 180, 1, '°']],
  luz: [['altura', 'altura', 0.5, 6, 0.05, 'm'], ['rot', 'direcao', -180, 180, 1, '°'], ['kelvin', 'temperatura', 1800, 9000, 100, 'K'], ['intensidade', 'intensidade', 0, 8, 0.1, ''], ['abertura', 'abertura', 10, 70, 1, '°']],
};
function desenharProps() {
  const box = $('props');
  const it = estado.itens.find((i) => i.id === selecionado);
  ['mirar', 'duplicar', 'remover'].forEach((b) => { ($(b) as HTMLButtonElement).disabled = !it; });
  if (!it) { box.innerHTML = ''; return; }
  let h = `<div class="campo"><label for="pNome">${t('nome')}</label><input type="text" id="pNome" value="${esc(it.nome)}" class="largura-total"></div>`;
  CAMPOS[it.tipo].forEach(([k, rot, min, max, passo, un]) => {
    h += `<div class="campo"><label for="p-${String(k)}">${t(rot)}</label><input type="range" id="p-${String(k)}" data-k="${String(k)}" min="${min}" max="${max}" step="${passo}" value="${esc(it[k])}"><output>${esc(it[k])}${un ? ' ' + un : ''}</output></div>`;
  });
  const escolha = (k: string, opcoes: string[], valor: string) => `<div class="campo"><label for="p-${k}">${t(k)}</label><select id="p-${k}" data-op="${k}" class="largura-total">${opcoes.map((o) => `<option value="${o}" ${o === valor ? 'selected' : ''}>${t(`${k}-${o}`)}</option>`).join('')}</select></div>`;
  if (it.tipo === 'ator') h += escolha('pose', POSES, poseDe(it)) + escolha('corpo', CORPOS, corpoDe(it)) + `<div class="campo"><label for="pPele">${t('pele')}</label><input type="color" id="pPele" value="${esc(it.pele ?? PELE[corpoDe(it)])}" class="largura-total"></div>`;
  if (it.tipo === 'ator') h += `<div class="botoes"><button id="pAndar">${t(it.vaiPara ? 'pararDeAndar' : 'andar')}</button></div>` + (it.vaiPara ? `<p class="dica">${t('andarDica')}</p>` + [0, 1].map((k) => `<div class="campo"><label for="pAte${k}">${t(k ? 'ateFundo' : 'ateLado')}</label><input type="range" id="pAte${k}" data-ate="${k}" min="-8" max="8" step="0.1" value="${esc(it.vaiPara![k])}"><output>${esc(it.vaiPara![k])} m</output></div>`).join('') : '');
  if (it.tipo === 'objeto' && !it.modelo) h += escolha('forma', FORMAS, it.forma ?? 'caixa');
  if (it.tipo !== 'luz' && !it.modelo) h += `<div class="campo"><label for="pCor">${t(it.tipo === 'ator' ? 'roupa' : 'cor')}</label><input type="color" id="pCor" value="${esc(it.cor)}" class="largura-total"></div>`;
  box.innerHTML = h;
  $('pAndar')?.addEventListener('click', () => {
    historico.registrar();
    if (it.vaiPara) delete it.vaiPara;
    else { const a = rad(it.rot); it.vaiPara = [+(it.x - Math.sin(a) * 2).toFixed(1), +(it.z - Math.cos(a) * 2).toFixed(1)]; it.pose = 'andando'; }
    atualizarItem(it); desenharProps(); sincronizarControles();
  });
  box.querySelectorAll<HTMLInputElement>('input[data-ate]').forEach((inp) => inp.addEventListener('input', () => { it.vaiPara![+inp.dataset.ate!] = +inp.value; (inp.nextElementSibling as HTMLElement).textContent = inp.value + ' m'; desenharRotas(); salvarLocal(); }));
  box.querySelectorAll<HTMLInputElement>('input[data-k]').forEach((inp) => inp.addEventListener('input', () => {
    const un = CAMPOS[it.tipo].find(([k]) => k === inp.dataset.k)![5];
    (it as any)[inp.dataset.k!] = +inp.value;
    (inp.nextElementSibling as HTMLElement).textContent = inp.value + (un ? ' ' + un : '');
    atualizarItem(it);
  }));
  box.querySelectorAll<HTMLSelectElement>('select[data-op]').forEach((sel) => sel.addEventListener('change', () => { (it as any)[sel.dataset.op!] = sel.value; atualizarItem(it); }));
  $('pPele')?.addEventListener('input', (e) => { it.pele = (e.target as HTMLInputElement).value; atualizarItem(it); });
  $('pNome').addEventListener('change', (e) => { it.nome = (e.target as HTMLInputElement).value.trim() || it.nome; atualizarItem(it); desenharLista(); });
  $('pCor')?.addEventListener('input', (e) => { it.cor = (e.target as HTMLInputElement).value; atualizarItem(it); desenharLista(); });
}
function atualizarItem(it: Item) {
  const i = grupoItens.children.findIndex((g: any) => g.userData.item === it);
  if (i >= 0) { const velho = grupoItens.children[i]; grupoItens.remove(velho); descartar(velho); }
  grupoItens.add(construir(it));
  desenharRotas(); desenharEixo();
  atualizarCamera(); salvarLocal();
}
document.querySelectorAll<HTMLElement>('[data-add]').forEach((b) => b.addEventListener('click', () => {
  historico.registrar();
  const r = 1.5 + Math.random(), a = Math.random() * Math.PI * 2;
  adicionar(b.dataset.add as Tipo, { x: +(Math.cos(a) * r).toFixed(2), z: +(Math.sin(a) * r).toFixed(2) });
  atualizarCamera();
  historico.registrar();
}));
function remover() {
  if (!estado.itens.some((i) => i.id === selecionado)) return;
  historico.registrar();
  estado.itens = estado.itens.filter((i) => i.id !== selecionado);
  selecionado = null;
  reconstruirCena(); atualizarCamera(); salvarLocal();
  historico.registrar();
}
function duplicar() {
  const it = estado.itens.find((i) => i.id === selecionado);
  if (!it) return;
  historico.registrar();
  const { id, ...resto } = structuredClone(it);
  adicionar(it.tipo, { ...resto, x: +(it.x + 0.5).toFixed(2), z: +(it.z + 0.3).toFixed(2) });
  atualizarCamera();
  historico.registrar();
}
$('remover').addEventListener('click', remover);
$('duplicar').addEventListener('click', duplicar);
$('cenaVazia').addEventListener('click', () => {
  historico.registrar();
  cenaDeExemplo = false;
  selecionado = null;
  estado.itens = [];
  estado.referencia = null;
  estado.movimento = { ...estado.movimento, inicio: null, pontos: [], fim: null };
  tudoDeNovo(); salvarLocal();
  historico.registrar();
});

const ray = new THREE.Raycaster();
ray.layers.enableAll();
const planoChao = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let arrasto: any = null;
function pontoNoChao(e: PointerEvent) {
  const r = $('cSet').getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camSet);
  return ray;
}
$('cSet').addEventListener('pointerdown', (e) => {
  $('cSet').setPointerCapture(e.pointerId);
  pontoNoChao(e);
  const hit = ray.intersectObjects([corpoCamera, ...grupoRotas.children, ...grupoItens.children], true).find((h: any) => h.object.type === 'Mesh');
  if (hit) {
    let o = hit.object;
    while (o.parent && o !== corpoCamera && !o.userData.item) o = o.parent;
    const p = ray.ray.intersectPlane(planoChao, new THREE.Vector3());
    if (o === corpoCamera) arrasto = { tipo: 'camera', dx: estado.camera.x - p.x, dz: estado.camera.z - p.z };
    else {
      const it = o.userData.item;
      selecionado = it.id; desenharLista(); desenharProps();
      arrasto = o.userData.destino ? { tipo: 'destino', it, dx: it.vaiPara[0] - p.x, dz: it.vaiPara[1] - p.z } : { tipo: 'item', it, g: o, dx: it.x - p.x, dz: it.z - p.z };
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
  else if (arrasto.tipo === 'destino') { arrasto.it.vaiPara = [x, z]; desenharRotas(); }
  else { arrasto.it.x = x; arrasto.it.z = z; arrasto.g.position.set(x, 0, z); desenharRotas(); desenharEixo(); }
  atualizarCamera();
});
const soltar = () => { if (arrasto && arrasto.tipo !== 'orbita') { salvarLocal(); if (arrasto.tipo === 'destino') desenharProps(); } arrasto = null; };
$('cSet').addEventListener('pointerup', soltar);
$('cSet').addEventListener('pointercancel', soltar);
$('cSet').addEventListener('wheel', (e) => {
  e.preventDefault();
  orbita.dist = Math.min(40, Math.max(3, orbita.dist * (1 + Math.sign(e.deltaY) * 0.1)));
  atualizarOrbita();
}, { passive: false });

const desfoqueCam = criarDesfoque(rCam);
/** Raio do borrão no infinito, em pixels, para um quadro de `largura` pixels. */
const escalaDoBorrao = (focalMm: number, abertura: number, foco: number, sensor: O.Sensor, proporcao: number, anamorfico: number, largura: number) => (borrao(focalMm, abertura, foco, 1e6) / O.areaUtil(sensor, proporcao, anamorfico)[0]) * largura * 0.5;
function renderFilme() {
  const c = estado.camera;
  if (!c.desfoque || !$('sem3d').hidden) { rCam.render(cena, camFilme); return; }
  const j = areaDaJanela(), pr = $<HTMLCanvasElement>('cCam').width / Math.max(1, j.W);
  desfoqueCam.desenhar(cena, camFilme, c.foco, escalaDoBorrao(c.focal, c.abertura, c.foco, sensorDe(c.sensor), O.PROPORCOES[c.proporcao], squeeze(), j.w * pr));
}

function capturarQuadro() {
  renderFilme();
  const j = areaDaJanela(), fonte = $<HTMLCanvasElement>('cCam'), escala = fonte.width / j.W;
  const cv = document.createElement('canvas');
  cv.width = 960; cv.height = Math.round(960 / O.PROPORCOES[estado.camera.proporcao]);
  cv.getContext('2d')!.drawImage(fonte, ((j.W - j.w) / 2) * escala, ((j.H - j.h) / 2) * escala, j.w * escala, j.h * escala, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/jpeg', 0.85);
}

function salvarPlano(nome?: string) {
  const { inicio, fim, duracao } = estado.movimento, agora = { ...estado.camera };
  if (inicio && fim) { Object.assign(estado.camera, inicio); atualizarCamera(); }
  const l = leitura!, c = { ...estado.camera }, p = obterProjeto();
  const plano: Plano = {
    id: novoId('plano'),
    nome: nome ?? `${t('plano')} ${p.planos.length + 1}`,
    camera: nomeDoSensor(c.sensor), sensor: { largura: sensorDe(c.sensor)[0], altura: sensorDe(c.sensor)[1] },
    lente: serie().id === 'livre' ? undefined : serie().nome, anamorfico: squeeze() > 1 ? squeeze() : undefined,
    focal: c.focal, proporcao: O.PROPORCOES[c.proporcao], posicao: [c.x, c.altura, c.z], rotacao: [c.pan, c.tilt, c.roll],
    tipo: l.sujeito?.plano ?? undefined, sujeito: l.sujeito?.nome, hfov: +l.fov.horizontal.toFixed(2),
    luzes: luzesDoPlano(), escala: l.sujeito?.plano ?? undefined,
    movimento: inicio && fim ? { posicao: [fim.x, fim.altura, fim.z], rotacao: [fim.pan, fim.tilt, fim.roll], focal: fim.focal, duracao } : null,
    quadro: capturarQuadro(),
  };
  if (inicio && fim) { Object.assign(estado.camera, agora); atualizarCamera(); }
  const novo = addToProject(p, 'planos', plano), andam = quemAnda(), extras = (novo.extras ?? {}) as Record<string, any>;
  const dados = { foco: c.foco, abertura: c.abertura, desfoque: c.desfoque, pontos: inicio && fim ? (estado.movimento.pontos ?? []).map((q) => emEspaco(vetor(q))) : [], andam };
  novo.extras = { ...extras, planos3d: { ...(extras.planos3d ?? {}), [plano.id]: dados } };
  if (andam.length && !plano.movimento) novo.extras.duracoes = { ...(extras.duracoes ?? {}), [plano.id]: duracao };
  atualizarProjeto(novo);
  $('storyboard').scrollLeft = 1e6;
}
$('salvarPlano').addEventListener('click', () => salvarPlano());

interface Dados3d { foco: number; abertura: number; desfoque: boolean; pontos: number[][]; andam: Andar[] }
const par = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
/** O que a Previs guarda a mais sobre um plano. O projeto pode ter vindo de outra pessoa, então tudo é conferido. */
function dados3d(pl: Plano): Dados3d {
  const todos = obterProjeto().extras?.planos3d as Record<string, any> | undefined, d = todos && Object.hasOwn(todos, pl.id) ? todos[pl.id] : null;
  return {
    foco: Number.isFinite(d?.foco) && d.foco > 0 ? d.foco : 3, abertura: ABERTURAS.includes(d?.abertura) ? d.abertura : 2.8, desfoque: d?.desfoque === true,
    pontos: Array.isArray(d?.pontos) ? d.pontos.filter((q: unknown) => Array.isArray(q) && q.length === 7 && q.every(Number.isFinite)).slice(0, 20) : [],
    andam: Array.isArray(d?.andam) ? d.andam.filter((a: any) => a && Number.isFinite(a.id) && par(a.de) && par(a.para)).slice(0, 50) : [],
  };
}
function rotaDoPlano(pl: Plano): number[][] {
  const focal = pl.focal ?? 35, m = pl.movimento, de = [...pl.posicao!, ...pl.rotacao!, focal];
  return m ? [de, ...dados3d(pl).pontos, [...m.posicao, ...m.rotacao, m.focal ?? focal]] : [de];
}

function legenda(p: Plano) {
  const linhas = [[p.focal ? `${p.focal} mm` : '', p.lente, p.camera, proporcaoTexto(p.proporcao)].filter(Boolean).join(' · ')];
  if (p.posicao && p.rotacao) linhas.push(`${t('altura').toLowerCase()} ${fmt(p.posicao[1], 2)} m · tilt ${p.rotacao[1]}° · pan ${p.rotacao[0]}°`);
  if (p.movimento) linhas.push(`${t('movimento')}: ${fmt(p.movimento.duracao, 1)} s`);
  if (p.luzes?.length) linhas.push(`${t('luz')}: ${[...new Set(p.luzes.map((x) => t('funcao-' + x.tipo).toLowerCase()))].join(', ')} · ${p.luzes[0].kelvin} K`);
  return linhas;
}
const proporcaoTexto = (v?: number) => Object.entries(O.PROPORCOES).find(([, x]) => Math.abs(x - (v ?? 0)) < 0.01)?.[0] ?? (v ? v.toFixed(2) + ':1' : '');

const tituloDoPlano = (pl: Plano, i: number) => `${i + 1}. ${/^(Plano|Shot) \d+$/.test(pl.nome) ? [nomePlano(pl.tipo ?? null), pl.sujeito].filter(Boolean).join(', ') : pl.nome}`;

function desenharStoryboard(p: Projeto) {
  const sb = $('storyboard');
  const planos = p.planos.filter((x) => x.quadro);
  sb.innerHTML = planos.length ? '' : `<span class="vazio">${t('storyVazio')}</span>`;
  planos.forEach((pl, i) => {
    const d = document.createElement('div');
    d.className = 'cartao';
    d.title = [t('voltarEnquadramento'), ...legenda(pl)].join('\n');
    d.innerHTML = `<img src="${imagem(pl.quadro)}" alt=""><div><button class="x" title="${t('remover')}">×</button><b>${esc(tituloDoPlano(pl, i))}</b><small>${esc(legenda(pl)[0])}</small>${pl.posicao && cruza(pl.posicao[0], pl.posicao[2]) ? `<small class="alerta">${t('cruzouEixo')}</small>` : ''}</div>`;
    d.onclick = (e) => {
      if ((e.target as HTMLElement).classList.contains('x')) { if (confirm(t('confirmarPlano'))) atualizarProjeto(removeFromProject(obterProjeto(), 'planos', pl.id)); return; }
      if (pl.posicao && pl.rotacao) {
        Object.assign(estado.camera, { x: pl.posicao[0], altura: pl.posicao[1], z: pl.posicao[2], pan: pl.rotacao[0], tilt: pl.rotacao[1], roll: pl.rotacao[2], focal: pl.focal ?? estado.camera.focal });
        const d = dados3d(pl); if (d.desfoque) Object.assign(estado.camera, { foco: d.foco, abertura: d.abertura, desfoque: true });
        sincronizarControles(); atualizarCamera(); salvarLocal();
      }
    };
    sb.appendChild(d);
  });
  ($('exportarPdf') as HTMLButtonElement).disabled = ($('abrirAnimatic') as HTMLButtonElement).disabled = !planos.length;
  ($('exportarCsv') as HTMLButtonElement).disabled = !planos.length;
  ($('exportarOtio') as HTMLButtonElement).disabled = !planos.length;
  ($('exportarUsd') as HTMLButtonElement).disabled = !planos.length;
  ($('verOrdem') as HTMLButtonElement).disabled = planos.length < 2;
  if (!$('ordem').hidden) mostrarOrdem();
}

$('exportarPdf').addEventListener('click', async () => {
  const p = obterProjeto(), planos = p.planos.filter((x) => x.quadro);
  if (!planos.length) { avisar(t('salveUm')); return; }
  const quadros = await Promise.all(planos.map((pl, i) => new Promise<{ jpeg: Uint8Array; largura: number; altura: number; titulo: string; linhas: string[] }>((ok) => {
    const im = new Image();
    im.onload = () => ok({ jpeg: dataUrlParaBytes(pl.quadro!), largura: im.naturalWidth, altura: im.naturalHeight, titulo: `${i + 1}. ${nomePlano(pl.tipo ?? null)}${pl.sujeito ? ' · ' + pl.sujeito : ''}`, linhas: legenda(pl) });
    im.src = pl.quadro!;
  })));
  const pdf = gerarPdf(`Storyboard — ${p.titulo}`, `${t('titulo-ferramenta')} · Projeto Lumière · ${new Date().toLocaleDateString(idiomaAtual() === 'pt' ? 'pt-BR' : 'en-US')}`, quadros);
  baixar(new Blob([pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), 'storyboard.pdf');
});

function alvoDoPlano(pl: Plano): [number, number, number] {
  const [x, y, z] = pl.posicao ?? [0, 1.6, 0], pan = rad(pl.rotacao?.[0] ?? 0);
  return [x - Math.sin(pan) * 3, y, z - Math.cos(pan) * 3];
}

function setups() {
  const planos = obterProjeto().planos.filter((x) => x.quadro);
  const ordem = shootingOrder(planos.map((pl) => ({ id: pl.id, posicao: pl.posicao, alvo: alvoDoPlano(pl), luzes: (pl.luzes ?? []).map((l) => [l.tipo, l.kelvin, Math.round(l.angulo / 15)]) })));
  return { planos, ordem };
}

function mostrarOrdem() {
  const { planos, ordem } = setups();
  const num = (id: string) => planos.findIndex((p) => p.id === id) + 1;
  $('ordem').innerHTML = `<p>${t('ordemDica', { n: planos.length, s: ordem.length })}</p><ol>${ordem.map((s) => `<li><b>${t('posicao')} ${s.numero}</b> · ${t('planos')} ${s.planos.map(num).join(', ')}</li>`).join('')}</ol>`;
}

function csv() {
  const { planos, ordem } = setups();
  const setupDe = (id: string) => ordem.find((s) => s.planos.includes(id))!.numero;
  const linhas = [[t('csvNum'), t('csvSetup'), t('csvEscala'), t('csvSujeito'), t('csvLente'), t('csvMov'), t('csvLuz'), t('csvNotas'), t('csvFoco')]];
  planos.forEach((pl, i) => linhas.push([String(i + 1), String(setupDe(pl.id)), nomePlano(pl.tipo ?? null), pl.sujeito ?? '', [pl.focal ? `${pl.focal} mm` : '', pl.lente].filter(Boolean).join(' '), pl.movimento ? `${fmt(pl.movimento.duracao, 1)} s` : '', (pl.luzes ?? []).map((l) => `${t('funcao-' + l.tipo)} ${l.kelvin}K`).join('; '), pl.notas ?? '', dados3d(pl).desfoque ? `T${dados3d(pl).abertura} · ${fmt(dados3d(pl).foco, 2)} m` : '']));
  return '\ufeff' + linhas.map((l) => l.map((c) => (/[;",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(';')).join('\r\n');
}

const duracaoDoPlano = (pl: Plano) => duracaoDe(pl, obterProjeto().extras?.duracoes);

function otioDosPlanos() {
  const { planos, ordem } = setups();
  let t = 0;
  const trechos = planos.map((pl, i) => {
    const d = duracaoDoPlano(pl), ini = t; t += d;
    return { inicio: ini, fim: t, nome: `${i + 1} · ${nomePlano(pl.tipo ?? null)}`, notas: pl.notas || undefined, metadados: { plano: pl.id, setup: ordem.find((s) => s.planos.includes(pl.id))?.numero, focal: pl.focal, lente: pl.lente, sujeito: pl.sujeito, luzes: (pl.luzes ?? []).map((l) => `${l.tipo} ${l.kelvin}K`) } };
  });
  return toOtio(trechos, { nome: obterProjeto().titulo, fps: 24 });
}

/** As malhas do set, já no lugar. O que só serve para montar a cena (grade, rótulos, tripés) fica de fora. */
function gruposDaCena(nome: (s: string) => string): GrupoUsd[] {
  cena.updateMatrixWorld(true);
  const linear = (c: any): [number, number, number] => { const k = c.clone().convertSRGBToLinear(); return [k.r, k.g, k.b]; };
  const doGrupo = (raiz: any, rotulo: string): GrupoUsd => {
    const malhas: GrupoUsd['malhas'] = [], daqui = nomeador();
    raiz.traverse((o: any) => {
      if (!o.isMesh || o.layers.mask !== 1) return;
      const pos = o.geometry.attributes.position, pontos = new Float32Array(pos.count * 3), v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).toArray(pontos, i * 3);
      malhas.push({ nome: daqui('parte'), cor: linear(o.material.color), opacidade: o.material.transparent ? o.material.opacity : 1, rugosidade: o.material.roughness ?? 0.8, dupla: o.material.side === THREE.DoubleSide, pontos, triangulos: o.geometry.index?.array ?? Array.from({ length: pos.count }, (_, i) => i) });
    });
    return { nome: nome(rotulo), rotulo, malhas };
  };
  const pontos = (x: number, z: number) => [-x, 0, z, x, 0, z, x, 0, -z, -x, 0, -z];
  const chaoSimples: GrupoUsd = { nome: nome('chao'), rotulo: t('chao'), malhas: [{ nome: 'parte', cor: linear(chao.material.color), opacidade: 1, rugosidade: 0.7, dupla: false, pontos: pontos(20, 20), triangulos: [0, 1, 2, 0, 2, 3] }] };
  return [chaoSimples, estado.comodo.ativo ? doGrupo(grupoComodo, t('comodo')) : doGrupo(parede, t('parede')), ...grupoItens.children.filter((g: any) => g.userData.item.tipo !== 'luz').map((g: any) => doGrupo(g, g.userData.item.nome))].filter((g) => g.malhas.length);
}

function usdDosPlanos() {
  const nome = nomeador(), grupos = gruposDaCena(nome), p = obterProjeto(), { planos, ordem } = setups(), fps = 24;
  const luzes: LuzUsd[] = estado.itens.filter((i) => i.tipo === 'luz').map((i) => {
    const a = rad(i.rot), alvo: [number, number, number] = i.mira ?? [i.x - Math.sin(a) * 3.4, 1.1, i.z - Math.cos(a) * 3.4];
    return { nome: nome(i.nome), rotulo: i.nome, posicao: [i.x, i.altura, i.z], alvo, kelvin: i.kelvin!, intensidade: i.intensidade!, abertura: i.abertura!, difusa: !!i.difusa };
  });
  const s = estado.sol.ativo && sol.intensity > 0 ? { direcao: sol.position.toArray(), kelvin: leitura?.sol?.fase === 'hora-dourada' ? 2600 : leitura?.sol?.fase === 'hora-azul' ? 9000 : 5600, intensidade: sol.intensity } : null;
  const cameras = planos.filter((pl) => pl.posicao && pl.rotacao).map((pl) => {
    const i = planos.indexOf(pl);
    const sensor: O.Sensor = pl.sensor ? [pl.sensor.largura, pl.sensor.altura] : O.SENSORES['Super 35'];
    const rota = rotaDoPlano(pl), quadros = Math.max(1, Math.round(duracaoDoPlano(pl) * fps));
    const amostras = Array.from({ length: quadros }, (_, q) => {
      const [x, y, z, pan, tilt, roll, f] = interpolarRota(rota, quadros > 1 ? q / (quadros - 1) : 0);
      return { posicao: [x, y, z] as [number, number, number], rotacao: [pan, tilt, roll] as [number, number, number], focal: f };
    });
    const rotulo = `${i + 1} · ${nomePlano(pl.tipo ?? null)}`, dados: Record<string, string | number> = { plano: pl.id, setup: ordem.find((x) => x.planos.includes(pl.id))?.numero ?? 0, anamorfico: pl.anamorfico ?? 1 };
    if (pl.camera) dados.camera = pl.camera;
    if (pl.lente) dados.lente = pl.lente;
    return { nome: nome(`plano ${i + 1}`), rotulo, janela: O.areaUtil(sensor, pl.proporcao ?? 2.39, pl.anamorfico ?? 1), amostras, dados };
  });
  return gerarUsda({ titulo: p.titulo, fps, grupos, luzes, sol: s, cameras, ambiente: { cor: hemisferio.color.clone().lerp(hemisferio.groundColor, 0.5).toArray() as [number, number, number], intensidade: hemisferio.intensity } });
}

const camAnimatic = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
const telaDoPlano = document.createElement('canvas');
let rAnimatic: any = null, desfoqueAnimatic: any = null;

const animatic = criarAnimatic({
  planos: () => obterProjeto().planos.filter((x) => x.quadro),
  escolhidas: () => obterProjeto().extras?.duracoes,
  mudarDuracao: (pl, s) => {
    const p = obterProjeto();
    atualizarProjeto(pl.movimento
      ? { ...p, planos: p.planos.map((x) => (x.id === pl.id ? { ...x, movimento: { ...x.movimento!, duracao: s } } : x)) }
      : { ...p, extras: { ...(p.extras ?? {}), duracoes: { ...((p.extras?.duracoes as object) ?? {}), [pl.id]: s } } });
  },
  titulo: tituloDoPlano,
  vivo: (pl) => !!(pl.posicao && pl.rotacao && (pl.movimento || dados3d(pl).andam.length)),
  chaveDoSom: () => `som:${obterProjeto().extras?.uid ?? 'sem'}`,
  dados: (pl) => legenda(pl)[0],
  desenharPlano: (pl, fracao, largura, altura) => {
    if (!$('sem3d').hidden) return null;
    if (!rAnimatic) { rAnimatic = criarRenderer(telaDoPlano); rAnimatic.setPixelRatio(1); desfoqueAnimatic = criarDesfoque(rAnimatic); }
    const d = dados3d(pl), [x, y, z, pan, tilt, roll, f] = interpolarRota(rotaDoPlano(pl), fracao), sensor: O.Sensor = pl.sensor ? [pl.sensor.largura, pl.sensor.altura] : O.SENSORES['Super 35'];
    camAnimatic.position.set(x, y, z);
    camAnimatic.rotation.set(rad(tilt), rad(pan), rad(roll), 'YXZ');
    camAnimatic.aspect = largura / altura;
    camAnimatic.fov = O.campoDeVisao(f, sensor, largura / altura, pl.anamorfico ?? 1).vertical;
    camAnimatic.updateProjectionMatrix();
    if (telaDoPlano.width !== largura || telaDoPlano.height !== altura) rAnimatic.setSize(largura, altura, false);
    posicionarAtores(d.andam, fracao);
    if (d.desfoque) desfoqueAnimatic.desenhar(cena, camAnimatic, d.foco, escalaDoBorrao(f, d.abertura, d.foco, sensor, largura / altura, pl.anamorfico ?? 1, largura));
    else rAnimatic.render(cena, camAnimatic);
    return telaDoPlano;
  },
  nomeDoArquivo: () => 'animatic',
  aoAbrir: () => { $('vistas').classList.add('atras'); },
  aoFechar: () => { $('vistas').classList.remove('atras'); posicionarAtores([], 0); desfoqueAnimatic?.largar(); rAnimatic?.dispose(); rAnimatic?.forceContextLoss(); rAnimatic = desfoqueAnimatic = null; },
});
$('abrirAnimatic').addEventListener('click', () => (animatic.aberto() ? undefined : void animatic.abrir()));

$('exportarUsd').addEventListener('click', () => baixar(new Blob([usdDosPlanos()], { type: 'model/vnd.usda' }), 'previs.usda'));
$('exportarOtio').addEventListener('click', () => baixar(new Blob([otioDosPlanos()], { type: 'application/json' }), 'storyboard.otio'));
$('verOrdem').addEventListener('click', () => { $('ordem').hidden = !$('ordem').hidden; if (!$('ordem').hidden) mostrarOrdem(); });
$('exportarCsv').addEventListener('click', () => baixar(new Blob([csv()], { type: 'text/csv' }), 'lista-de-planos.csv'));
$('montarLuz').addEventListener('click', () => montarEsquema($<HTMLSelectElement>('esquema').value));
$('baixarPlanta').addEventListener('click', () => baixar(new Blob([svgDaPlanta()], { type: 'image/svg+xml' }), 'planta-de-luz.svg'));
$('baixarPlantaPng').addEventListener('click', () => {
  const im = new Image(), url = URL.createObjectURL(new Blob([svgDaPlanta()], { type: 'image/svg+xml' }));
  im.onload = () => {
    const c = document.createElement('canvas'); c.width = im.width * 2; c.height = im.height * 2;
    const g = c.getContext('2d')!; g.scale(2, 2); g.drawImage(im, 0, 0);
    URL.revokeObjectURL(url);
    c.toBlob((b) => b && baixar(b, 'planta-de-luz.png'), 'image/png');
  };
  im.src = url;
});

const cenaAtual = () => ({ camera: estado.camera, itens: estado.itens, movimento: estado.movimento, sol: estado.sol, referencia: estado.referencia, comodo: estado.comodo, eixo: estado.eixo });
function tudoDeNovo() {
  reconstruirCena(); desenharComodo(); sincronizarControles(); atualizarCamera(); mostrarDia(); desenharTrajeto(); mostrarReferencia();
}
const historico = criarHistorico(cenaAtual, (cena) => {
  cenaDeExemplo = false;
  Object.assign(estado, cena);
  if (!estado.itens.some((i) => i.id === selecionado)) selecionado = null;
  tudoDeNovo(); salvarLocal();
}, () => {
  ($('desfazer') as HTMLButtonElement).disabled = !historico.podeDesfazer();
  ($('refazer') as HTMLButtonElement).disabled = !historico.podeRefazer();
});
const passo = (ir: () => boolean) => { if (!tocando && !arrasto && !visorLigado) ir(); };
$('desfazer').addEventListener('click', () => passo(historico.desfazer));
$('refazer').addEventListener('click', () => passo(historico.refazer));
addEventListener('keydown', (e) => {
  const alvo = e.target as HTMLElement, tecla = e.key.toLowerCase();
  const escrevendo = alvo.matches('textarea, select, [contenteditable], input:not([type=range]):not([type=checkbox]):not([type=color])');
  if (escrevendo || e.altKey || animatic.aberto()) return;
  if (e.ctrlKey || e.metaKey) {
    if (tecla === 'z') passo(e.shiftKey ? historico.refazer : historico.desfazer);
    else if (tecla === 'y') passo(historico.refazer);
    else if (tecla === 'd' && selecionado !== null) duplicar();
    else return;
    e.preventDefault();
  } else if ((tecla === 'delete' || tecla === 'backspace') && selecionado !== null) { remover(); e.preventDefault(); }
});

function salvarLocal() {
  historico.agendar();
  const cenaSalva = cenaAtual();
  const uid = obterProjeto().extras?.uid;
  clearTimeout((salvarLocal as any)._t);
  (salvarLocal as any)._t = setTimeout(() => {
    const p = obterProjeto();
    if (p.extras?.uid === uid) atualizarProjeto({ ...p, extras: { ...(p.extras ?? {}), previs: cenaSalva } });
  }, 600);
}

function carregar(dados: any) {
  if (!dados || !Array.isArray(dados.itens)) return false;
  cenaDeExemplo = false;
  const itens = dados.itens.filter((i: any) => i && Number.isFinite(i.id) && Number.isFinite(i.x) && Number.isFinite(i.z) && ['ator', 'luz', 'objeto'].includes(i.tipo));
  Object.assign(estado.camera, dados.camera || {});
  if (!O.CAMERAS.some((c) => c.id === estado.camera.sensor) && !O.SENSORES[estado.camera.sensor]) estado.camera.sensor = 'alexa35';
  estado.camera.lente ??= 'livre';
  const c = estado.camera, n = (v: unknown, a: number, b: number, padrao: number) => (typeof v === 'number' && v >= a && v <= b ? v : padrao);
  c.abertura = ABERTURAS.includes(c.abertura) ? c.abertura : 2.8; c.foco = n(c.foco, 0.3, 60, 4); c.desfoque = c.desfoque === true;
  for (const i of itens) { if (!par(i.vaiPara)) delete i.vaiPara; if (typeof i.modelo !== 'string' || !/^[\w-]{1,60}$/.test(i.modelo)) delete i.modelo; }
  const k = dados.comodo ?? {}, e = dados.eixo ?? {};
  estado.comodo = { ativo: k.ativo === true, largura: n(k.largura, 1, 40, 6), profundidade: n(k.profundidade, 1, 40, 8), altura: n(k.altura, 1.8, 12, 2.8) };
  estado.eixo = { ativo: e.ativo === true, a: n(e.a, 0, 1e9, 0), b: n(e.b, 0, 1e9, 0), lado: e.lado === -1 ? -1 : 1 };
  estado.itens = itens;
  if (dados.movimento) estado.movimento = { ...dados.movimento, pontos: Array.isArray(dados.movimento.pontos) ? dados.movimento.pontos.filter((q: any) => q && vetor(q).every(Number.isFinite)).slice(0, 20) : [] };
  if (dados.sol) Object.assign(estado.sol, dados.sol);
  const ref = dados.referencia;
  estado.referencia = imagem(ref?.imagem) ? { imagem: ref.imagem, modo: ref.modo === 'sobre' ? 'sobre' : 'lado', opacidade: Math.max(10, Math.min(90, +ref.opacidade || 50)) } : null;
  proximoId = Math.max(0, ...estado.itens.map((i) => i.id)) + 1;
  selecionado = null;
  if (Array.isArray(dados.planos) && dados.planos.length && !obterProjeto().planos.length) {
    let p = obterProjeto();
    dados.planos.forEach((v: any, i: number) => {
      p = addToProject(p, 'planos', { id: novoId('plano'), nome: `${t('plano')} ${i + 1}`, camera: v.camera?.sensor, focal: v.camera?.focal, proporcao: O.PROPORCOES[v.camera?.proporcao], posicao: [v.camera?.x ?? 0, v.camera?.altura ?? 1.6, v.camera?.z ?? 0], rotacao: [v.camera?.pan ?? 0, v.camera?.tilt ?? 0, v.camera?.roll ?? 0], sujeito: v.sujeito || undefined, hfov: v.hfov, quadro: v.img });
    });
    atualizarProjeto(p);
  }
  return true;
}

let cenaDeExemplo = false;

function cenaExemplo() {
  Object.assign(estado.camera, { x: 0, z: 4, altura: 2.2, pan: 0, tilt: -12, roll: 0, focal: 35, sensor: 'alexa35', lente: 'livre', proporcao: '1.37:1' });
  adicionar('ator', { nome: t('inventor'), x: -0.55, z: 0, rot: -150, altura: 1.74, cor: '#1a1917', pose: 'pe', corpo: 'masculino' });
  adicionar('ator', { nome: t('robo'), x: 0.36, z: -2.2, rot: 180, altura: 1.7, cor: '#6f6f6d', pele: '#7c7c7a', pose: 'sentado', corpo: 'feminino' });
  adicionar('objeto', { nome: t('cadeira'), x: 0.36, z: -2.24, rot: 180, largura: 0.6, profundidade: 0.44, altura: 1, cor: '#1c1c1c', forma: 'cadeira' });
  adicionar('objeto', { nome: t('capsula'), x: 0, z: 0.72, largura: 1.75, profundidade: 0.38, altura: 1.02, cor: '#5a5a56', forma: 'cilindro' });
  adicionar('objeto', { nome: t('esfera'), x: -0.08, z: -0.5, largura: 0.3, profundidade: 0.3, altura: 2.2, cor: '#a5a5a2', forma: 'esfera' });
  adicionar('objeto', { nome: t('parede'), x: 0, z: -3.6, largura: 9, profundidade: 0.1, altura: 4, cor: '#121211', forma: 'caixa' });
  adicionar('luz', { nome: t('principal'), x: 2.6, z: 2.6, altura: 3.4, kelvin: 5600, intensidade: 1.15, abertura: 20, funcao: 'principal', mira: [-0.1, 1.05, 0.2] });
  adicionar('luz', { nome: t('robo'), x: -1.8, z: 0.6, altura: 3, kelvin: 5600, intensidade: 1, abertura: 11, funcao: 'contraluz', mira: [0.36, 0.9, -2.2] });
  selecionado = null;
  cenaDeExemplo = true;
  void quadroDoExemplo();
}

async function quadroDoExemplo() {
  const foto = await fetch('exemplos/laboratorio.jpg').then((r) => (r.ok ? r.blob() : null)).catch(() => null);
  if (!foto || !cenaDeExemplo || estado.referencia) return;
  estado.referencia = { imagem: await arquivoParaDataUrl(foto), modo: 'lado', opacidade: 50 };
  mostrarReferencia();
  historico.absorver();
}

function redimensionar() {
  ([[rSet, 'vSet', camSet], [rCam, 'vCam', null]] as const).forEach(([r, id, cam]) => {
    const v = $(id);
    if (!v.clientWidth || !v.clientHeight) return;
    r.setSize(v.clientWidth, v.clientHeight, false);
    if (cam) { cam.aspect = v.clientWidth / v.clientHeight; cam.updateProjectionMatrix(); }
  });
  atualizarCamera();
}
new ResizeObserver(() => redimensionar()).observe($('vCam'));
new ResizeObserver(() => redimensionar()).observe($('vSet'));
function mostrarReferencia() {
  const r = estado.referencia, lado = r?.modo === 'lado', fonte = r ? imagem(r.imagem) : '';
  $('vistas').classList.toggle('comRef', !!lado);
  $('vRef').hidden = !lado;
  $<HTMLImageElement>('refSobre').hidden = !r || lado;
  for (const im of [$('vRef').firstElementChild as HTMLImageElement, $<HTMLImageElement>('refSobre')]) {
    if (fonte) im.src = fonte; else im.removeAttribute('src');
    im.alt = r ? t('refTitulo') : '';
  }
  $('refCampos').hidden = $('refRemover').hidden = !r;
  if (!r) return;
  $('refSobre').style.opacity = String(r.opacidade / 100);
  $<HTMLSelectElement>('refModo').value = r.modo;
  $<HTMLInputElement>('refOpacidade').value = String(r.opacidade);
  $('oRefOpacidade').textContent = r.opacidade + '%';
  $('refOpacidadeCampo').hidden = lado;
}
$('refEscolher').addEventListener('click', () => $('refArquivo').click());
$('refArquivo').addEventListener('change', async (e) => {
  const campo = e.target as HTMLInputElement, f = campo.files?.[0];
  campo.value = '';
  if (!f) return;
  try {
    const im = await createImageBitmap(f);
    estado.referencia = { modo: 'lado', opacidade: 50, ...estado.referencia, imagem: miniatura(im, im.width, im.height, 960) };
    mostrarReferencia(); salvarLocal();
  } catch { avisar(t('refRuim')); }
});
$('refRemover').addEventListener('click', () => { cenaDeExemplo = false; estado.referencia = null; mostrarReferencia(); salvarLocal(); });
$('refModo').addEventListener('change', (e) => { estado.referencia!.modo = (e.target as HTMLSelectElement).value as Referencia['modo']; mostrarReferencia(); salvarLocal(); });
$('refOpacidade').addEventListener('input', (e) => { estado.referencia!.opacidade = +(e.target as HTMLInputElement).value; mostrarReferencia(); salvarLocal(); });

$('trocarVistas').addEventListener('click', () => $('vistas').classList.toggle('trocada'));
document.querySelectorAll<HTMLElement>('[data-painel]').forEach((b, _, todos) => b.addEventListener('click', () => {
  const abrir = b.getAttribute('aria-expanded') !== 'true';
  todos.forEach((x) => { const on = x === b && abrir; x.setAttribute('aria-expanded', String(on)); $(`painel-${x.dataset.painel}`).hidden = !on; });
}));

await carregarAtores('atores.bin').catch(() => avisar(t('semAtores'), 8000));

$<HTMLSelectElement>('abertura').innerHTML = ABERTURAS.map((a) => `<option value="${a}">T${a}</option>`).join('');
const mexeuNaCamera = () => { sincronizarControles(); atualizarCamera(); mostrarFoco(); salvarLocal(); };
function mostrarFoco() { $('estadoFoco').textContent = textoDaZona(); }
$('desfoque').addEventListener('change', (e) => { estado.camera.desfoque = (e.target as HTMLInputElement).checked; mexeuNaCamera(); });
$('abertura').addEventListener('change', (e) => { estado.camera.abertura = +(e.target as HTMLSelectElement).value; estado.camera.desfoque = true; mexeuNaCamera(); });
$('foco').addEventListener('change', (e) => { estado.camera.foco = Math.max(0.3, Math.min(60, +(e.target as HTMLInputElement).value || 3)); mexeuNaCamera(); });
$('focarAtor').addEventListener('click', () => {
  const it = estado.itens.find((i) => i.id === selecionado && i.tipo !== 'luz') ?? atorEmFoco();
  if (!it) { avisar(t('precisaAtor')); return; }
  const p = new THREE.Vector3(it.x, it.tipo === 'ator' ? alturaDaCabeca(it) - 0.1 : it.altura / 2, it.z).applyMatrix4(camOtica.matrixWorldInverse);
  if (p.z > -0.3) { avisar(t('focoAtras')); return; }
  estado.camera.foco = +(-p.z).toFixed(2); estado.camera.desfoque = true;
  mexeuNaCamera();
});
$('comodoAtivo').addEventListener('change', (e) => { estado.comodo.ativo = (e.target as HTMLInputElement).checked; desenharComodo(); sincronizarControles(); salvarLocal(); });
for (const [id, k, a, b] of [['comodoL', 'largura', 1, 40], ['comodoP', 'profundidade', 1, 40], ['comodoA', 'altura', 1.8, 12]] as const)
  $(id).addEventListener('change', (e) => { estado.comodo[k] = Math.max(a, Math.min(b, +(e.target as HTMLInputElement).value || a)); desenharComodo(); sincronizarControles(); salvarLocal(); });
const mexeuNoEixo = () => { desenharEixo(); preencherEixo(); desenharHud(); desenharStoryboard(obterProjeto()); salvarLocal(); };
const ladoDaCamera = () => { const q = paresDoEixo(); return (q && ladoDoEixo(q[0], q[1], estado.camera)) || 1; };
$('eixoAtivo').addEventListener('change', (e) => { estado.eixo.ativo = (e.target as HTMLInputElement).checked; estado.eixo.lado = ladoDaCamera(); mexeuNoEixo(); });
$('inverterLado').addEventListener('click', () => { estado.eixo.lado *= -1; mexeuNoEixo(); });
for (const [id, k, outro] of [['eixoA', 'a', 'b'], ['eixoB', 'b', 'a']] as const) $(id).addEventListener('change', (e) => {
  const q = paresDoEixo()!, antes = q[k === 'a' ? 0 : 1].id, novo = +(e.target as HTMLSelectElement).value, fica = q[k === 'a' ? 1 : 0].id;
  estado.eixo[k] = novo; estado.eixo[outro] = novo === fica ? antes : fica;
  estado.eixo.lado = ladoDaCamera();
  mexeuNoEixo();
});
$('montarCobertura').addEventListener('click', () => {
  const q = paresDoEixo();
  if (!q) return;
  const pessoa = (i: Item) => ({ x: i.x, z: i.z, olhos: alturaDaCabeca(i) - i.altura * 0.07 }), antes = { ...estado.camera }, mov = estado.movimento;
  estado.movimento = { ...mov, inicio: null, fim: null };
  for (const e of cobertura(pessoa(q[0]), pessoa(q[1]), estado.eixo.ativo ? estado.eixo.lado : ladoDaCamera(), sensorDe(antes.sensor), O.PROPORCOES[antes.proporcao], serie(), squeeze())) {
    const { tipo, ...c } = e;
    Object.assign(estado.camera, c, { roll: 0 });
    atualizarCamera();
    salvarPlano(t('cob-' + tipo, { a: q[0].nome, b: q[1].nome }));
  }
  estado.movimento = mov;
  Object.assign(estado.camera, antes);
  sincronizarControles(); atualizarCamera();
  avisar(t('coberturaPronta'), 6000);
});
$('importarModelo').addEventListener('click', () => $('arquivoModelo').click());
$('arquivoModelo').addEventListener('change', async (e) => {
  const campo = e.target as HTMLInputElement, f = campo.files?.[0];
  campo.value = '';
  if (!f) return;
  if (f.size > LIMITE_MB * 1048576) { avisar(t('modeloGrande', { n: LIMITE_MB })); return; }
  try {
    const m = await lerModelo(f), id = novoId('m'), alto = m.userData.altura as number;
    await guardar(`modelo:${id}`, f).catch(() => avisar(t('modeloNaoGuardou'), 7000));
    esquecer(id);
    historico.registrar();
    adicionar('objeto', { nome: f.name.replace(/\.[^.]+$/, '').slice(0, 40), modelo: id, altura: +Math.max(0.1, Math.min(3, alto)).toFixed(2), x: 0, z: 0 });
    atualizarCamera(); historico.registrar();
  } catch { avisar(t('modeloRuim'), 7000); }
});
let visorLigado: (() => void) | null = null;
$('usarVisor').hidden = !temSensor();
$('usarVisor').addEventListener('click', async () => {
  if (visorLigado) { visorLigado(); visorLigado = null; salvarLocal(); }
  else {
    visorLigado = await ligarVisor(estado.camera.pan, (p) => { Object.assign(estado.camera, p); sincronizarControles(); atualizarCamera(); });
    if (!visorLigado) { avisar(t('visorNegado'), 6000); return; }
    $('vistas').scrollIntoView({ block: 'start' });
  }
  $('usarVisor').textContent = t(visorLigado ? 'visorParar' : 'usarVisor');
});

const INICIAL = structuredClone({ referencia: null, camera: estado.camera, movimento: estado.movimento, sol: estado.sol, comodo: estado.comodo, eixo: estado.eixo });
let salvo: any = null;
try { salvo = (obterProjeto().extras?.previs as any) ?? JSON.parse(localStorage.getItem('previs3d.v2') ?? localStorage.getItem('previs3d.v1') ?? 'null'); } catch { salvo = null; }
preencherSelects();
if (!carregar(salvo)) { cenaExemplo(); clearTimeout((salvarLocal as any)._t); }
else if (!obterProjeto().extras?.previs) salvarLocal();
try { localStorage.removeItem('previs3d.v2'); localStorage.removeItem('previs3d.v1'); } catch { salvo = null; }
atualizarOrbita();
reconstruirCena(); desenharComodo(); sincronizarControles(); desenharTrajeto();
let projetoAberto = obterProjeto().extras?.uid;
aoMudarProjeto((p) => {
  desenharStoryboard(p);
  if (p.extras?.uid === projetoAberto) return;
  projetoAberto = p.extras?.uid;
  clearTimeout((salvarLocal as any)._t);
  Object.assign(estado, structuredClone(INICIAL));
  if (!carregar(structuredClone(p.extras?.previs))) { estado.itens = []; cenaExemplo(); clearTimeout((salvarLocal as any)._t); }
  tudoDeNovo();
  historico.reiniciar();
});
desenharStoryboard(obterProjeto());
mostrarReferencia();
redimensionar();
historico.reiniciar();

function receberDoAnalisador() {
  let r: { imagem?: string; proporcao?: number; hfov?: number | null; quando?: number } | null = null;
  try { r = JSON.parse(localStorage.getItem('lumiere:refazer') ?? 'null'); localStorage.removeItem('lumiere:refazer'); } catch { r = null; }
  if (!r || !imagem(r.imagem) || !(Date.now() - (r.quando ?? 0) < 600000)) return;
  cenaDeExemplo = false;
  const c = estado.camera;
  c.lente = 'livre';
  if (Number.isFinite(r.proporcao) && r.proporcao! > 0) c.proporcao = O.proporcaoMaisProxima(r.proporcao!);
  const mediu = typeof r.hfov === 'number' && r.hfov > 1 && r.hfov < 170;
  if (mediu) c.focal = Math.round(Math.max(12, Math.min(280, O.focalDoAngulo(r.hfov!, sensorDe(c.sensor), O.PROPORCOES[c.proporcao]))));
  estado.movimento = { ...estado.movimento, inicio: null, fim: null };
  estado.referencia = { imagem: r.imagem!, modo: 'lado', opacidade: 50 };
  tudoDeNovo(); salvarLocal();
  historico.registrar();
  avisar(t(mediu ? 'recebeuComLente' : 'recebeuSemLente', { f: c.focal }), 9000);
}
receberDoAnalisador();
const laco = () => { if (!animatic.aberto()) { rSet.render(cena, camSet); renderFilme(); } requestAnimationFrame(laco); };
laco();
(window as any).__previs = { estado, atualizarCamera, sincronizarControles };
document.documentElement.dataset.pronto = idiomaAtual();
