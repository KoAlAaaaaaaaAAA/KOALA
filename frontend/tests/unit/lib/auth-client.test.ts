import { describe, expect, it } from 'vitest';
import {
  AuthError,
  loginTeacher,
  logoutTeacher,
  registerTeacher,
  resendVerificationEmail,
  verifyEmail,
} from '@/lib/auth-client';
import { jsonResponse, mockFetch } from '../helpers';

describe('auth-client', () => {
  it('każda akcja trafia na /api/auth/<akcja> jako POST z JSON', async () => {
    const fetch = mockFetch(
      jsonResponse({ user: { role: 'TEACHER' } }),
      jsonResponse({}),
      jsonResponse({}),
      jsonResponse({}),
      jsonResponse({}),
    );
    await expect(loginTeacher({ email: 'a@b.pl', password: 'x' })).resolves.toEqual({
      user: { role: 'TEACHER' },
    });
    await verifyEmail('tok');
    await resendVerificationEmail('a@b.pl');
    await logoutTeacher();
    await registerTeacher({
      firstName: 'A',
      lastName: 'B',
      email: 'a@b.pl',
      password: 'Koala2026!',
      schoolName: 'SP',
      schoolCity: 'Poznań',
      acceptTerms: true,
    });

    const calls = fetch.mock.calls.map(([url, init]) => [url, init?.method, init?.body]);
    expect(calls).toEqual([
      ['/api/auth/login', 'POST', '{"email":"a@b.pl","password":"x"}'],
      ['/api/auth/verify-email', 'POST', '{"token":"tok"}'],
      ['/api/auth/resend-verification', 'POST', '{"email":"a@b.pl"}'],
      ['/api/auth/logout', 'POST', '{}'],
      ['/api/auth/register', 'POST', expect.stringContaining('"acceptTerms":true')],
    ]);
  });

  it('błąd odpowiedzi to AuthError z kodem', async () => {
    mockFetch(jsonResponse({ message: 'Potwierdź e-mail.', code: 'EMAIL_NOT_VERIFIED' }, 403));
    const error = await loginTeacher({ email: 'a@b.pl', password: 'x' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AuthError);
    expect(error).toMatchObject({ message: 'Potwierdź e-mail.', status: 403, code: 'EMAIL_NOT_VERIFIED' });
  });

  it('błąd bez treści i brak połączenia mają czytelne komunikaty', async () => {
    mockFetch(new Response('oops', { status: 500 }), new TypeError('Failed to fetch'));
    await expect(verifyEmail('x')).rejects.toThrow('Wystąpił błąd.');
    await expect(verifyEmail('x')).rejects.toMatchObject({
      message: 'Nie można połączyć się z serwerem.',
      status: 0,
    });
  });
});
