import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, mockFetch } from '../helpers';

vi.stubEnv('BACKEND_API_URL', 'http://api:3000/api');
const { POST } = await import('@/app/api/auth/[action]/route');
const { GET: ME } = await import('@/app/api/auth/me/route');

const ORIGIN = 'http://localhost:3001';
const call = (action: string, body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new NextRequest(`${ORIGIN}/api/auth/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ action }) },
  );

const register = {
  firstName: 'Anna',
  lastName: 'Nowak',
  email: 'anna@example.com',
  password: 'Koala2026!',
  schoolName: 'SP 1',
  schoolCity: 'Poznań',
  acceptTerms: true,
};

describe('POST /api/auth/[action]', () => {
  beforeEach(() => vi.stubEnv('BACKEND_API_URL', 'http://api:3000/api'));

  it('odrzuca obcy origin, nieznaną akcję, brak JSON i zły JSON', async () => {
    const fetch = mockFetch();
    expect((await call('login', {}, { origin: 'https://zly.example' })).status).toBe(403);
    expect((await call('nieznana', {})).status).toBe(404);
    expect((await call('login', '{}', { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await call('login', '{zly')).status).toBe(400);
    expect((await call('login', '[1]')).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('wylogowanie kasuje ciasteczko bez pytania backendu', async () => {
    const fetch = mockFetch();
    const res = await call('logout', {});
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toMatch(/koala_access_token=;.*Max-Age=0/i);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('przekazuje do backendu tylko oczekiwane pola', async () => {
    const fetch = mockFetch(jsonResponse({ id: 'u1' }, 201));
    const res = await call('register', { ...register, role: 'ADMIN' });
    expect(res.status).toBe(200);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('http://api:3000/api/auth/register');
    expect(JSON.parse(String(init?.body))).toEqual(register);
  });

  it('wymaga wszystkich pól tekstowych i akceptacji regulaminu', async () => {
    mockFetch();
    const noEmail = await call('register', { ...register, email: 5 });
    expect(await noEmail.json()).toEqual({ message: 'Brak lub niepoprawne pole: email' });
    const noTerms = await call('register', { ...register, acceptTerms: 'tak' });
    expect(noTerms.status).toBe(400);
  });

  it('logowanie zapisuje token w ciasteczku HttpOnly i nie zwraca go w treści', async () => {
    mockFetch(jsonResponse({ accessToken: 'jwt-123', user: { role: 'TEACHER' } }));
    const res = await call('login', { email: 'a@b.pl', password: 'x' });
    expect(await res.json()).toEqual({ success: true, user: { role: 'TEACHER' } });
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/koala_access_token=jwt-123/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
  });

  it('logowanie bez tokenu z backendu to 502', async () => {
    mockFetch(jsonResponse({ user: {} }));
    expect((await call('login', { email: 'a@b.pl', password: 'x' })).status).toBe(502);
  });

  it('403 przy logowaniu bez kodu oznacza niepotwierdzony e-mail, kod z backendu jest zachowany', async () => {
    mockFetch(
      jsonResponse({ message: 'Potwierdź e-mail.' }, 403),
      jsonResponse({ message: 'Dezaktywowane.', code: 'ACCOUNT_DEACTIVATED' }, 403),
    );
    const unverified = await call('login', { email: 'a@b.pl', password: 'x' });
    expect(await unverified.json()).toEqual({ message: 'Potwierdź e-mail.', code: 'EMAIL_NOT_VERIFIED' });
    const deactivated = await call('login', { email: 'a@b.pl', password: 'x' });
    expect(await deactivated.json()).toMatchObject({ code: 'ACCOUNT_DEACTIVATED' });
  });

  it('brak połączenia z backendem to 502', async () => {
    mockFetch(new Error('down'));
    expect((await call('verify-email', { token: 't' })).status).toBe(502);
  });
});

describe('GET /api/auth/me', () => {
  const me = (cookie?: string) =>
    ME(new NextRequest(`${ORIGIN}/api/auth/me`, { headers: cookie ? { cookie } : {} }));

  it('bez ciasteczka 401 bez pytania backendu', async () => {
    const fetch = mockFetch();
    expect((await me()).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('zwraca profil z backendu, przesyłając token', async () => {
    const fetch = mockFetch(jsonResponse({ email: 'a@b.pl', role: 'TEACHER' }));
    const res = await me('koala_access_token=jwt');
    expect(await res.json()).toEqual({ email: 'a@b.pl', role: 'TEACHER' });
    expect(fetch.mock.calls[0][1]?.headers).toEqual({ Authorization: 'Bearer jwt' });
  });

  it('wygasły token lub dezaktywacja kasują ciasteczko', async () => {
    mockFetch(
      jsonResponse({ message: 'Wygasło' }, 401),
      jsonResponse({ message: 'Dezaktywowane', code: 'ACCOUNT_DEACTIVATED' }, 403),
    );
    for (const status of [401, 403]) {
      const res = await me('koala_access_token=jwt');
      expect(res.status).toBe(status);
      expect(res.headers.get('set-cookie')).toMatch(/koala_access_token=;/);
    }
  });
});
