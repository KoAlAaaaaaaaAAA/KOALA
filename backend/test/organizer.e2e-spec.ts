import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { Role } from '../src/generated/prisma/client.js';
import {
  createOrganizer,
  createTestApp,
  ORGANIZER_PASSWORD,
  resetDatabase,
} from './utils.js';

/**
 * Rola organizatora (KOALA-142): konto zakładane skryptem
 * `npm run seed:organizer` loguje się e-mailem jak pozostałe role,
 * a token niesie rolę ORGANIZER (frontend kieruje na panel organizatora).
 */
describe('Rola organizatora (e2e)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(app);
    await createOrganizer(app);
  });

  afterAll(async () => {
    await app.close();
  });

  async function login(): Promise<string> {
    const res = await http()
      .post('/api/auth/login')
      .send({ email: 'Organizator@Example.com', password: ORGANIZER_PASSWORD })
      .expect(200);
    expect(res.body.user.role).toBe(Role.ORGANIZER);
    expect(res.body.mustChangePassword).toBe(false);
    expect(res.body.user).not.toHaveProperty('passwordHash');
    return res.body.accessToken as string;
  }

  it('organizator loguje się e-mailem, a /auth/me zwraca rolę ORGANIZER', async () => {
    const token = await login();
    const me = await http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(me.body).toMatchObject({
      email: 'organizator@example.com',
      role: Role.ORGANIZER,
    });
  });

  it('organizator nie ma dostępu do panelu administratora (403)', async () => {
    const token = await login();
    await http()
      .get('/api/admin/teachers')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('organizator nie zaloguje się formularzem ucznia', async () => {
    await http()
      .post('/api/auth/student/login')
      .send({ login: 'organizator@example.com', password: ORGANIZER_PASSWORD })
      .expect(401);
  });
});
