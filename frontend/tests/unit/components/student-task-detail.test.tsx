// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { router, setRouteParams } from './navigation-mock';
import StudentTaskDetailPage from '@/app/student/tasks/[id]/page';
import { jsonResponse } from '../helpers';

const baseProfile = {
  id: 's1',
  firstName: 'Ola',
  login: 'ola.k1',
  team: {
    id: 'team-1',
    name: 'Pitagorejczycy',
    schoolName: 'SP 1',
    categoryName: 'Klasy 6–8',
    members: [{ id: 's1', firstName: 'Ola' }],
  },
};

function makeTask(endsAt: string) {
  return {
    id: 'task-1',
    title: 'Suma kątów',
    content: 'Udowodnij twierdzenie.',
    type: 'OPEN',
    maxPoints: 10,
    published: true,
    edition: { id: 'ed-1', name: 'KOALA 2027', status: 'ACTIVE' },
    stage: {
      id: 'st-1',
      kind: 'STAGE_I_SERIES_1',
      startsAt: '2026-01-01T00:00:00Z',
      endsAt,
    },
    category: { id: 'cat-1', name: 'Klasy 6–8' },
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

describe('Widok zadania ucznia z uploadem i historią', () => {
  beforeEach(() => {
    router.replace.mockReset();
    setRouteParams({ id: 'task-1' });
  });

  it('waliduje plik, wysyła rozwiązanie i wyświetla komunikat oraz historię', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url === '/api/student/me') return jsonResponse(baseProfile);
      if (url === '/api/student/tasks/task-1') {
        return jsonResponse(makeTask('2099-12-31T23:59:59Z'));
      }
      if (url === '/api/student/tasks/task-1/submissions' && (!init?.method || init.method === 'GET')) {
        return jsonResponse([]);
      }
      if (url === '/api/student/tasks/task-1/submissions' && init?.method === 'POST') {
        return jsonResponse(
          {
            id: 'sub-1',
            taskId: 'task-1',
            fileName: 'rozwiazanie.pdf',
            fileSize: 2048,
            status: 'SUBMITTED',
            submittedAt: '2026-12-14T10:00:00Z',
            submittedBy: { id: 's1', firstName: 'Ola', login: 'ola.k1' },
          },
          201,
        );
      }
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    render(<StudentTaskDetailPage />);

    expect(await screen.findByRole('heading', { name: 'Suma kątów' })).toBeInTheDocument();

    const fileInput = screen.getByLabelText('Plik z rozwiązaniem') as HTMLInputElement;

    // Zły typ pliku -> błąd walidacji
    const badFile = new File(['abc'], 'wirus.exe', { type: 'application/octet-stream' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(screen.getByRole('alert')).toHaveTextContent('Nieobsługiwany format pliku');

    // Poprawny PDF -> zapis
    const pdf = new File(['%PDF-1.4'], 'rozwiazanie.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdf] } });
    expect(screen.getByText('rozwiazanie.pdf')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Wyślij rozwiązanie' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Rozwiązanie zostało zapisane');
    expect(screen.getByText('Wersja #1', { exact: false })).toBeInTheDocument();
  });

  it('blokuje wysyłanie po upływie czasu końcowego etapu', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) => {
        const url = String(input);
        if (url === '/api/student/me') return jsonResponse(baseProfile);
        if (url === '/api/student/tasks/task-1') {
          return jsonResponse(makeTask('2020-01-01T00:00:00Z'));
        }
        return jsonResponse([]);
      }),
    );

    render(<StudentTaskDetailPage />);
    expect(await screen.findByRole('heading', { name: 'Suma kątów' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Czas na przesłanie rozwiązania minął');
    expect(screen.getByRole('button', { name: 'Wyślij rozwiązanie' })).toBeDisabled();
  });
});
