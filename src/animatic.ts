import type { Plano } from 'cor-cinema';
import { avisar, baixar, imagem, t } from '../lumiere-ui/ui';
import { apagar, buscar, guardar } from './guardados';
import { enquadrar, limitar, MAIOR, MENOR, montarSequencia, trechoEm, type Trecho } from './sequencia';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const FPS = 30, LARGURA = 1280;
const FORMATOS = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'], COM_SOM = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/mp4', 'video/webm'];

interface Opcoes {
  planos: () => Plano[];
  escolhidas: () => unknown;
  mudarDuracao: (plano: Plano, segundos: number) => void;
  titulo: (plano: Plano, indice: number) => string;
  dados: (plano: Plano) => string;
  /** Desenha o plano em movimento. Devolve null quando não há 3D. */
  desenharPlano: (plano: Plano, fracao: number, largura: number, altura: number) => HTMLCanvasElement | null;
  vivo: (plano: Plano) => boolean;
  chaveDoSom: () => string;
  nomeDoArquivo: () => string;
  aoAbrir: () => void;
  aoFechar: () => void;
}

export function criarAnimatic(op: Opcoes) {
  const caixa = $('animatic'), tela = $<HTMLCanvasElement>('telaAnimatic'), g = tela.getContext('2d')!, linha = $<HTMLInputElement>('tempoAnimatic'), quadros = new Map<string, HTMLImageElement>();
  let trechos: Trecho[] = [], total = 0, tempo = 0, tocando = false, gravador: MediaRecorder | null = null, laco = 0, antes = 0, atual = -1, antesDoFoco: HTMLElement | null = null;

  let audio: AudioContext | null = null, som: AudioBuffer | null = null, fonte: AudioBufferSourceNode | null = null, mesa: MediaStreamAudioDestinationNode | null = null;
  const lerSom = async (b: Blob) => { audio ??= new AudioContext(); som = await audio.decodeAudioData(await b.arrayBuffer()); };
  function calarSom() { try { fonte?.stop(); } catch { fonte = null; } fonte = null; }
  function soar() {
    calarSom();
    if (!audio || !som || tempo >= som.duration) return;
    void audio.resume();
    fonte = audio.createBufferSource(); fonte.buffer = som;
    fonte.connect(audio.destination);
    if (mesa) fonte.connect(mesa);
    fonte.start(0, tempo);
  }

  const relogio = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  function legenda(plano: Plano, i: number, q: { x: number; y: number; w: number; h: number }) {
    const pe = Math.round(tela.width / 58), alto = pe * 2.1;
    const y = Math.min(tela.height - alto, q.y + q.h), base = y + alto / 2;
    g.fillStyle = 'rgba(0,0,0,.72)'; g.fillRect(0, y, tela.width, alto);
    g.fillStyle = '#f2f2f2'; g.textBaseline = 'middle';
    const margem = pe * 1.2, hora = relogio(tempo), titulo = op.titulo(plano, i);
    g.font = `650 ${pe}px Archivo, sans-serif`; g.textAlign = 'left'; g.fillText(titulo, margem, base);
    const fim = margem + g.measureText(titulo).width + pe * 1.4;
    g.font = `400 ${pe}px Archivo, sans-serif`; g.textAlign = 'right'; g.fillText(hora, tela.width - margem, base);
    const livre = tela.width - margem * 2 - g.measureText(hora).width - fim;
    g.textAlign = 'left'; g.fillStyle = '#bdbdbd';
    const dados = op.dados(plano);
    if (g.measureText(dados).width < livre) g.fillText(dados, fim, base);
  }

  function desenhar() {
    if (!trechos.length) return;
    const { indice, fracao } = trechoEm(trechos, tempo), { plano } = trechos[indice], q = enquadrar(tela.width, tela.height, plano.proporcao ?? 2.39);
    g.fillStyle = '#000'; g.fillRect(0, 0, tela.width, tela.height);
    const vivo = op.vivo(plano) ? op.desenharPlano(plano, fracao, Math.round(q.w), Math.round(q.h)) : null, parado = quadros.get(plano.id);
    if (vivo) g.drawImage(vivo, q.x, q.y, q.w, q.h);
    else if (parado?.naturalWidth) {
      const r = enquadrar(tela.width, tela.height, parado.naturalWidth / parado.naturalHeight);
      g.drawImage(parado, r.x, r.y, r.w, r.h);
    }
    if ($<HTMLInputElement>('dadosAnimatic').checked) legenda(plano, indice, q);
    linha.value = String(tempo);
    linha.setAttribute('aria-valuetext', `${op.titulo(plano, indice)}, ${relogio(tempo)}`);
    $('ponteiroAnimatic').style.left = `${(tempo / total) * 100}%`;
    $('relogioAnimatic').textContent = `${relogio(tempo)} / ${relogio(total)}`;
    if (indice === atual) return;
    atual = indice;
    [...$('faixasAnimatic').children].forEach((f, i) => f.classList.toggle('atual', i === indice));
    const campo = $<HTMLInputElement>('duracaoAnimatic');
    campo.value = String(trechos[indice].duracao);
    $('planoAnimatic').textContent = op.titulo(plano, indice);
  }

  function montar() {
    ({ trechos, total } = montarSequencia(op.planos(), op.escolhidas()));
    linha.max = String(total);
    tempo = Math.min(tempo, total);
    $('faixasAnimatic').innerHTML = trechos.map((x, i) => `<i style="flex-grow:${x.duracao}">${i + 1}</i>`).join('');
    atual = -1;
    desenhar();
  }

  function botoes() {
    const gravando = !!gravador;
    $('tocarAnimatic').textContent = t(tocando ? 'animaticPausar' : 'animaticTocar');
    $('gravarAnimatic').textContent = t(gravando ? 'animaticParar' : 'animaticGravar');
    $('somAnimatic').textContent = t(som ? 'somTirar' : 'somPor');
    for (const id of ['somAnimatic', 'tocarAnimatic', 'tempoAnimatic', 'duracaoAnimatic', 'dadosAnimatic']) ($(id) as HTMLInputElement).disabled = gravando;
  }

  function passo(agora: number) {
    if (!tocando) return;
    tempo += (agora - antes) / 1000;
    antes = agora;
    if (tempo >= total) { tempo = total; desenhar(); if (gravador) setTimeout(pausar, 250); else pausar(); return; }
    desenhar();
    laco = requestAnimationFrame(passo);
  }
  function tocar() {
    if (tocando || !trechos.length) return;
    if (tempo >= total) tempo = 0;
    tocando = true; antes = performance.now(); soar();
    laco = requestAnimationFrame(passo);
    botoes();
  }
  function pausar() {
    tocando = false; cancelAnimationFrame(laco); calarSom();
    if (gravador?.state === 'recording') gravador.stop();
    botoes();
  }

  function gravar() {
    if (gravador) { pausar(); return; }
    const formato = 'MediaRecorder' in window && (som ? COM_SOM : FORMATOS).find((f) => MediaRecorder.isTypeSupported(f));
    if (!formato) { avisar(t('animaticSemVideo'), 6000); return; }
    pausar();
    tempo = 0; desenhar();
    const partes: Blob[] = [], fluxo = tela.captureStream(FPS);
    if (audio && som) { mesa = audio.createMediaStreamDestination(); mesa.stream.getAudioTracks().forEach((f) => fluxo.addTrack(f)); }
    const meu = new MediaRecorder(fluxo, { mimeType: formato, videoBitsPerSecond: 8_000_000 });
    gravador = meu;
    meu.ondataavailable = (e) => { if (e.data.size) partes.push(e.data); };
    meu.onstop = () => {
      meu.stream.getTracks().forEach((f) => f.stop());
      const inteiro = tempo >= total;
      gravador = null; mesa = null; botoes();
      if (!inteiro) { avisar(t('animaticCancelado')); return; }
      const tipo = formato.split(';')[0];
      baixar(new Blob(partes, { type: tipo }), `${op.nomeDoArquivo()}.${tipo === 'video/mp4' ? 'mp4' : 'webm'}`);
      avisar(t('animaticPronto'));
    };
    meu.start(500);
    avisar(t('animaticGravando', { s: Math.round(total) }), 5000);
    tocar();
  }

  async function abrir() {
    const planos = op.planos();
    if (!planos.length) return;
    antesDoFoco = document.activeElement as HTMLElement;
    const contagem = new Map<number, number>();
    planos.forEach((p) => contagem.set(p.proporcao ?? 2.39, (contagem.get(p.proporcao ?? 2.39) ?? 0) + 1));
    const proporcao = [...contagem].sort((a, b) => b[1] - a[1])[0][0];
    tela.width = LARGURA; tela.height = Math.round(LARGURA / Math.min(2.8, Math.max(1, proporcao)) / 2) * 2;
    tela.style.setProperty('--ar', String(tela.width / tela.height));
    await Promise.all(planos.map(async (p) => {
      const im = new Image(); im.src = imagem(p.quadro);
      await im.decode().catch(() => undefined);
      quadros.set(p.id, im);
    }));
    await document.fonts.load('650 20px Archivo').catch(() => undefined);
    som = null;
    void buscar(op.chaveDoSom()).then(async (b) => { if (b) { await lerSom(b).catch(() => undefined); botoes(); } });
    tempo = 0; caixa.hidden = false;
    op.aoAbrir(); montar(); botoes();
    $('tocarAnimatic').focus();
  }
  function fechar() {
    if (caixa.hidden) return;
    pausar(); quadros.clear(); caixa.hidden = true;
    op.aoFechar(); antesDoFoco?.focus();
  }

  $('tocarAnimatic').addEventListener('click', () => (tocando ? pausar() : tocar()));
  $('gravarAnimatic').addEventListener('click', gravar);
  $('somAnimatic').addEventListener('click', () => {
    if (!som) { $('arquivoSom').click(); return; }
    pausar(); som = null; void apagar(op.chaveDoSom()); botoes();
  });
  $('arquivoSom').addEventListener('change', async (e) => {
    const c = e.target as HTMLInputElement, f = c.files?.[0];
    c.value = '';
    if (!f) return;
    try { await lerSom(f); } catch { avisar(t('somRuim')); return; }
    await guardar(op.chaveDoSom(), f).catch(() => avisar(t('somNaoGuardou'), 6000));
    botoes();
  });
  $('fecharAnimatic').addEventListener('click', fechar);
  linha.addEventListener('input', () => { if (tocando) pausar(); tempo = +linha.value; desenhar(); });
  $('dadosAnimatic').addEventListener('change', desenhar);
  const campo = $<HTMLInputElement>('duracaoAnimatic');
  campo.min = String(MENOR); campo.max = String(MAIOR);
  campo.addEventListener('change', () => {
    const { plano, inicio } = trechos[Math.max(0, atual)], s = +campo.value.replace(',', '.');
    if (s > 0) op.mudarDuracao(plano, limitar(s));
    tempo = inicio;
    montar();
  });
  caixa.addEventListener('keydown', (e) => {
    const alvo = e.target as HTMLElement;
    if (e.key === 'Escape') { fechar(); e.stopPropagation(); }
    else if (e.key === ' ' && alvo === linha) { e.preventDefault(); if (!gravador) (tocando ? pausar : tocar)(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && tocando) pausar(); });
  return { abrir, aberto: () => !caixa.hidden, traduzir: () => { if (!caixa.hidden) { atual = -1; desenhar(); } botoes(); } };
}
