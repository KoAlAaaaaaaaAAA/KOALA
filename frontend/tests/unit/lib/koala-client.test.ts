import { describe, expect, it } from 'vitest';
import { ApiError, apiJson } from '@/lib/koala-client';
import { jsonResponse, mockFetch } from '../helpers';

describe('apiJson', () => {
  it('wysyła JSON z ciasteczkami tej samej domeny i zwraca dane', async () => {
    const fetch = mockFetch(jsonResponse({ id: 't1' }));
    await expect(
      apiJson('/api/teams', { method: 'POST', body: '{"name":"A"}' }),
    ).resolves.toEqual({ id: 't1' });
    expect(fetch).toHaveBeenCalledWith('/api/teams', {
      method: 'POST',
      body: '{"name":"A"}',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
    });
  });

  it('pusta odpowiedź (np. 204) daje null', async () => {
    mockFetch(new Response(null, { status: 204 }));
    await expect(apiJson('/api/teams/1', { method: 'DELETE' })).resolves.toBeNull();
  });

  it('błąd zawiera komunikat, status i kod z backendu', async () => {
    mockFetch(jsonResponse({ message: 'Konto dezaktywowane.', code: 'ACCOUNT_DEACTIVATED' }, 403));
    const error = await apiJson('/api/student/me').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      message: 'Konto dezaktywowane.',
      status: 403,
      code: 'ACCOUNT_DEACTIVATED',
    });
  });

  it('łączy listę komunikatów walidacji', async () => {
    mockFetch(jsonResponse({ message: ['Za krótka nazwa.', 'Zła kategoria.'] }, 400));
    await expect(apiJson('/api/teams')).rejects.toThrow('Za krótka nazwa. Zła kategoria.');
  });

  it('bez komunikatu podaje kod HTTP, a nie-JSON zgłasza jako nieprawidłową odpowiedź', async () => {
    mockFetch(jsonResponse({}, 500), new Response('<html>', { status: 502 }));
    await expect(apiJson('/x')).rejects.toThrow('Błąd żądania (HTTP 500).');
    await expect(apiJson('/x')).rejects.toThrow('Serwer zwrócił nieprawidłową odpowiedź.');
  });
});
