import { describe, expect, it } from 'vitest';
import {
  formatCountdown,
  getStageTimeState,
  MAX_SOLUTION_FILE_BYTES,
  validateSolutionFile,
} from '@/app/student/tasks/submission-helpers';

describe('Walidacja plików i czasu etapu ucznia', () => {
  it('akceptuje poprawne pliki PDF, JPG i PNG do 10 MB', () => {
    expect(
      validateSolutionFile({ name: 'rozwiazanie.pdf', size: 1024, type: 'application/pdf' }),
    ).toBeNull();
    expect(
      validateSolutionFile({ name: 'skan.JPG', size: MAX_SOLUTION_FILE_BYTES, type: 'image/jpeg' }),
    ).toBeNull();
    expect(
      validateSolutionFile({ name: 'wykres.png', size: 5000, type: 'image/png' }),
    ).toBeNull();
  });

  it('odrzuca niedozwolony typ, pusty plik i plik powyżej 10 MB', () => {
    expect(
      validateSolutionFile({ name: 'skrypt.exe', size: 1000, type: 'application/x-msdownload' }),
    ).toMatch(/Nieobsługiwany format pliku/);
    expect(
      validateSolutionFile({ name: 'pusty.pdf', size: 0, type: 'application/pdf' }),
    ).toMatch(/pusty/);
    expect(
      validateSolutionFile({
        name: 'duzy.pdf',
        size: MAX_SOLUTION_FILE_BYTES + 1,
        type: 'application/pdf',
      }),
    ).toMatch(/10 MB/);
  });

  it('wylicza fazę czasu etapu i blokadę po terminie', () => {
    const now = Date.parse('2026-12-14T12:00:00Z');
    const upcoming = getStageTimeState(
      { startsAt: '2026-12-14T13:00:00Z', endsAt: '2026-12-14T15:00:00Z' },
      now,
    );
    expect(upcoming.phase).toBe('upcoming');
    expect(upcoming.canSubmit).toBe(false);

    const open = getStageTimeState(
      { startsAt: '2026-12-14T10:00:00Z', endsAt: '2026-12-14T15:00:00Z' },
      now,
    );
    expect(open.phase).toBe('open');
    expect(open.canSubmit).toBe(true);
    expect(open.remainingMs).toBe(3 * 3600 * 1000);

    const closed = getStageTimeState(
      { startsAt: '2026-12-14T10:00:00Z', endsAt: '2026-12-14T11:59:59Z' },
      now,
    );
    expect(closed.phase).toBe('closed');
    expect(closed.canSubmit).toBe(false);
  });

  it('formatuje licznik czasu', () => {
    expect(formatCountdown(3661 * 1000)).toBe('01:01:01');
    expect(formatCountdown(90_000_000)).toBe('1 dzień 01:00:00');
  });
});
