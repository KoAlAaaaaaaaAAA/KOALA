// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { router, setSearchParams } from './navigation-mock';
import LoginPage from '@/app/login/page';
import { jsonResponse, mockFetch } from '../helpers';

async function submit(email: string, password: string) {
  const user = userEvent.setup();
  if (email) await user.type(screen.getByLabelText('Adres e-mail'), email);
  if (password) await user.type(screen.getByLabelText('Hasło'), password);
  await user.click(screen.getByRole('button', { name: 'Zaloguj się' }));
}

describe('Strona logowania nauczyciela', () => {
  beforeEach(() => {
    setSearchParams('');
    router.replace.mockReset();
  });

  it('waliduje pola przed wysłaniem', async () => {
    const fetch = mockFetch();
    render(<LoginPage />);
    await submit('', '');
    expect(screen.getByRole('alert')).toHaveTextContent('Wypełnij wszystkie pola.');
    await submit('zly-email', 'Haslo123');
    expect(screen.getByRole('alert')).toHaveTextContent('Podaj poprawny adres e-mail.');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['TEACHER', '/dashboard'],
    ['ADMIN', '/admin'],
  ])('rola %s trafia na %s, a e-mail jest zapisany małymi literami', async (role, target) => {
    const fetch = mockFetch(jsonResponse({ success: true, user: { role } }));
    render(<LoginPage />);
    await submit('  Anna@Example.COM ', 'Koala2026!');
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({
      email: 'anna@example.com',
      password: 'Koala2026!',
    });
    expect(router.replace).toHaveBeenCalledWith(target);
  });

  it('niepotwierdzony e-mail ma własny komunikat', async () => {
    mockFetch(jsonResponse({ message: 'x', code: 'EMAIL_NOT_VERIFIED' }, 403));
    render(<LoginPage />);
    await submit('anna@example.com', 'Koala2026!');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Konto nie jest aktywne. Potwierdź adres e-mail.',
    );
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('pokazuje informację o dezaktywacji z parametru reason', () => {
    setSearchParams('reason=deactivated');
    render(<LoginPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('Konto zostało dezaktywowane');
  });

  it('ponowne wysłanie linku wymaga poprawnego e-maila', async () => {
    const fetch = mockFetch(jsonResponse({}, 202));
    const user = userEvent.setup();
    render(<LoginPage />);
    const resend = screen.getByRole('button', { name: 'Wyślij ponownie link weryfikacyjny' });
    await user.click(resend);
    expect(screen.getByRole('alert')).toHaveTextContent('Najpierw podaj poprawny adres e-mail.');
    await user.type(screen.getByLabelText('Adres e-mail'), 'Anna@Example.com');
    await user.click(resend);
    expect(await screen.findByRole('status')).toHaveTextContent('nowy link aktywacyjny');
    expect(fetch.mock.calls[0][0]).toBe('/api/auth/resend-verification');
  });
});
