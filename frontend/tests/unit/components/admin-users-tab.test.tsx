// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from './navigation-mock';
import AdminPage from '@/app/admin/page';
import { jsonResponse, mockFetch } from '../helpers';

const adminUser = {
  id: 'admin-1',
  firstName: 'Jan',
  lastName: 'Admin',
  email: 'admin@koala.pl',
  role: 'ADMIN',
  roles: ['ADMIN'],
};

const usersList = {
  items: [
    adminUser && {
      id: 'admin-1',
      firstName: 'Jan',
      lastName: 'Admin',
      email: 'admin@koala.pl',
      login: null,
      role: 'ADMIN',
      roles: ['ADMIN'],
      status: 'ACTIVE',
      createdAt: '2026-11-01T10:00:00Z',
    },
    {
      id: 'u-2',
      firstName: 'Anna',
      lastName: 'Kowalska',
      email: 'anna@szkola.pl',
      login: null,
      role: 'TEACHER',
      roles: ['TEACHER'],
      status: 'ACTIVE',
      createdAt: '2026-11-02T10:00:00Z',
    },
  ],
  total: 2,
  page: 1,
  pageSize: 20,
  totalPages: 1,
};

describe('Panel administratora – Zarządzanie użytkownikami i rolami', () => {
  beforeEach(() => {
    router.replace.mockReset();
  });

  it('wyświetla tabelę użytkowników, chroni własną rolę ADMIN i zapisuje nowe role innego konta', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url === '/api/auth/me') {
        return jsonResponse({ user: adminUser });
      }
      if (url === '/api/admin/categories') {
        return jsonResponse([]);
      }
      if (url === '/api/admin/editions') {
        return jsonResponse([]);
      }
      if (url.startsWith('/api/admin/teams')) {
        return jsonResponse({ items: [], total: 0, page: 1, pageSize: 20, totalPages: 0 });
      }
      if (url.startsWith('/api/admin/users?')) {
        return jsonResponse(usersList);
      }
      if (url === '/api/admin/users/u-2/roles' && init?.method === 'PATCH') {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    render(<AdminPage />);

    const usersTab = await screen.findByRole('tab', { name: /Zarządzanie użytkownikami/ });
    await user.click(usersTab);

    expect(await screen.findByText('anna@szkola.pl')).toBeInTheDocument();

    // Własne konto: checkbox Administrator jest zablokowany.
    const editButtons = screen.getAllByRole('button', { name: 'Edytuj role' });
    await user.click(editButtons[0]);
    const adminCheckbox = screen.getByRole('checkbox', { name: /Administrator/ });
    expect(adminCheckbox).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Anuluj' }));

    // Inne konto: można nadać dodatkową rolę np. Organizator.
    await user.click(screen.getAllByRole('button', { name: 'Edytuj role' })[1]);
    await user.click(screen.getByRole('checkbox', { name: /Organizator/ }));
    await user.click(screen.getByRole('button', { name: 'Zapisz role' }));

    await vi.waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(
        ([u, i]) => String(u) === '/api/admin/users/u-2/roles' && i?.method === 'PATCH',
      );
      expect(patchCall).toBeDefined();
      expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({
        roles: ['TEACHER', 'ORGANIZER'],
      });
    });
  });

  it('przekierowuje nieuprawnionego użytkownika na jego dashboard', async () => {
    mockFetch(jsonResponse({ user: { email: 'jury@koala.pl', role: 'JURY' } }));
    render(<AdminPage />);
    await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith('/jury'));
  });
});
