import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { gerarPdf } from '../src/pdf.ts';

const JPEG_1PX = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAACAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwC5RRRXxx9mf//Z', 'base64'));

test('o PDF do storyboard tem as páginas certas e o xref aponta para os objetos', () => {
  const quadros = Array.from({ length: 7 }, (_, i) => ({ jpeg: JPEG_1PX, largura: 4, altura: 2, titulo: `${i + 1}. Plano médio · Marta`, linhas: ['35 mm · Super 35 · 2.39:1', 'altura 1,60 m · tilt −4°'] }));
  const pdf = gerarPdf('Storyboard — Curta', 'Projeto Lumière', quadros);
  const texto = Buffer.from(pdf).toString('latin1');
  assert.ok(texto.startsWith('%PDF-1.4'));
  assert.match(texto, /\/Count 2/);
  assert.match(texto, /Plano m\xe9dio/);
  const inicio = Number(texto.match(/startxref\n(\d+)/)![1]);
  assert.equal(texto.slice(inicio, inicio + 4), 'xref');
  const offsets = [...texto.slice(inicio).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
  offsets.forEach((o, i) => assert.equal(texto.slice(o, o + `${i + 1} 0 obj`.length), `${i + 1} 0 obj`));
  if (existsSync('/usr/bin/qpdf')) {
    writeFileSync('/tmp/storyboard-teste.pdf', pdf);
    execFileSync('qpdf', ['--check', '/tmp/storyboard-teste.pdf']);
  }
});
