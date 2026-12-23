export interface QuadroPdf { jpeg: Uint8Array; largura: number; altura: number; titulo: string; linhas: string[] }

const WINANSI: Record<string, number> = { '—': 0x97, '–': 0x96, '’': 0x92, '‘': 0x91, '“': 0x93, '”': 0x94, '…': 0x85, '•': 0x95, '€': 0x80 };

function texto(s: string): string {
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    const b = WINANSI[ch] ?? (c < 256 ? c : 0x3f);
    const x = String.fromCharCode(b);
    out += x === '(' || x === ')' || x === '\\' ? '\\' + x : x;
  }
  return out;
}

const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

export function dataUrlParaBytes(url: string): Uint8Array {
  const b64 = url.slice(url.indexOf(',') + 1);
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function gerarPdf(titulo: string, subtitulo: string, quadros: QuadroPdf[]): Uint8Array<ArrayBuffer> {
  const W = 842, H = 595, M = 36, COLS = 3, ROWS = 2;
  const celW = (W - M * 2 - (COLS - 1) * 18) / COLS;
  const imgH = celW / 2.39 + 0;
  const celH = (H - M * 2 - 60 - (ROWS - 1) * 18) / ROWS;
  const objetos: (Uint8Array | string)[] = [];
  const novo = (conteudo: Uint8Array | string) => { objetos.push(conteudo); return objetos.length; };
  const catalogo = novo(''), paginas = novo(''), fonte = novo('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'), negrito = novo('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids: number[] = [];
  const porPagina = COLS * ROWS, totalPaginas = Math.max(1, Math.ceil(quadros.length / porPagina));
  for (let pg = 0; pg < totalPaginas; pg++) {
    const itens = quadros.slice(pg * porPagina, (pg + 1) * porPagina);
    const imagens: string[] = [];
    let cs = `BT /F2 18 Tf ${M} ${H - M - 14} Td (${texto(titulo)}) Tj ET\n`;
    cs += `BT /F1 10 Tf 0.35 0.33 0.31 rg ${M} ${H - M - 32} Td (${texto(subtitulo)}) Tj ET\n`;
    cs += `BT /F1 9 Tf 0.5 0.5 0.5 rg ${W - M - 60} ${M - 18} Td (${pg + 1} / ${totalPaginas}) Tj ET\n`;
    itens.forEach((q, i) => {
      const col = i % COLS, lin = Math.floor(i / COLS);
      const x = M + col * (celW + 18), topo = H - M - 60 - lin * (celH + 18);
      const escala = Math.min(celW / q.largura, imgH / q.altura);
      const iw = q.largura * escala, ih = q.altura * escala;
      const img = novo(Uint8Array.from([...bytes(`<< /Type /XObject /Subtype /Image /Width ${q.largura} /Height ${q.altura} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${q.jpeg.length} >>\nstream\n`), ...q.jpeg, ...bytes('\nendstream')]));
      imagens.push(`/I${img} ${img} 0 R`);
      cs += `0 0 0 rg ${x} ${topo - imgH} ${celW} ${imgH} re f\n`;
      cs += `q ${iw.toFixed(2)} 0 0 ${ih.toFixed(2)} ${(x + (celW - iw) / 2).toFixed(2)} ${(topo - imgH + (imgH - ih) / 2).toFixed(2)} cm /I${img} Do Q\n`;
      cs += `BT /F2 10 Tf 0.09 0.07 0.04 rg ${x} ${topo - imgH - 14} Td (${texto(q.titulo)}) Tj ET\n`;
      q.linhas.forEach((l, k) => { cs += `BT /F1 8 Tf 0.36 0.35 0.31 rg ${x} ${topo - imgH - 27 - k * 11} Td (${texto(l)}) Tj ET\n`; });
    });
    const conteudo = bytes(cs);
    const stream = novo(Uint8Array.from([...bytes(`<< /Length ${conteudo.length} >>\nstream\n`), ...conteudo, ...bytes('\nendstream')]));
    kids.push(novo(`<< /Type /Page /Parent ${paginas} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${fonte} 0 R /F2 ${negrito} 0 R >> /XObject << ${imagens.join(' ')} >> >> /Contents ${stream} 0 R >>`));
  }
  objetos[catalogo - 1] = `<< /Type /Catalog /Pages ${paginas} 0 R >>`;
  objetos[paginas - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  const partes: Uint8Array[] = [bytes('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')];
  const offsets: number[] = [];
  let pos = partes[0].length;
  objetos.forEach((o, i) => {
    const corpo = typeof o === 'string' ? bytes(o) : o;
    const bloco = Uint8Array.from([...bytes(`${i + 1} 0 obj\n`), ...corpo, ...bytes('\nendobj\n')]);
    offsets.push(pos); partes.push(bloco); pos += bloco.length;
  });
  const xref = `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objetos.length + 1} /Root ${catalogo} 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
  partes.push(bytes(xref));
  const total = new Uint8Array(partes.reduce((a, p) => a + p.length, 0));
  let k = 0;
  for (const p of partes) { total.set(p, k); k += p.length; }
  return total;
}
