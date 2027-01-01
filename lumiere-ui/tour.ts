import { idiomaAtual } from './ui';

export interface Passo { alvo: string; pt: string; en: string }
const TEXTO = {
  ajuda: { pt: 'Como usar', en: 'How it works' }, pular: { pt: 'Pular', en: 'Skip' }, proximo: { pt: 'Próximo', en: 'Next' }, fim: { pt: 'Começar', en: 'Start' },
  de: { pt: 'Passo {a} de {b}', en: 'Step {a} of {b}' },
};
const t = (k: keyof typeof TEXTO) => TEXTO[k][idiomaAtual() === 'en' ? 'en' : 'pt'];
const visivel = (el: Element | null): el is HTMLElement => !!el && el.getClientRects().length > 0;

/** Mostra o caminho da ferramenta na primeira visita, e de novo quando a pessoa toca no "?". */
export function criarTour(ferramenta: string, passos: Passo[]) {
  const chave = `lumiere:tour:${ferramenta}`, caixa = document.querySelector('.lm-botoes');
  const botao = document.createElement('button');
  botao.type = 'button'; botao.id = 'lm-ajuda'; botao.textContent = '?';
  caixa?.prepend(botao);
  const rotular = () => { botao.title = t('ajuda'); botao.setAttribute('aria-label', t('ajuda')); };
  rotular();

  let cartao: HTMLElement | null = null, alvo: HTMLElement | null = null, i = 0, usaveis: Passo[] = [];
  const visto = () => { try { return !!localStorage.getItem(chave); } catch { return true; } };
  const marcar = () => { try { localStorage.setItem(chave, '1'); } catch { return; } };

  function fechar(devolver = true) {
    if (!cartao) return;
    cartao.remove(); cartao = null;
    alvo?.classList.remove('lm-alvo'); alvo = null;
    marcar();
    if (devolver) botao.focus({ preventScroll: true });
  }
  function posicionar() {
    if (!cartao || !alvo) return;
    if (innerWidth < 620) { cartao.style.left = cartao.style.top = ''; return; }
    const r = alvo.getBoundingClientRect(), w = cartao.offsetWidth, h = cartao.offsetHeight, F = 14;
    const lugares = [[r.right + F, r.top], [r.left - w - F, r.top], [r.left, r.bottom + F], [r.left, r.top - h - F]], cabe = ([x, y]: number[]) => x >= 8 && y >= 8 && x + w <= innerWidth - 8 && y + h <= innerHeight - 8;
    const [x, y] = lugares.find(cabe) ?? [Math.min(innerWidth - w - 20, r.right - w - F), Math.min(innerHeight - h - 20, r.bottom - h - F)];
    cartao.style.left = `${Math.max(8, x)}px`; cartao.style.top = `${Math.max(8, y)}px`;
  }
  function mostrar() {
    if (!cartao) return;
    const p = usaveis[i], ultimo = i === usaveis.length - 1;
    alvo?.classList.remove('lm-alvo');
    alvo = document.querySelector<HTMLElement>(p.alvo);
    alvo?.classList.add('lm-alvo');
    const r = alvo?.getBoundingClientRect();
    if (r && (r.top < 0 || r.bottom > innerHeight)) alvo!.scrollIntoView({ block: r.height > innerHeight * 0.7 ? 'start' : 'center' });
    cartao.querySelector('p')!.textContent = p[idiomaAtual() === 'en' ? 'en' : 'pt'];
    cartao.querySelector('small')!.textContent = `${i + 1}/${usaveis.length}`;
    cartao.querySelector('small')!.setAttribute('aria-label', t('de').replace('{a}', String(i + 1)).replace('{b}', String(usaveis.length)));
    cartao.querySelector<HTMLElement>('[data-tour=pular]')!.textContent = t('pular');
    cartao.querySelector<HTMLElement>('[data-tour=pular]')!.hidden = ultimo;
    cartao.querySelector<HTMLElement>('[data-tour=proximo]')!.textContent = t(ultimo ? 'fim' : 'proximo');
    posicionar();
  }
  function abrir() {
    fechar(false);
    usaveis = passos.filter((p) => visivel(document.querySelector(p.alvo)));
    if (!usaveis.length) return;
    i = 0;
    cartao = document.createElement('div');
    cartao.className = 'lm-tour'; cartao.setAttribute('role', 'dialog'); cartao.setAttribute('aria-label', t('ajuda'));
    cartao.innerHTML = '<p aria-live="polite"></p><div><small></small><button type="button" class="pequeno" data-tour="pular"></button><button type="button" class="pequeno primario" data-tour="proximo"></button></div>';
    document.body.append(cartao);
    cartao.querySelector('[data-tour=pular]')!.addEventListener('click', () => fechar());
    cartao.querySelector('[data-tour=proximo]')!.addEventListener('click', () => { if (++i < usaveis.length) mostrar(); else fechar(); });
    mostrar();
  }
  botao.addEventListener('click', () => { if (cartao) fechar(); else { abrir(); document.querySelector<HTMLElement>('.lm-tour [data-tour=proximo]')?.focus({ preventScroll: true }); } });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') fechar(); });
  addEventListener('resize', posicionar);
  addEventListener('scroll', posicionar, { passive: true, capture: true });
  document.getElementById('lm-idioma')?.addEventListener('click', () => { rotular(); mostrar(); });
  if (new URLSearchParams(location.search).has('tour') || (!navigator.webdriver && !visto())) setTimeout(abrir, 700);
}
