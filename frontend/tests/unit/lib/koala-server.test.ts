import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forwardToNest } from '@/lib/koala-server';
import { jsonResponse, mockFetch } from '../helpers';

const req = (method = 'GET', headers: Record<string, string> = {}, body?: string) =>
  new NextRequest('http://localhost:3001/api/teams', { method, headers, body });

describe('forwardToNest', () => {
  beforeEach(() => vi.stubEnv('BACKEND_API_URL', 'http://api:3000/api/'));

  it('przekazuje metodę, treść i token do backendu', async () => {
    const fetch = mockFetch(jsonResponse({ id: 1 }, 201));
    const res = await forwardToNest(req('POST', {}, '{"name":"A"}'), '/teams', 'jwt');
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 1 });
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(fetch).toHaveBeenCalledWith('http://api:3000/api/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer jwt' },
      body: '{"name":"A"}',
      cache: 'no-store',
    });
  });

  it('GET bez tokenu nie ma nagłówka Authorization ani treści', async () => {
    const fetch = mockFetch(jsonResponse([]));
    await forwardToNest(req(), '/teams/categories');
    expect(fetch.mock.calls[0][1]).toMatchObject({
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: undefined,
    });
  });

  it('odrzuca żądania zmieniające dane z obcego origin (CSRF)', async () => {
    const fetch = mockFetch();
    const res = await forwardToNest(req('POST', { origin: 'https://zly.example' }, '{}'), '/teams', 'jwt');
    expect(res.status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('bez BACKEND_API_URL zwraca 503', async () => {
    vi.stubEnv('BACKEND_API_URL', '');
    const res = await forwardToNest(req(), '/teams');
    expect(res.status).toBe(503);
  });

  it('204 przechodzi bez treści', async () => {
    mockFetch(new Response(null, { status: 204 }));
    const res = await forwardToNest(req('DELETE'), '/teams/1', 'jwt');
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
  });

  it('nie-JSON zamienia na komunikat, a błąd sieci na 502', async () => {
    mockFetch(new Response('<html>', { status: 500 }), new Error('down'));
    const bad = await forwardToNest(req(), '/x');
    expect(bad.status).toBe(500);
    expect(await bad.json()).toEqual({ message: 'Błąd odpowiedzi backendu.' });
    const down = await forwardToNest(req(), '/x');
    expect(down.status).toBe(502);
  });

  it.each([
    [401, {}],
    [403, { code: 'ACCOUNT_DEACTIVATED' }],
  ])('przy %i (%o) usuwa ciasteczko sesji', async (status, body) => {
    mockFetch(jsonResponse(body, status));
    const res = await forwardToNest(req(), '/students/me', 'jwt', 'koala_student_token');
    expect(res.headers.get('set-cookie')).toMatch(/koala_student_token=;/);
  });

  it('inne 403 zostawiają ciasteczko', async () => {
    mockFetch(jsonResponse({ code: 'PASSWORD_CHANGE_REQUIRED' }, 403));
    const res = await forwardToNest(req(), '/students/me', 'jwt', 'koala_student_token');
    expect(res.headers.get('set-cookie')).toBeNull();
  });
});
