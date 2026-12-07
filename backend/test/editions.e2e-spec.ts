import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { EditionStatus } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  ADMIN_PASSWORD,
  createAdmin,
  createOrganizer,
  createTeacher,
  createTestApp,
  ORGANIZER_PASSWORD,
  resetDatabase,
  TEACHER_PASSWORD,
} from './utils.js';

/**
 * Edycje konkursu (KOALA-17: model KOALA-94, API KOALA-95): CRUD dla
 * organizatora i administratora, walidacja harmonogramu, jedna aktywna
 * edycja, archiwizacja poprzedniej przy aktywacji.
 */
describe('Edycje konkursu (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let token: string;

  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  const edition = (overrides: Record<string, unknown> = {}) => ({
    name: 'KOALA 2027',
    registrationStartsAt: '2026-09-01T00:00:00.000Z',
    registrationEndsAt: '2026-10-20T00:00:00.000Z',
    endsAt: '2027-04-30T00:00:00.000Z',
    ...overrides,
  });

  async function login(email: string, password: string): Promise<string> {
    const res = await http()
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body.accessToken as string;
  }

  async function create(overrides: Record<string, unknown> = {}) {
    const res = await http()
      .post('/api/editions')
      .set(auth(token))
      .send(edition(overrides))
      .expect(201);
    return res.body as { id: string; status: EditionStatus };
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(app);
    await createOrganizer(app);
    token = await login('organizator@example.com', ORGANIZER_PASSWORD);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('uprawnienia', () => {
    it('bez tokenu 401, nauczyciel 403, administrator ma dostęp', async () => {
      await http().get('/api/editions').expect(401);
      await http().post('/api/editions').send(edition()).expect(401);

      await createTeacher(app);
      const teacher = await login('opiekun@example.com', TEACHER_PASSWORD);
      await http().get('/api/editions').set(auth(teacher)).expect(403);
      await http()
        .post('/api/editions')
        .set(auth(teacher))
        .send(edition())
        .expect(403);
      const { id } = await create();
      await http()
        .post(`/api/editions/${id}/activate`)
        .set(auth(teacher))
        .expect(403);
      await http().delete(`/api/editions/${id}`).set(auth(teacher)).expect(403);

      await createAdmin(app);
      const admin = await login('admin@example.com', ADMIN_PASSWORD);
      const list = await http()
        .get('/api/editions')
        .set(auth(admin))
        .expect(200);
      expect(list.body).toHaveLength(1);
    });

    it('aktywna edycja jest dostępna publicznie', async () => {
      const none = await http().get('/api/editions/active').expect(404);
      expect(none.body.code).toBe('NO_ACTIVE_EDITION');

      const { id } = await create();
      await http().get('/api/editions/active').expect(404);
      await http()
        .post(`/api/editions/${id}/activate`)
        .set(auth(token))
        .expect(200);
      const res = await http().get('/api/editions/active').expect(200);
      expect(res.body).toMatchObject({
        id,
        name: 'KOALA 2027',
        status: 'ACTIVE',
      });
      expect(res.body.stages).toHaveLength(4);
    });
  });

  describe('tworzenie i walidacja', () => {
    it('tworzy szkic z kompletem etapów w kolejności', async () => {
      const res = await http()
        .post('/api/editions')
        .set(auth(token))
        .send(
          edition({
            name: '  KOALA 2027  ',
            stages: [
              {
                kind: 'STAGE_II',
                startsAt: '2027-02-10T08:00:00.000Z',
                endsAt: '2027-02-10T14:00:00.000Z',
              },
              {
                kind: 'STAGE_I_SERIES_1',
                startsAt: '2026-10-14T00:00:00.000Z',
                endsAt: '2026-11-14T00:00:00.000Z',
              },
            ],
          }),
        )
        .expect(201);
      expect(res.body).toMatchObject({
        name: 'KOALA 2027',
        status: 'DRAFT',
        activatedAt: null,
        finishedAt: null,
      });
      expect(res.body.stages.map((s: { kind: string }) => s.kind)).toEqual([
        'STAGE_I_SERIES_1',
        'STAGE_I_SERIES_2',
        'STAGE_II',
        'STAGE_III',
      ]);
      expect(res.body.stages[0].startsAt).toBe('2026-10-14T00:00:00.000Z');
      expect(res.body.stages[1]).toMatchObject({
        startsAt: null,
        endsAt: null,
      });
      expect(res.body.stages[2].name).toBe('Etap II');
    });

    it('nazwa unikalna bez rozróżniania wielkości liter', async () => {
      await create();
      await http()
        .post('/api/editions')
        .set(auth(token))
        .send(edition({ name: 'koala 2027' }))
        .expect(409);
    });

    it.each([
      ['brak nazwy', { name: '   ' }],
      ['zła data', { endsAt: '30.04.2027' }],
      ['data bez sensu', { endsAt: '2027-13-45' }],
      ['null w dacie', { endsAt: null }],
      ['nieznane pole', { status: 'ACTIVE' }],
      [
        'zapisy kończą się przed startem',
        { registrationEndsAt: '2026-08-01T00:00:00.000Z' },
      ],
      [
        'zapisy po końcu konkursu',
        { registrationEndsAt: '2027-05-01T00:00:00.000Z' },
      ],
      [
        'etap z końcem przed początkiem',
        {
          stages: [
            {
              kind: 'STAGE_II',
              startsAt: '2027-02-10T14:00:00.000Z',
              endsAt: '2027-02-10T08:00:00.000Z',
            },
          ],
        },
      ],
      [
        'etapy w złej kolejności',
        {
          stages: [
            { kind: 'STAGE_I_SERIES_2', startsAt: '2026-12-01T00:00:00.000Z' },
            { kind: 'STAGE_II', startsAt: '2026-11-01T00:00:00.000Z' },
          ],
        },
      ],
      [
        'etap po końcu konkursu',
        {
          stages: [{ kind: 'STAGE_III', startsAt: '2027-05-10T00:00:00.000Z' }],
        },
      ],
      [
        'etap przed otwarciem zapisów',
        {
          stages: [
            { kind: 'STAGE_I_SERIES_1', startsAt: '2026-08-01T00:00:00.000Z' },
          ],
        },
      ],
      [
        'zdublowany etap',
        { stages: [{ kind: 'STAGE_II' }, { kind: 'STAGE_II' }] },
      ],
      ['nieznany etap', { stages: [{ kind: 'STAGE_IV' }] }],
      ['etapy nie są listą', { stages: { kind: 'STAGE_II' } }],
    ])('400: %s', async (_name, overrides) => {
      await http()
        .post('/api/editions')
        .set(auth(token))
        .send(edition(overrides))
        .expect(400);
      expect(await prisma.edition.count()).toBe(0);
    });
  });

  describe('edycja (PATCH)', () => {
    it('zmienia tylko podane pola i etapy', async () => {
      const { id } = await create({
        stages: [{ kind: 'STAGE_II', startsAt: '2027-02-10T08:00:00.000Z' }],
      });
      const res = await http()
        .patch(`/api/editions/${id}`)
        .set(auth(token))
        .send({
          name: 'KOALA XIV',
          stages: [{ kind: 'STAGE_III', startsAt: '2027-03-20T09:00:00.000Z' }],
        })
        .expect(200);
      expect(res.body.name).toBe('KOALA XIV');
      expect(res.body.endsAt).toBe('2027-04-30T00:00:00.000Z');
      expect(res.body.stages[2].startsAt).toBe('2027-02-10T08:00:00.000Z');
      expect(res.body.stages[3].startsAt).toBe('2027-03-20T09:00:00.000Z');

      // null czyści datę etapu
      const cleared = await http()
        .patch(`/api/editions/${id}`)
        .set(auth(token))
        .send({ stages: [{ kind: 'STAGE_II', startsAt: null }] })
        .expect(200);
      expect(cleared.body.stages[2].startsAt).toBeNull();
    });

    it('waliduje harmonogram po połączeniu z zapisanymi danymi', async () => {
      const { id } = await create({
        stages: [{ kind: 'STAGE_III', startsAt: '2027-04-01T00:00:00.000Z' }],
      });
      // nowy koniec konkursu przed finałem
      await http()
        .patch(`/api/editions/${id}`)
        .set(auth(token))
        .send({ endsAt: '2027-03-01T00:00:00.000Z' })
        .expect(400)
        .expect((res) =>
          expect(res.body.message).toEqual([
            'Etap III (finał): musi zakończyć się przed końcem konkursu.',
          ]),
        );
      // tylko koniec zapisów przesunięty przed ich start
      await http()
        .patch(`/api/editions/${id}`)
        .set(auth(token))
        .send({ registrationEndsAt: '2026-08-01T00:00:00.000Z' })
        .expect(400);
      await http()
        .patch(`/api/editions/${id}`)
        .set(auth(token))
        .send({ name: null })
        .expect(400);
      const saved = await prisma.edition.findUniqueOrThrow({ where: { id } });
      expect(saved.endsAt.toISOString()).toBe('2027-04-30T00:00:00.000Z');
    });

    it('nie pozwala zająć nazwy innej edycji, ale pozwala zmienić wielkość liter własnej', async () => {
      await create({ name: 'KOALA 2026' });
      const { id } = await create();
      await http()
        .patch(`/api/editions/${id}`)
        .set(auth(token))
        .send({ name: 'Koala 2026' })
        .expect(409);
      await http()
        .patch(`/api/editions/${id}`)
        .set(auth(token))
        .send({ name: 'Koala 2027' })
        .expect(200);
    });

    it('404 dla nieistniejącej edycji i złego id', async () => {
      await http()
        .patch('/api/editions/00000000-0000-4000-8000-000000000000')
        .set(auth(token))
        .send({ name: 'X' })
        .expect(404);
      await http().get('/api/editions/nie-uuid').set(auth(token)).expect(404);
    });
  });

  describe('cykl życia edycji', () => {
    it('aktywacja nowej edycji archiwizuje poprzednią, a dane zostają', async () => {
      const first = await create({ name: 'KOALA 2026' });
      const second = await create({ name: 'KOALA 2027' });

      await http()
        .post(`/api/editions/${first.id}/activate`)
        .set(auth(token))
        .expect(200);
      const res = await http()
        .post(`/api/editions/${second.id}/activate`)
        .set(auth(token))
        .expect(200);
      expect(res.body.status).toBe('ACTIVE');
      expect(res.body.activatedAt).not.toBeNull();

      const old = await http()
        .get(`/api/editions/${first.id}`)
        .set(auth(token))
        .expect(200);
      expect(old.body.status).toBe('FINISHED');
      expect(old.body.finishedAt).not.toBeNull();

      expect(
        await prisma.edition.count({ where: { status: EditionStatus.ACTIVE } }),
      ).toBe(1);

      const list = await http()
        .get('/api/editions')
        .set(auth(token))
        .expect(200);
      expect(list.body.map((e: { name: string }) => e.name)).toEqual([
        'KOALA 2027',
        'KOALA 2026',
      ]);
      const archived = await http()
        .get('/api/editions?status=FINISHED')
        .set(auth(token))
        .expect(200);
      expect(archived.body).toHaveLength(1);
      await http().get('/api/editions?status=OLD').set(auth(token)).expect(400);
    });

    it('niedozwolone przejścia statusów kończą się 409', async () => {
      const { id } = await create();
      await http()
        .post(`/api/editions/${id}/finish`)
        .set(auth(token))
        .expect(409);
      await http()
        .post(`/api/editions/${id}/activate`)
        .set(auth(token))
        .expect(200);
      await http()
        .post(`/api/editions/${id}/activate`)
        .set(auth(token))
        .expect(409);
      await http().delete(`/api/editions/${id}`).set(auth(token)).expect(409);
      await http()
        .post(`/api/editions/${id}/finish`)
        .set(auth(token))
        .expect(200);
      await http()
        .post(`/api/editions/${id}/finish`)
        .set(auth(token))
        .expect(409);
      await http()
        .post(`/api/editions/${id}/activate`)
        .set(auth(token))
        .expect(409);
      await http()
        .patch(`/api/editions/${id}`)
        .set(auth(token))
        .send({ name: 'Zmiana archiwum' })
        .expect(409);
      await http().delete(`/api/editions/${id}`).set(auth(token)).expect(409);
      expect(await prisma.edition.count()).toBe(1);
    });

    it('usuwa szkic razem z etapami', async () => {
      const { id } = await create();
      await http().delete(`/api/editions/${id}`).set(auth(token)).expect(204);
      await http().delete(`/api/editions/${id}`).set(auth(token)).expect(404);
      expect(await prisma.editionStage.count()).toBe(0);
    });

    it('równoległe aktywacje zostawiają dokładnie jedną aktywną edycję', async () => {
      const ids = await Promise.all(
        ['A', 'B', 'C', 'D'].map(async (n) => (await create({ name: n })).id),
      );
      const results = await Promise.all(
        ids.map((id) =>
          http().post(`/api/editions/${id}/activate`).set(auth(token)),
        ),
      );
      for (const r of results) expect([200, 409]).toContain(r.status);
      expect(results.some((r) => r.status === 200)).toBe(true);
      expect(
        await prisma.edition.count({ where: { status: EditionStatus.ACTIVE } }),
      ).toBe(1);
    });

    it('baza sama nie dopuści dwóch aktywnych edycji', async () => {
      const a = await create({ name: 'A' });
      const b = await create({ name: 'B' });
      await prisma.edition.update({
        where: { id: a.id },
        data: { status: EditionStatus.ACTIVE },
      });
      await expect(
        prisma.edition.update({
          where: { id: b.id },
          data: { status: EditionStatus.ACTIVE },
        }),
      ).rejects.toThrow();
    });
  });
});
