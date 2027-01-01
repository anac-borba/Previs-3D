// Decodificação de um bloco PIZ do OpenEXR: Huffman, transformada wavelet inversa (Haar 2D) e tabela de valores usados.

const SIMBOLOS = 65537;
const BITS_TABELA = 12;
const COMPRIMENTO_MAXIMO = 58;
const TAMANHO_MAPA = 8192;

const corrompido = () => new Error('O arquivo EXR tem um bloco PIZ corrompido.');

export function huffman(entrada: Uint8Array, total: number): Uint16Array {
  if (entrada.length < 20) throw corrompido();
  const v = new DataView(entrada.buffer, entrada.byteOffset, entrada.byteLength);
  const primeiro = v.getUint32(0, true), ultimo = v.getUint32(4, true), bitsDados = v.getUint32(12, true);
  if (primeiro >= SIMBOLOS || ultimo >= SIMBOLOS) throw corrompido();

  let pos = 160;
  const fimEntrada = entrada.length * 8;
  const ler = (n: number) => {
    if (pos + n > fimEntrada) throw corrompido();
    const i = pos >> 3, r = (((entrada[i] << 8) | entrada[i + 1]) >> (16 - n - (pos & 7))) & ((1 << n) - 1);
    pos += n;
    return r;
  };

  const comprimentos = new Uint8Array(SIMBOLOS);
  for (let s = primeiro; s <= ultimo;) {
    const c = ler(6);
    if (c <= COMPRIMENTO_MAXIMO) { comprimentos[s++] = c; continue; }
    s += c === 63 ? ler(8) + 6 : c - 57;
    if (s > ultimo + 1) throw corrompido();
  }
  pos = Math.ceil(pos / 8) * 8;
  const fim = pos + bitsDados;
  if (fim > fimEntrada) throw corrompido();

  // Códigos canônicos: os mais longos têm os menores valores, por isso um código ainda incompleto é sempre menor que `inicio[c]`.
  const quantos = new Uint32Array(COMPRIMENTO_MAXIMO + 2), inicio = new Uint32Array(COMPRIMENTO_MAXIMO + 2), base = new Uint32Array(COMPRIMENTO_MAXIMO + 2);
  for (let s = primeiro; s <= ultimo; s++) if (comprimentos[s]) quantos[comprimentos[s]]++;
  for (let c = COMPRIMENTO_MAXIMO; c > 0; c--) inicio[c] = (inicio[c + 1] + quantos[c + 1]) >>> 1;
  for (let c = 1; c <= COMPRIMENTO_MAXIMO; c++) base[c + 1] = base[c] + quantos[c];
  const ordenados = new Uint32Array(SIMBOLOS), proximo = base.slice();
  const tabela = new Uint32Array(1 << BITS_TABELA);
  for (let s = primeiro; s <= ultimo; s++) {
    const c = comprimentos[s];
    if (!c) continue;
    const ordem = proximo[c]++;
    ordenados[ordem] = s;
    if (c <= BITS_TABELA) {
      const codigo = inicio[c] + ordem - base[c], resto = BITS_TABELA - c;
      tabela.fill(s * 64 + c, codigo << resto, (codigo + 1) << resto);
    }
  }

  const saida = new Uint16Array(total);
  let o = 0;
  while (pos < fim) {
    const i = pos >> 3;
    const janela = (((entrada[i] << 16) | (entrada[i + 1] << 8) | entrada[i + 2]) >> (24 - BITS_TABELA - (pos & 7))) & ((1 << BITS_TABELA) - 1);
    const achado = tabela[janela];
    let simbolo: number;
    if (achado) { simbolo = achado >>> 6; pos += achado & 63; }
    else {
      let codigo = janela, c = BITS_TABELA;
      pos += BITS_TABELA;
      do {
        if (++c > COMPRIMENTO_MAXIMO || pos >= fim) throw corrompido();
        codigo = codigo * 2 + ((entrada[pos >> 3] >> (7 - (pos & 7))) & 1);
        pos++;
      } while (codigo < inicio[c]);
      if (codigo >= inicio[c] + quantos[c]) throw corrompido();
      simbolo = ordenados[base[c] + codigo - inicio[c]];
    }
    if (simbolo === ultimo) {
      const vezes = ler(8);
      if (o === 0 || o + vezes > total) throw corrompido();
      saida.fill(saida[o - 1], o, o + vezes);
      o += vezes;
    } else {
      if (o >= total) throw corrompido();
      saida[o++] = simbolo;
    }
  }
  if (o !== total || pos !== fim) throw corrompido();
  return saida;
}

function desfazerPar14(d: Uint16Array, i: number, j: number) {
  const h = (d[j] << 16) >> 16, a = ((d[i] << 16) >> 16) + (h & 1) + (h >> 1);
  d[i] = a; d[j] = a - h;
}

function desfazerPar16(d: Uint16Array, i: number, j: number) {
  const h = d[j], b = (d[i] - (h >> 1)) & 0xffff;
  d[j] = b; d[i] = h + b - 0x8000;
}

function waveletInversa(d: Uint16Array, ini: number, nx: number, ox: number, ny: number, oy: number, maximo: number) {
  const par = maximo < 1 << 14 ? desfazerPar14 : desfazerPar16;
  const menor = Math.min(nx, ny);
  let p2 = 1;
  while (p2 * 2 <= menor) p2 *= 2;
  for (let p = p2 >> 1; p >= 1; p2 = p, p >>= 1) {
    const dx = ox * p, dy = oy * p;
    let y = 0;
    for (; y + p2 <= ny; y += p2) {
      let x = 0;
      for (; x + p2 <= nx; x += p2) {
        const i = ini + y * oy + x * ox;
        par(d, i, i + dy); par(d, i + dx, i + dx + dy);
        par(d, i, i + dx); par(d, i + dy, i + dy + dx);
      }
      if (nx & p) { const i = ini + y * oy + x * ox; par(d, i, i + dy); }
    }
    if (ny & p) for (let x = 0; x + p2 <= nx; x += p2) { const i = ini + y * oy + x * ox; par(d, i, i + dx); }
  }
}

/** Devolve o bloco na mesma disposição de um bloco sem compressão: linha a linha, canal a canal, little-endian. */
export function descomprimirPiz(entrada: Uint8Array, largura: number, linhas: number, bytesPorCanal: number[]): Uint8Array {
  const v = new DataView(entrada.buffer, entrada.byteOffset, entrada.byteLength);
  if (entrada.length < 8) throw corrompido();
  const min = v.getUint16(0, true), max = v.getUint16(2, true);
  let p = 4;
  const mapa = new Uint8Array(TAMANHO_MAPA);
  if (max >= TAMANHO_MAPA) throw corrompido();
  if (min <= max) {
    const n = max - min + 1;
    if (p + n + 4 > entrada.length) throw corrompido();
    mapa.set(entrada.subarray(p, p + n), min);
    p += n;
  }
  const valores = new Uint16Array(65536);
  let usados = 1;
  for (let i = 1; i < 65536; i++) if (mapa[i >> 3] & (1 << (i & 7))) valores[usados++] = i;

  const tamanho = v.getUint32(p, true);
  p += 4;
  if (p + tamanho > entrada.length) throw corrompido();
  const palavras = bytesPorCanal.map((b) => b / 2);
  const dados = huffman(entrada.subarray(p, p + tamanho), largura * linhas * palavras.reduce((s, n) => s + n, 0));

  let ini = 0;
  for (const n of palavras) {
    for (let k = 0; k < n; k++) waveletInversa(dados, ini + k, largura, n, linhas, largura * n, usados - 1);
    ini += largura * linhas * n;
  }

  const saida = new Uint8Array(dados.length * 2);
  let q = 0;
  for (let l = 0; l < linhas; l++) {
    let canal = 0;
    for (const n of palavras) {
      const linha = canal + l * largura * n;
      for (let i = 0; i < largura * n; i++) { const w = valores[dados[linha + i]]; saida[q++] = w & 0xff; saida[q++] = w >> 8; }
      canal += largura * linhas * n;
    }
  }
  return saida;
}
