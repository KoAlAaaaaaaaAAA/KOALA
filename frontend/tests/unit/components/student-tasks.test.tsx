// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from './navigation-mock';
import StudentTasksPage from '@/app/student/tasks/page';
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

function makeTask(
  id: string,
  title: string,
  stageKind: 'STAGE_I_SERIES_1' | 'STAGE_II',
  endsAt: string,
) {
  return {
    id,
    title,
    content: `Treść zadania ${title}`,
    type: 'OPEN',
    maxPoints: 10,
    published: true,
    submissionStatus: null,
    edition: { id: 'ed-1', name: 'KOALA 2027', status: 'ACTIVE' },
    stage: {
      id: `st-${id}`,
      kind: stageKind,
      startsAt: '2026-01-01T00:00:00Z',
      endsAt,
    },
    category: { id: 'cat-1', name: 'Klasy 6–8' },
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

describe('Moduł „Zadania” w panelu ucznia (KOALA-154)', () => {
  beforeEach(() => {
    router.replace.mockReset();
  });

  it('wyświetla odblokowane zadania, filtruje po etapie i linkuje do formularza', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) => {
        const url = String(input);
        if (url === '/api/student/me') return jsonResponse(baseProfile);
        if (url.startsWith('/api/student/tasks')) {
          return jsonResponse({
            items: [
              makeTask('task-1', 'Liczby pierwsze', 'STAGE_I_SERIES_1', '2099-12-31T23:59:59Z'),
              makeTask('task-2', 'Geometria płaska', 'STAGE_II', '2020-01-01T00:00:00Z'),
            ],
            total: 2,
            page: 1,
            limit: 50,
          });
        }
        return jsonResponse({});
      }),
    );

    const user = userEvent.setup();
    render(<StudentTasksPage />);

    expect(
      await screen.findByRole('heading', { name: 'Liczby pierwsze' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Geometria płaska' })).toBeInTheDocument();

    const submitLink = screen.getByRole('link', { name: 'Prześlij rozwiązanie →' });
    expect(submitLink).toHaveAttribute('href', '/student/tasks/task-1');

    const detailsLink = screen.getByRole('link', { name: 'Zobacz szczegóły zadania →' });
    expect(detailsLink).toHaveAttribute('href', '/student/tasks/task-2');

    await user.selectOptions(screen.getByLabelText('Etap konkursu'), 'STAGE_II');
    expect(screen.queryByRole('heading', { name: 'Liczby pierwsze' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Geometria płaska' })).toBeInTheDocument();
  });

  it('pokazuje pusty stan i komunikat o braku drużyny', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) => {
        const url = String(input);
        if (url === '/api/student/me') {
          return jsonResponse({ ...baseProfile, team: null });
        }
        return jsonResponse({ items: [], total: 0, page: 1, limit: 50 });
      }),
    );

    render(<StudentTasksPage />);

    expect(
      await screen.findByRole('heading', { name: 'Brak dostępnych zadań' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Nie jesteś aktualnie przypisany do drużyny w aktywnej edycji',
    );
  });

  it('przekierowuje na /student/login przy 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => jsonResponse({ message: 'Unauthorized' }, 401)),
    );

    render(<StudentTasksPage />);
    await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith('/student/login'));
  });
});
