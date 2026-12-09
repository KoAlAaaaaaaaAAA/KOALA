import { expect, type APIRequestContext } from '@playwright/test';
import { E2E_EDITION_PREFIX, ORGANIZER_EMAIL, ORGANIZER_PASSWORD } from './db';

/**
 * Edycje zakłada i przełącza organizator przez API backendu (KOALA-95) –
 * formularz edycji we frontendzie (KOALA-96/97) jeszcze nie istnieje.
 */
export const API_URL = (
  process.env.E2E_API_URL ?? 'http://localhost:3000/api'
).replace(/\/+$/, '');

export interface Edition {
  id: string;
  name: string;
  status: 'DRAFT' | 'ACTIVE' | 'FINISHED';
}

export class OrganizerApi {
  private constructor(
    private readonly request: APIRequestContext,
    private readonly token: string,
  ) {}

  static async login(request: APIRequestContext): Promise<OrganizerApi> {
    const res = await request.post(`${API_URL}/auth/login`, {
      data: { email: ORGANIZER_EMAIL, password: ORGANIZER_PASSWORD },
    });
    expect(res.status(), await res.text()).toBe(200);
    const { accessToken } = (await res.json()) as { accessToken: string };
    return new OrganizerApi(request, accessToken);
  }

  private get headers() {
    return { Authorization: `Bearer ${this.token}` };
  }

  /** Nowa edycja (szkic) z nazwą z prefiksem edycji testowych. */
  async create(name: string): Promise<Edition> {
    const res = await this.request.post(`${API_URL}/editions`, {
      headers: this.headers,
      data: {
        name: `${E2E_EDITION_PREFIX}${name} ${Date.now()}`,
        registrationStartsAt: '2026-09-01T00:00:00.000Z',
        registrationEndsAt: '2026-10-20T00:00:00.000Z',
        endsAt: '2027-04-30T00:00:00.000Z',
      },
    });
    expect(res.status(), await res.text()).toBe(201);
    return (await res.json()) as Edition;
  }

  async activate(id: string): Promise<Edition> {
    const res = await this.request.post(`${API_URL}/editions/${id}/activate`, {
      headers: this.headers,
    });
    expect(res.status(), await res.text()).toBe(200);
    return (await res.json()) as Edition;
  }

  async finish(id: string): Promise<Edition> {
    const res = await this.request.post(`${API_URL}/editions/${id}/finish`, {
      headers: this.headers,
    });
    expect(res.status(), await res.text()).toBe(200);
    return (await res.json()) as Edition;
  }

  async get(id: string): Promise<Edition> {
    const res = await this.request.get(`${API_URL}/editions/${id}`, {
      headers: this.headers,
    });
    expect(res.status(), await res.text()).toBe(200);
    return (await res.json()) as Edition;
  }

  /** Nowa edycja od razu aktywna (poprzednia aktywna przechodzi do archiwum). */
  async createActive(name: string): Promise<Edition> {
    const edition = await this.create(name);
    return this.activate(edition.id);
  }
}
