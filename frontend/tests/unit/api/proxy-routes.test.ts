import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as admin from '@/app/api/admin/[[...path]]/route';
import * as passwordReset from '@/app/api/password-reset/[action]/route';
import * as student from '@/app/api/student/[action]/route';
import * as studentTasks from '@/app/api/student/tasks/[[...path]]/route';
import * as teams from '@/app/api/teams/[[...path]]/route';
import { jsonResponse, mockFetch } from '../helpers';

const ORIGIN = 'http://localhost:3001';
const API = 'http://api:3000/api';

function request(method: string, url: string, cookie?: string, body?: unknown) {
  return new NextRequest(`${ORIGIN}${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const path = (...p: string[]) => ({ params: Promise.resolve({ path: p }) });
const action = (a: string) => ({ params: Promise.resolve({ action: a }) });

beforeEach(() => vi.stubEnv('BACKEND_API_URL', API));

describe('/api/teams – proxy drużyn nauczyciela', () => {
  const TEACHER = 'koala_access_token=jwt';

  it.each([
    ['GET', []],
    ['POST', []],
    ['GET', ['categories']],
    ['GET', ['t-1']],
    ['PATCH', ['t-1']],
    ['DELETE', ['t-1']],
    ['POST', ['t-1', 'students']],
    ['DELETE', ['t-1', 'students', 's-1']],
  ] as const)('%s /teams/%s jest przekazywane', async (method, p) => {
    const fetch = mockFetch(jsonResponse({}));
    const handler = teams[method as 'GET'];
    const res = await handler(request(method, '/api/teams', TEACHER, method === 'GET' ? undefined : {}), path(...p));
    expect(res.status).toBe(200);
    expect(fetch.mock.calls[0][0]).toBe(`${API}/teams${p.length ? `/${p.join('/')}` : ''}`);
  });

  it.each([
    ['DELETE', []],
    ['POST', ['categories']],
    ['GET', ['..%2Fadmin']],
    ['GET', ['t-1', 'students']],
    ['PATCH', ['t-1', 'students', 's-1']],
  ] as const)('%s /teams/%s jest blokowane (404)', async (method, p) => {
    const fetch = mockFetch();
    const res = await teams[method as 'GET'](request(method, '/api/teams', TEACHER), path(...p));
    expect(res.status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('bez sesji nauczyciela 401', async () => {
    const fetch = mockFetch();
    expect((await teams.GET(request('GET', '/api/teams'), path())).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('/api/admin – proxy panelu administratora', () => {
  const ADMIN = 'koala_access_token=jwt';

  it('przekazuje listy razem z parametrami zapytania', async () => {
    const fetch = mockFetch(jsonResponse({ items: [] }));
    await admin.GET(request('GET', '/api/admin/teams?search=ala&editionId=none', ADMIN), path('teams'));
    expect(fetch.mock.calls[0][0]).toBe(`${API}/admin/teams?search=ala&editionId=none`);
  });

  it('pozwala na pobranie listy użytkowników i edycję ról', async () => {
    const fetch = mockFetch(jsonResponse({ items: [] }), jsonResponse({}));
    await admin.GET(
      request('GET', '/api/admin/users?role=ORGANIZER&search=jan', ADMIN),
      path('users'),
    );
    await admin.PATCH(
      request('PATCH', '/api/admin/users/u1/roles', ADMIN, { roles: ['ORGANIZER'] }),
      path('users', 'u1', 'roles'),
    );
    expect(fetch.mock.calls.map((c) => c[0])).toEqual([
      `${API}/admin/users?role=ORGANIZER&search=jan`,
      `${API}/admin/users/u1/roles`,
    ]);
  });

  it('pozwala na dezaktywację i przywrócenie konta', async () => {
    const fetch = mockFetch(jsonResponse({}), jsonResponse({}));
    await admin.POST(request('POST', '/api/admin/users/u1/deactivate', ADMIN, {}), path('users', 'u1', 'deactivate'));
    await admin.POST(request('POST', '/api/admin/users/u1/reactivate', ADMIN, {}), path('users', 'u1', 'reactivate'));
    expect(fetch.mock.calls.map((c) => c[0])).toEqual([
      `${API}/admin/users/u1/deactivate`,
      `${API}/admin/users/u1/reactivate`,
    ]);
  });

  it.each([
    ['POST', ['users']],
    ['POST', ['teams']],
    ['POST', ['users', 'u1', 'delete']],
    ['GET', ['inne']],
  ] as const)('%s /admin/%s jest blokowane', async (method, p) => {
    const fetch = mockFetch();
    const res = await admin[method as 'GET'](request(method, '/api/admin/x', ADMIN), path(...p));
    expect(res.status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('bez sesji 401', async () => {
    mockFetch();
    expect((await admin.GET(request('GET', '/api/admin/teams'), path('teams'))).status).toBe(401);
  });
});

describe('/api/student – sesja ucznia', () => {
  const STUDENT = 'koala_student_token=jwt-s';

  it('logowanie zapisuje token w ciasteczku i zwraca tylko informację o zmianie hasła', async () => {
    mockFetch(jsonResponse({ accessToken: 'jwt-s', mustChangePassword: true }));
    const res = await student.POST(request('POST', '/api/student/login', undefined, { login: 'ola', password: 'x' }), action('login'));
    expect(await res.json()).toEqual({ mustChangePassword: true });
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/koala_student_token=jwt-s/);
    expect(cookie).toMatch(/HttpOnly/i);
  });

  it('logowanie: błąd backendu przechodzi, brak tokenu lub flagi to 502', async () => {
    mockFetch(
      jsonResponse({ message: 'Zły login' }, 401),
      jsonResponse({ mustChangePassword: false }),
      jsonResponse({ accessToken: 'x' }),
    );
    const body = { login: 'ola', password: 'x' };
    expect((await student.POST(request('POST', '/api/student/login', undefined, body), action('login'))).status).toBe(401);
    expect((await student.POST(request('POST', '/api/student/login', undefined, body), action('login'))).status).toBe(502);
    expect((await student.POST(request('POST', '/api/student/login', undefined, body), action('login'))).status).toBe(502);
  });

  it('wylogowanie kasuje ciasteczko, obcy origin jest blokowany', async () => {
    const out = await student.POST(request('POST', '/api/student/logout', STUDENT, {}), action('logout'));
    expect(out.headers.get('set-cookie')).toMatch(/koala_student_token=;/);
    const csrf = new NextRequest(`${ORIGIN}/api/student/logout`, {
      method: 'POST',
      headers: { origin: 'https://zly.example' },
    });
    expect((await student.POST(csrf, action('logout'))).status).toBe(403);
  });

  it('profil i zmiana hasła wymagają sesji ucznia', async () => {
    const fetch = mockFetch(jsonResponse({ login: 'ola' }), jsonResponse({}));
    expect((await student.GET(request('GET', '/api/student/me'), action('me'))).status).toBe(401);
    expect((await student.POST(request('POST', '/api/student/password', undefined, {}), action('password'))).status).toBe(401);
    expect((await student.GET(request('GET', '/api/student/me', STUDENT), action('me'))).status).toBe(200);
    await student.POST(request('POST', '/api/student/password', STUDENT, {}), action('password'));
    expect(fetch.mock.calls.map((c) => c[0])).toEqual([
      `${API}/students/me`,
      `${API}/auth/student/change-password`,
    ]);
  });

  it('nieznane akcje to 404', async () => {
    mockFetch();
    expect((await student.GET(request('GET', '/api/student/x', STUDENT), action('x'))).status).toBe(404);
    expect((await student.POST(request('POST', '/api/student/x', STUDENT, {}), action('x'))).status).toBe(404);
  });
});

describe('/api/password-reset', () => {
  it.each(['request', 'verify', 'confirm'])('%s trafia do backendu', async (a) => {
    const fetch = mockFetch(jsonResponse({ message: 'OK' }));
    await passwordReset.POST(request('POST', `/api/password-reset/${a}`, undefined, {}), action(a));
    expect(fetch.mock.calls[0][0]).toBe(`${API}/auth/password-reset/${a}`);
  });

  it('inne akcje to 404', async () => {
    mockFetch();
    expect((await passwordReset.POST(request('POST', '/api/password-reset/x', undefined, {}), action('x'))).status).toBe(404);
  });
});

describe('/api/student/tasks – zadania i wysyłki ucznia', () => {
  const STUDENT = 'koala_student_token=jwt-s';

  it('przekazuje listę, szczegóły i historię wysyłek z tokenem ucznia', async () => {
    const fetch = mockFetch(
      jsonResponse({ items: [] }),
      jsonResponse({ id: 't1' }),
      jsonResponse([]),
    );

    expect(
      (await studentTasks.GET(request('GET', '/api/student/tasks?limit=50', STUDENT), path())).status,
    ).toBe(200);
    expect(
      (await studentTasks.GET(request('GET', '/api/student/tasks/t1', STUDENT), path('t1'))).status,
    ).toBe(200);
    expect(
      (
        await studentTasks.GET(
          request('GET', '/api/student/tasks/t1/submissions', STUDENT),
          path('t1', 'submissions'),
        )
      ).status,
    ).toBe(200);

    expect(fetch.mock.calls.map((c) => c[0])).toEqual([
      `${API}/tasks?limit=50`,
      `${API}/tasks/t1`,
      `${API}/tasks/t1/submissions`,
    ]);
  });

  it('bez sesji ucznia zwraca 401', async () => {
    const fetch = mockFetch();
    expect(
      (await studentTasks.GET(request('GET', '/api/student/tasks'), path())).status,
    ).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('blokuje niedozwolone operacje (404)', async () => {
    const fetch = mockFetch();
    expect(
      (await studentTasks.POST(request('POST', '/api/student/tasks', STUDENT, {}), path())).status,
    ).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });
});
