// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from './navigation-mock';
import NewTeamPage from '@/app/dashboard/teams/new/page';
import { jsonResponse, mockFetch } from '../helpers';

const categories = [
  { id: 'c1', name: 'Szkoła podstawowa, klasy 6–8', minMembers: 3, maxMembers: 4 },
  { id: 'c2', name: 'Szkoła ponadpodstawowa', minMembers: 3, maxMembers: 4 },
];

describe('Nowa drużyna', () => {
  beforeEach(() => {
    router.replace.mockReset();
    router.push.mockReset();
  });

  it('po wyborze kategorii pokazuje limit i tworzy drużynę', async () => {
    const fetch = mockFetch(jsonResponse(categories), jsonResponse({ id: 'team-1' }, 201));
    const user = userEvent.setup();
    render(<NewTeamPage />);
    const submit = screen.getByRole('button', { name: 'Utwórz drużynę' });
    expect(submit).toBeDisabled();

    await user.selectOptions(await screen.findByRole('combobox'), 'c2');
    expect(screen.getByText('Liczba uczniów w wybranej kategorii: 3–4.')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox'), '  Euklidesi ');
    await user.click(submit);

    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith('/dashboard/teams/team-1'));
    expect(JSON.parse(String(fetch.mock.calls[1][1]?.body))).toEqual({
      name: 'Euklidesi',
      categoryId: 'c2',
    });
  });

  it('pusta lista kategorii daje komunikat', async () => {
    mockFetch(jsonResponse([]));
    render(<NewTeamPage />);
    expect(await screen.findByText(/Brak kategorii/)).toBeInTheDocument();
  });

  it('błąd zapisu (np. zajęta nazwa) zostaje na stronie', async () => {
    mockFetch(jsonResponse(categories), jsonResponse({ message: 'Drużyna o tej nazwie już istnieje.' }, 409));
    const user = userEvent.setup();
    render(<NewTeamPage />);
    await user.selectOptions(await screen.findByRole('combobox'), 'c1');
    await user.type(screen.getByRole('textbox'), 'Pitagorejczycy');
    await user.click(screen.getByRole('button', { name: 'Utwórz drużynę' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Drużyna o tej nazwie już istnieje.');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('bez sesji przekierowuje na logowanie', async () => {
    mockFetch(jsonResponse({ message: 'x' }, 401));
    render(<NewTeamPage />);
    await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'));
  });
});
