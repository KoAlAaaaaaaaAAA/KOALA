// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from './navigation-mock';
import StudentDashboardPage from '@/app/student/dashboard/page';
import { jsonResponse, mockFetch } from '../helpers';

describe('Panel ucznia', () => {
  beforeEach(() => router.replace.mockReset());

  it('pokazuje drużynę i skład', async () => {
    mockFetch(
      jsonResponse({
        id: 's1',
        firstName: 'Ola',
        login: 'ola.k7f3',
        team: {
          id: 't1',
          name: 'Pitagorejczycy',
          schoolName: 'SP 1',
          categoryName: 'Klasy 7–8',
          members: [
            { id: 's1', firstName: 'Ola' },
            { id: 's2', firstName: 'Bartek' },
          ],
        },
      }),
    );
    render(<StudentDashboardPage />);
    expect(await screen.findByRole('heading', { name: 'Pitagorejczycy' })).toBeInTheDocument();
    expect(screen.getByText('Bartek')).toBeInTheDocument();
    expect(screen.getByText('Ola (ola.k7f3)')).toBeInTheDocument();
    expect(screen.getByText('SP 1')).toBeInTheDocument();
  });

  it('bez drużyny (np. po archiwizacji edycji) pokazuje pusty profil', async () => {
    mockFetch(jsonResponse({ id: 's1', firstName: 'Ola', login: 'ola', team: null }));
    render(<StudentDashboardPage />);
    expect(
      await screen.findByText('Nie jesteś aktualnie przypisany do żadnej drużyny.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Brak drużyny' })).toBeInTheDocument();
  });

  it.each([
    [401, {}, '/student/login'],
    [403, { code: 'ACCOUNT_DEACTIVATED' }, '/student/login?reason=deactivated'],
    [403, { code: 'PASSWORD_CHANGE_REQUIRED' }, '/student/set-password'],
  ])('%i %o przekierowuje na %s', async (status, body, target) => {
    mockFetch(jsonResponse({ message: 'x', ...body }, status));
    render(<StudentDashboardPage />);
    await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith(target));
  });
});
