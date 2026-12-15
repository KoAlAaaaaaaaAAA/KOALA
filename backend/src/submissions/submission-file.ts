import { createHash } from 'node:crypto';
import { basename } from 'node:path';

/** Maksymalny rozmiar pliku rozwiązania (KOALA-19: 10 MB). */
export const MAX_SOLUTION_FILE_BYTES = 10 * 1024 * 1024;

/** Najdłuższa odpowiedź tekstowa. */
export const MAX_ANSWER_TEXT_LENGTH = 5000;

/** Plik z formularza (podzbiór pól pliku z multera). */
export interface UploadedSolutionFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

interface AllowedType {
  mime: string;
  extensions: readonly string[];
  /** Pierwsze bajty pliku („magic number”) – typ sprawdzamy po treści. */
  signature: readonly number[];
}

/** Dozwolone formaty rozwiązań: PDF, JPG i PNG. */
const ALLOWED_TYPES: readonly AllowedType[] = [
  {
    mime: 'application/pdf',
    extensions: ['.pdf'],
    signature: [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
  },
  {
    mime: 'image/jpeg',
    extensions: ['.jpg', '.jpeg'],
    signature: [0xff, 0xd8, 0xff],
  },
  {
    mime: 'image/png',
    extensions: ['.png'],
    signature: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  },
];

export const INVALID_FILE_TYPE_MESSAGE =
  'Nieobsługiwany format pliku. Dozwolone są pliki PDF, JPG oraz PNG.';
export const FILE_TOO_LARGE_MESSAGE =
  'Plik jest za duży. Maksymalny dopuszczalny rozmiar to 10 MB.';
export const EMPTY_FILE_MESSAGE = 'Wybrany plik jest pusty.';

export interface CheckedSolutionFile {
  fileName: string;
  fileType: string;
  fileSize: number;
  fileSha256: string;
  data: Buffer;
}

export type SolutionFileCheck =
  { ok: true; file: CheckedSolutionFile } | { ok: false; message: string };

/**
 * Sprawdza plik rozwiązania (KOALA-104): rozmiar, rozszerzenie i faktyczną
 * zawartość. Typ MIME z przeglądarki nie jest wiarygodny, więc zapisujemy
 * typ wykryty po pierwszych bajtach, a rozszerzenie musi do niego pasować.
 */
export function checkSolutionFile(
  file: UploadedSolutionFile,
): SolutionFileCheck {
  const size = file.buffer.length;
  if (size === 0) {
    return { ok: false, message: EMPTY_FILE_MESSAGE };
  }
  if (size > MAX_SOLUTION_FILE_BYTES) {
    return { ok: false, message: FILE_TOO_LARGE_MESSAGE };
  }

  const fileName = sanitizeFileName(file.originalname);
  const extension = fileName.slice(fileName.lastIndexOf('.')).toLowerCase();
  const detected = ALLOWED_TYPES.find((type) =>
    type.signature.every((byte, index) => file.buffer[index] === byte),
  );
  if (!detected || !detected.extensions.includes(extension)) {
    return { ok: false, message: INVALID_FILE_TYPE_MESSAGE };
  }

  return {
    ok: true,
    file: {
      fileName,
      fileType: detected.mime,
      fileSize: size,
      fileSha256: createHash('sha256').update(file.buffer).digest('hex'),
      data: file.buffer,
    },
  };
}

/**
 * Sama nazwa pliku bez ścieżki i znaków sterujących, najwyżej 255 znaków
 * (z zachowaniem rozszerzenia). Multer podaje nazwę w latin1 – przywracamy UTF-8.
 */
export function sanitizeFileName(raw: string): string {
  // Znak spoza latin1 oznacza, że nazwa jest już poprawnym tekstem.
  const isLatin1 = !/[\u{100}-\u{10ffff}]/u.test(raw);
  const decoded = isLatin1 ? Buffer.from(raw, 'latin1').toString('utf8') : raw;
  const name = (decoded.includes('\u{fffd}') ? raw : decoded)
    .replace(/\p{Cc}/gu, '')
    .replace(/\\/g, '/')
    .trim();
  const base = basename(name) || 'rozwiazanie';
  if (base.length <= 255) return base;
  const dot = base.lastIndexOf('.');
  const extension = dot > 0 ? base.slice(dot, dot + 10) : '';
  return base.slice(0, 255 - extension.length) + extension;
}
