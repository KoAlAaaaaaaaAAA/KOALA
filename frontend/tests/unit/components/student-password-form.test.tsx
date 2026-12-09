// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from './navigation-mock';
import StudentPasswordForm from '@/app/student/password-form';
import { jsonResponse, mockFetch } from '../helpers';

async function submit(current: string, next: string, confirm = next) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/Hasło jednorazowe|Aktualne hasło/), current);
  await user.type(screen.getByLabelText('Nowe hasło'), next);
  await user.type(screen.getByLabelText('Powtórz nowe hasło'), confirm);
  await user.click(screen.getByRole('button', { name: 'Zapisz nowe hasło' }));
}

describe('Formularz hasła ucznia', () => {
  beforeEach(() => router.replace.mockReset());

  it('przy pierwszym logowaniu prosi o hasło jednorazowe i nie ma linku do panelu', () => {
    render(<StudentPasswordForm firstLogin />);
    expect(screen.getByRole('heading', { name: 'Ustaw nowe hasło' })).toBeInTheDocument();
    expect(screen.getByLabelText('Hasło jednorazowe')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Moja drużyna' })).not.toBeInTheDocument();
  });

  it.each([
    ['słabe hasło', 'Start2026!', 'slabehaslo', undefined, /Nowe hasło musi mieć 8–128 znaków/],
    ['różne hasła', 'Start2026!', 'Nowe2026!x', 'Nowe2026!y', /Hasła muszą być identyczne/],
    ['to samo hasło', 'Start2026!', 'Start2026!', undefined, /musi różnić się od poprzedniego/],
  ])('%s', async (_name, current, next, confirm, message) => {
    const fetch = mockFetch();
    render(<StudentPasswordForm firstLogin={false} />);
    await submit(current, next, confirm);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('po zmianie hasła wylogowuje i prowadzi do logowania', async () => {
    const fetch = mockFetch(jsonResponse({}), jsonResponse({}));
    render(<StudentPasswordForm firstLogin={false} />);
    await submit('Start2026!', 'Nowe2026!');
    await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith('/student/login'));
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(['/api/student/password', '/api/student/logout']);
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({
      currentPassword: 'Start2026!',
      newPassword: 'Nowe2026!',
    });
  });

  it('dezaktywowane konto przekierowuje z informacją', async () => {
    mockFetch(jsonResponse({ code: 'ACCOUNT_DEACTIVATED', message: 'x' }, 403));
    render(<StudentPasswordForm firstLogin={false} />);
    await submit('Start2026!', 'Nowe2026!');
    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/student/login?reason=deactivated'),
    );
  });

  it('błąd backendu (złe aktualne hasło) zostaje na stronie', async () => {
    mockFetch(jsonResponse({ message: 'Aktualne hasło jest nieprawidłowe.' }, 400));
    render(<StudentPasswordForm firstLogin={false} />);
    await submit('Zle2026!', 'Nowe2026!');
    expect(await screen.findByRole('alert')).toHaveTextContent('Aktualne hasło jest nieprawidłowe.');
    expect(router.replace).not.toHaveBeenCalled();
  });
});
