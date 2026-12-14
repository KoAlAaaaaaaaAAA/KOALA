import { describe, expect, it } from 'vitest';
import {
  checkSolutionFile,
  EMPTY_FILE_MESSAGE,
  FILE_TOO_LARGE_MESSAGE,
  INVALID_FILE_TYPE_MESSAGE,
  MAX_SOLUTION_FILE_BYTES,
  sanitizeFileName,
  type UploadedSolutionFile,
} from './submission-file.js';

const PDF = Buffer.from('%PDF-1.7\n%test\n');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);

function upload(
  originalname: string,
  buffer: Buffer,
  mimetype = 'application/octet-stream',
): UploadedSolutionFile {
  return { originalname, buffer, mimetype, size: buffer.length };
}

describe('checkSolutionFile (KOALA-104)', () => {
  it('przyjmuje PDF, PNG i JPG, wykrywając typ po zawartości', () => {
    const pdf = checkSolutionFile(upload('rozwiazanie.pdf', PDF));
    const png = checkSolutionFile(upload('skan.PNG', PNG));
    const jpg = checkSolutionFile(upload('foto.jpeg', JPG));

    expect(pdf).toMatchObject({
      ok: true,
      file: { fileType: 'application/pdf', fileSize: PDF.length },
    });
    expect(png).toMatchObject({ ok: true, file: { fileType: 'image/png' } });
    expect(jpg).toMatchObject({ ok: true, file: { fileType: 'image/jpeg' } });
  });

  it('liczy skrót SHA-256 zapisanego pliku', () => {
    const result = checkSolutionFile(upload('a.pdf', PDF));
    expect(result.ok && result.file.fileSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('odrzuca plik o zawartości niezgodnej z rozszerzeniem', () => {
    expect(
      checkSolutionFile(upload('wirus.pdf', Buffer.from('MZ...'))),
    ).toEqual({ ok: false, message: INVALID_FILE_TYPE_MESSAGE });
    expect(checkSolutionFile(upload('obraz.pdf', PNG))).toEqual({
      ok: false,
      message: INVALID_FILE_TYPE_MESSAGE,
    });
    expect(checkSolutionFile(upload('dokument.docx', PDF))).toEqual({
      ok: false,
      message: INVALID_FILE_TYPE_MESSAGE,
    });
  });

  it('odrzuca pusty i zbyt duży plik', () => {
    expect(checkSolutionFile(upload('a.pdf', Buffer.alloc(0)))).toEqual({
      ok: false,
      message: EMPTY_FILE_MESSAGE,
    });
    const big = Buffer.alloc(MAX_SOLUTION_FILE_BYTES + 1);
    PDF.copy(big);
    expect(checkSolutionFile(upload('a.pdf', big))).toEqual({
      ok: false,
      message: FILE_TOO_LARGE_MESSAGE,
    });
  });
});

describe('sanitizeFileName', () => {
  it('usuwa ścieżkę i znaki sterujące', () => {
    expect(sanitizeFileName('C:\\Users\\uczen\\zad\u0001.pdf')).toBe('zad.pdf');
    expect(sanitizeFileName('../../etc/passwd.pdf')).toBe('passwd.pdf');
  });

  it('przywraca polskie znaki z nazwy podanej przez multera (latin1)', () => {
    const latin1 = Buffer.from('rozwiązanie.pdf', 'utf8').toString('latin1');
    expect(sanitizeFileName(latin1)).toBe('rozwiązanie.pdf');
    expect(sanitizeFileName('rozwiązanie.pdf')).toBe('rozwiązanie.pdf');
  });

  it('skraca bardzo długą nazwę z zachowaniem rozszerzenia', () => {
    const name = sanitizeFileName(`${'a'.repeat(300)}.pdf`);
    expect(name).toHaveLength(255);
    expect(name.endsWith('.pdf')).toBe(true);
  });
});
