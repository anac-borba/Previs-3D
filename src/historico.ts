/** Histórico de estados já prontos para comparar. Cada passo guarda a cena inteira. */
export function criarHistorico<T>(ler: () => T, aplicar: (estado: T) => void, aoMudar: () => void, limite = 100) {
  const copiar = (v: T) => JSON.stringify(v);
  let atual = copiar(ler()), passados: string[] = [], futuros: string[] = [], espera = 0;

  function registrar() {
    clearTimeout(espera);
    const agora = copiar(ler());
    if (agora === atual) return;
    passados.push(atual);
    if (passados.length > limite) passados.shift();
    atual = agora;
    futuros = [];
    aoMudar();
  }
  function andar(de: string[], para: string[]) {
    const alvo = de.pop();
    if (alvo === undefined) return false;
    para.push(atual);
    atual = alvo;
    aplicar(JSON.parse(alvo));
    atual = copiar(ler());
    aoMudar();
    return true;
  }
  return {
    registrar,
    /** Junta as mudanças seguidas de um mesmo gesto em um passo só. */
    agendar() { clearTimeout(espera); espera = setTimeout(registrar, 400) as unknown as number; },
    desfazer() { registrar(); return andar(passados, futuros); },
    refazer() { registrar(); return andar(futuros, passados); },
    reiniciar() { clearTimeout(espera); atual = copiar(ler()); passados = []; futuros = []; aoMudar(); },
    /** Uma mudança que não veio de quem usa, como o quadro do exemplo que termina de carregar. */
    absorver() { if (!passados.length) atual = copiar(ler()); },
    podeDesfazer: () => passados.length > 0,
    podeRefazer: () => futuros.length > 0,
  };
}
