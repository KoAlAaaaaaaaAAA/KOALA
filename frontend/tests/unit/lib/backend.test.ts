import { describe, expect, it, vi } from 'vitest';
import { jsonResponse, mockFetch } from '../helpers';

async function loadBackend(url?: string) {
  vi.resetModules();
  if (url) vi.stubEnv('BACKEND_API_URL', url);
  return import('@/lib/backend');
}

describe('backendRequest', () => {
  it('używa BACKEND_API_URL bez końcowego ukośnika i nie cache’uje', async () => {
    const { backendRequest } = await loadBackend('http://api:3000/api/');
    const fetch = mockFetch(jsonResponse({ ok: 1 }, 201));
    await expect(backendRequest('/auth/login', { method: 'POST' })).resolves.toEqual({
      ok: true,
      status: 201,
      data: { ok: 1 },
    });
    expect(fetch).toHaveBeenCalledWith('http://api:3000/api/auth/login', {
      method: 'POST',
      cache: 'no-store',
    });
  });

  it('odpowiedź bez JSON ma data=null, a błąd sieci daje null', async () => {
    const { backendRequest } = await loadBackend('http://api/api');
    mockFetch(new Response('', { status: 500 }), new Error('ECONNREFUSED'));
    await expect(backendRequest('/x', {})).resolves.toEqual({ ok: false, status: 500, data: null });
    await expect(backendRequest('/x', {})).resolves.toBeNull();
  });
});

describe('backendError', () => {
  it('wyciąga komunikat (także z listy) i kod', async () => {
    const { backendError } = await loadBackend();
    expect(backendError({ message: 'Zły e-mail', code: 'X' })).toEqual({ message: 'Zły e-mail', code: 'X' });
    expect(backendError({ message: ['a', 1, 'b'] })).toEqual({ message: 'a, b', code: undefined });
    expect(backendError(null)).toEqual({ message: 'Wystąpił błąd serwera.', code: undefined });
    expect(backendError({ code: 5 })).toEqual({ message: 'Wystąpił błąd serwera.', code: undefined });
  });
});
