import { createProject, saveToBrowser, serializeProject, CHAVE_NAVEGADOR, CHAVE_RECUPERAR, type Projeto } from 'cor-cinema';
import { arquivar, buscarNaBiblioteca, comUid, prepararImportado, temConteudo, totalDeItens, uidDe } from './biblioteca';
import { lerProjeto } from './sanear';

export type Idioma = 'pt' | 'en';
export type Dicionario = Record<string, { pt: string; en: string }>;
export type FerramentaId = 'previs' | 'continuidade' | 'analisador' | 'lut' | 'caderno' | 'projetos';

const FERRAMENTAS: { id: FerramentaId; caminho: string; pt: string; en: string; cor: string }[] = [
  { id: 'previs', caminho: '/Previs-3D/', pt: 'Previs 3D', en: '3D Previs', cor: 'var(--c1)' },
  { id: 'continuidade', caminho: '/Comparador-de-Continuidade/', pt: 'Continuidade', en: 'Continuity', cor: 'var(--c2)' },
  { id: 'analisador', caminho: '/Analisador-de-Fotografia/', pt: 'Analisador', en: 'Analyzer', cor: 'var(--c3)' },
  { id: 'lut', caminho: '/Gerador-de-LUT/', pt: 'Gerador de LUT', en: 'LUT Generator', cor: 'var(--c4)' },
];

const CENTRAL = '/Gerador-de-LUT/projetos.html';
const CHAVE_ATUAL = 'lumiere:atual';

const COMUM: Dicionario = {
  todos: { pt: 'Todos os projetos', en: 'All projects' },
  cheio: { pt: 'Este navegador não deixou salvar o projeto. Baixe o arquivo .lumiere para não perder nada.', en: 'This browser did not allow the project to be saved. Download the .lumiere file so nothing is lost.' },
  guardado: { pt: 'Projeto novo. O anterior está em Todos os projetos.', en: 'New project. The previous one is in All projects.' },
  caderno: { pt: 'Caderno', en: 'Notebook' },
  projeto: { pt: 'Projeto', en: 'Project' },
  novo: { pt: 'Novo projeto', en: 'New project' },
  abrir: { pt: 'Abrir arquivo .lumiere', en: 'Open .lumiere file' },
  salvar: { pt: 'Salvar arquivo .lumiere', en: 'Save .lumiere file' },
  nomear: { pt: 'Dar nome ao projeto', en: 'Name this project' },
  semTitulo: { pt: 'Projeto sem título', en: 'Untitled project' },
  itens: { pt: '{n} itens no projeto', en: '{n} items in the project' },
  item: { pt: '1 item no projeto', en: '1 item in the project' },
  aberto: { pt: 'Projeto aberto: {t}', en: 'Project opened: {t}' },
  salvo: { pt: 'Projeto salvo.', en: 'Project saved.' },
  ilegivel: { pt: 'O projeto salvo aqui não pôde ser aberto. Guardei uma cópia dele.', en: 'The project saved here could not be opened. I kept a copy of it.' },
  consertado: { pt: 'Este projeto tinha dados com defeito. Consertei o que deu e guardei uma cópia do original neste navegador.', en: 'This project had damaged data. I fixed what I could and kept a copy of the original in this browser.' },
  abertoConsertado: { pt: 'Projeto aberto: {t}. Alguns dados tinham defeito e foram consertados ou deixados de fora.', en: 'Project opened: {t}. Some data was damaged and was fixed or left out.' },
  modo: { pt: 'Alternar modo claro e escuro', en: 'Toggle light and dark mode' },
  idioma: { pt: 'Switch to English', en: 'Mudar para português' },
  confirmarNovo: { pt: 'Começar um projeto novo? O atual continua salvo só se você tiver baixado o arquivo.', en: 'Start a new project? The current one is kept only if you downloaded its file.' },
};

let idioma: Idioma = 'pt';
let dic: Dicionario = { ...COMUM };
let projeto: Projeto = createProject();
let carregando = false;
const ouvintes: ((p: Projeto) => void)[] = [];

function guardado(chave: string): string | null {
  try { return localStorage.getItem(chave); } catch { return null; }
}
function guardar(chave: string, valor: string) {
  try { localStorage.setItem(chave, valor); } catch { return; }
}

function lerSalvo(): { projeto: Projeto; consertado: boolean } | null {
  const texto = guardado(CHAVE_NAVEGADOR);
  if (!texto) return null;
  try {
    const lido = lerProjeto(texto);
    if (lido.consertado) guardar(CHAVE_RECUPERAR, texto);
    return lido;
  } catch {
    guardar(CHAVE_RECUPERAR, texto);
    return null;
  }
}

export function t(chave: string, vars: Record<string, string | number> = {}): string {
  const e = dic[chave];
  const texto = e ? e[idioma] : chave;
  return texto.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

/** Todo texto do projeto passa por aqui antes de virar HTML: um arquivo .lumiere pode ter vindo de outra pessoa. */
export const esc = (v: unknown): string => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Endereço de imagem do projeto pronto para um atributo ou `url('…')`. Só vale o que está no arquivo ou no próprio site. */
export const imagem = (v: unknown): string => (typeof v === 'string' && /^(data:image\/[\w.+-]+;base64,[\w+/=]*|(?!\/\/)[\w./-]+)$/.test(v) ? v : '');

export function idiomaAtual(): Idioma {
  return idioma;
}

export function traduzirPagina(raiz: ParentNode = document) {
  raiz.querySelectorAll<HTMLElement>('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t!); });
  raiz.querySelectorAll<HTMLElement>('[data-t-title]').forEach((el) => { el.title = t(el.dataset.tTitle!); });
  raiz.querySelectorAll<HTMLElement>('[data-t-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.tAria!)); });
  raiz.querySelectorAll<HTMLInputElement>('[data-t-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.tPlaceholder!); });
  document.documentElement.lang = idioma === 'pt' ? 'pt-BR' : 'en';
}

export function avisar(texto: string, ms = 3200) {
  let el = document.querySelector<HTMLElement>('.lm-aviso');
  if (!el) { el = document.createElement('div'); el.className = 'lm-aviso'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = texto;
  el.classList.add('on');
  clearTimeout((el as unknown as { _t: number })._t);
  (el as unknown as { _t: number })._t = window.setTimeout(() => el!.classList.remove('on'), ms);
}

export function baixar(conteudo: Blob | string, nome: string) {
  const url = typeof conteudo === 'string' ? conteudo : URL.createObjectURL(conteudo);
  const a = document.createElement('a');
  a.href = url; a.download = nome; a.click();
  if (typeof conteudo !== 'string') setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function obterProjeto(): Projeto {
  return projeto;
}

function persistir(p: Projeto) {
  if (!temConteudo(p)) { saveToBrowser(p); guardar(CHAVE_ATUAL, `${uidDe(p)}|${p.atualizadoEm}`); return; }
  const rapido = saveToBrowser(p);
  void arquivar(p).then((ok) => {
    if (!rapido && ok) { try { localStorage.removeItem(CHAVE_NAVEGADOR); } catch { return; } }
    if (!rapido && !ok) avisar(t('cheio'), 9000);
    if (rapido || ok) guardar(CHAVE_ATUAL, `${uidDe(p)}|${p.atualizadoEm}`);
  });
}

export function atualizarProjeto(p: Projeto) {
  const mesmo = uidDe(p) === uidDe(projeto);
  let novo = comUid(p);
  if (mesmo && p !== projeto && p.atualizadoEm <= projeto.atualizadoEm) novo = { ...novo, atualizadoEm: new Date(Math.max(Date.now(), (Date.parse(projeto.atualizadoEm) || 0) + 1)).toISOString() };
  projeto = novo;
  if (!carregando) persistir(novo);
  ouvintes.forEach((f) => f(novo));
}

async function sincronizar() {
  const [uid, data] = (guardado(CHAVE_ATUAL) ?? '').split('|');
  const rapido = lerSalvo()?.projeto;
  if (rapido && (!uid || (uidDe(rapido) === uid && rapido.atualizadoEm >= data))) {
    if (uidDe(rapido) === uidDe(projeto) && rapido.atualizadoEm === projeto.atualizadoEm) return;
    projeto = comUid(rapido);
  } else {
    const salvo = uid ? await buscarNaBiblioteca(uid) : null;
    if (guardado(CHAVE_ATUAL) !== `${uid}|${data}`) return;
    if (!salvo || (uid === uidDe(projeto) && salvo.atualizadoEm <= projeto.atualizadoEm)) return;
    projeto = salvo;
  }
  ouvintes.forEach((f) => f(projeto));
}

export async function trocarProjeto(p: Projeto) {
  if (temConteudo(projeto)) await arquivar(projeto);
  atualizarProjeto(comUid(p));
}

export function planoDoEndereco(): string {
  return new URLSearchParams(location.search).get('plano') ?? '';
}

export function aoMudarProjeto(f: (p: Projeto) => void) {
  ouvintes.push(f);
}

const nomeArquivo = (s: string) => (s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'projeto');

function montarTopo(atual: FerramentaId, titulo: { pt: string; en: string }) {
  const topo = document.createElement('header');
  topo.className = 'lm-topo';
  topo.innerHTML = `
    <a class="lm-marca" href="${CENTRAL}">Lumière</a>
    <nav class="lm-fluxo" aria-label="Lumière">${FERRAMENTAS.map((f) => `<a href="${f.caminho}" ${f.id === atual ? 'aria-current="page"' : ''}><span data-t="ferr-${f.id}"></span></a>`).join('')}<a class="lm-caderno" href="/Analisador-de-Fotografia/caderno.html" ${atual === 'caderno' ? 'aria-current="page"' : ''}><span data-t="caderno"></span></a></nav>
    <div class="lm-projeto">
      <input id="lm-titulo" data-t-aria="nomear" data-t-placeholder="nomear" maxlength="80">
      <a class="lm-contagem" id="lm-contagem" href="${CENTRAL}"></a>
      <div class="lm-menu" id="lm-menu">
        <button class="pequeno" id="lm-menu-botao" aria-haspopup="true" data-t="projeto"></button>
        <div role="menu">
          <a role="menuitem" href="${CENTRAL}" data-t="todos"></a>
          <button role="menuitem" id="lm-novo" data-t="novo"></button>
          <button role="menuitem" id="lm-abrir" data-t="abrir"></button>
          <button role="menuitem" id="lm-salvar" data-t="salvar"></button>
        </div>
      </div>
      <input type="file" id="lm-arquivo" accept=".lumiere,.json,application/json" hidden>
    </div>`;
  FERRAMENTAS.forEach((f) => { dic[`ferr-${f.id}`] = { pt: f.pt, en: f.en }; });
  dic['titulo-ferramenta'] = titulo;
  document.body.prepend(topo);
  if (!document.querySelector('h1')) {
    const h1 = document.createElement('h1');
    h1.className = 'lm-oculto';
    h1.dataset.t = 'titulo-ferramenta';
    document.querySelector('main')?.prepend(h1);
  }

  const campo = topo.querySelector<HTMLInputElement>('#lm-titulo')!;
  const contagem = topo.querySelector<HTMLElement>('#lm-contagem')!;
  const menu = topo.querySelector<HTMLElement>('#lm-menu')!;
  const mostrar = (p: Projeto) => {
    campo.value = [COMUM.semTitulo.pt, COMUM.semTitulo.en].includes(p.titulo) ? '' : p.titulo;
    const n = totalDeItens(p);
    contagem.textContent = n === 1 ? t('item') : n ? t('itens', { n }) : '';
  };
  aoMudarProjeto(mostrar);
  mostrar(projeto);
  campo.addEventListener('change', () => atualizarProjeto({ ...projeto, titulo: campo.value.trim() || t('semTitulo'), atualizadoEm: new Date().toISOString() }));
  topo.querySelector('#lm-menu-botao')!.addEventListener('click', (e) => { e.stopPropagation(); menu.classList.toggle('on'); });
  document.addEventListener('click', () => menu.classList.remove('on'));
  topo.querySelector('#lm-novo')!.addEventListener('click', async () => {
    const havia = temConteudo(projeto);
    if (havia && !(await arquivar(projeto)) && !confirm(t('confirmarNovo'))) return;
    atualizarProjeto(comUid(createProject(t('semTitulo'))));
    if (havia) avisar(t('guardado'), 5000);
  });
  topo.querySelector('#lm-salvar')!.addEventListener('click', () => {
    baixar(new Blob([serializeProject(projeto)], { type: 'application/json' }), `${nomeArquivo(projeto.titulo)}.lumiere`);
    avisar(t('salvo'));
  });
  const arquivo = topo.querySelector<HTMLInputElement>('#lm-arquivo')!;
  topo.querySelector('#lm-abrir')!.addEventListener('click', () => arquivo.click());
  arquivo.addEventListener('change', async () => {
    const f = arquivo.files?.[0];
    arquivo.value = '';
    if (!f) return;
    try { const lido = lerProjeto(await f.text()), p = await prepararImportado(lido.projeto); await trocarProjeto(p); avisar(t(lido.consertado ? 'abertoConsertado' : 'aberto', { t: p.titulo }), lido.consertado ? 7000 : undefined); }
    catch (e) { avisar((e as Error).message, 6000); }
  });
}

function montarBotoes(aoTrocarIdioma: () => void) {
  const caixa = document.createElement('div');
  caixa.className = 'lm-botoes';
  caixa.innerHTML = `
    <button type="button" id="lm-modo" data-t-aria="modo" data-t-title="modo"><svg class="lua" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg><svg class="sol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button>
    <button type="button" id="lm-idioma" data-t-title="idioma"></button>`;
  (document.querySelector('.lm-topo') ?? document.body).appendChild(caixa);
  caixa.querySelector('#lm-modo')!.addEventListener('click', () => {
    const claro = document.documentElement.dataset.modo !== 'claro';
    if (claro) document.documentElement.dataset.modo = 'claro'; else delete document.documentElement.dataset.modo;
    guardar('modo', claro ? 'claro' : 'escuro');
  });
  const botaoIdioma = caixa.querySelector<HTMLElement>('#lm-idioma')!;
  const rotular = () => {
    const sigla = idioma === 'pt' ? 'EN' : 'PT';
    botaoIdioma.textContent = sigla;
    botaoIdioma.setAttribute('aria-label', `${sigla}: ${t('idioma')}`);
  };
  rotular();
  botaoIdioma.addEventListener('click', () => {
    idioma = idioma === 'pt' ? 'en' : 'pt';
    guardar('lumiere:idioma', idioma);
    rotular();
    traduzirPagina();
    aoTrocarIdioma();
  });
}

/** Modo claro ou escuro, idioma e textos, sem abrir nem criar projeto. */
export function prepararTextos(textos: Dicionario) {
  const modo = guardado('modo');
  if (modo === 'claro' || (!modo && matchMedia('(prefers-color-scheme: light)').matches)) document.documentElement.dataset.modo = 'claro';
  const salvo = guardado('lumiere:idioma');
  idioma = salvo === 'en' || salvo === 'pt' ? salvo : navigator.language?.toLowerCase().startsWith('pt') ? 'pt' : 'en';
  dic = { ...COMUM, ...textos };
}

export function iniciar(opcoes: { ferramenta: FerramentaId; titulo: { pt: string; en: string }; textos: Dicionario; aoTrocarIdioma?: () => void; offline?: string }) {
  prepararTextos(opcoes.textos);
  const lido = lerSalvo(), rapido = lido?.projeto ?? null;
  projeto = comUid(rapido ?? createProject(t('semTitulo')));
  if (rapido && (!uidDe(rapido) || lido?.consertado)) persistir(projeto);
  carregando = !rapido && !!guardado(CHAVE_ATUAL);
  const inicial = projeto, ilegivel = !rapido && !!guardado(CHAVE_NAVEGADOR);
  montarTopo(opcoes.ferramenta, opcoes.titulo);
  montarBotoes(() => { opcoes.aoTrocarIdioma?.(); ouvintes.forEach((f) => f(projeto)); document.title = `${t('titulo-ferramenta')} · Projeto Lumière`; });
  traduzirPagina();
  document.title = `${t('titulo-ferramenta')} · Projeto Lumière`;
  window.addEventListener('storage', (e) => { if (e.key === CHAVE_NAVEGADOR || e.key === CHAVE_ATUAL) void sincronizar(); });
  if (lido?.consertado) avisar(t('consertado'), 8000);
  const avisarIlegivel = () => { if (ilegivel && projeto === inicial) avisar(t('ilegivel'), 8000); };
  if (carregando) setTimeout(() => void sincronizar().finally(() => { carregando = false; avisarIlegivel(); }));
  else avisarIlegivel();
  if (opcoes.offline && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register(opcoes.offline).catch(() => undefined);
}

export async function arquivoParaDataUrl(f: Blob): Promise<string> {
  return new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = erro; r.readAsDataURL(f); });
}

export function miniatura(fonte: CanvasImageSource, largura: number, altura: number, max = 480, qualidade = 0.82): string {
  const e = Math.min(1, max / largura), cv = document.createElement('canvas');
  cv.width = Math.round(largura * e); cv.height = Math.round(altura * e);
  cv.getContext('2d')!.drawImage(fonte, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/jpeg', qualidade);
}
