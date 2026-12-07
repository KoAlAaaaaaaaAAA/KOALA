import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  ADMIN_PASSWORD,
  createAdmin,
  createCategories,
  createOrganizer,
  createTeacher,
  createTestApp,
  ORGANIZER_PASSWORD,
  resetDatabase,
  TEACHER_PASSWORD,
} from './utils.js';

/**
 * Drużyny a edycje (KOALA-17): nowa drużyna trafia do aktywnej edycji,
 * aktywacja kolejnej edycji ukrywa drużyny poprzedniej przed nauczycielem
 * i uczniem, ale ich nie usuwa.
 */
describe('Drużyny w edycjach (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let organizer: string;
  let teacher: string;
  let categoryId: string;

  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  async function login(email: string, password: string): Promise<string> {
    const res = await http()
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body.accessToken as string;
  }

  async function newActiveEdition(name: string): Promise<string> {
    const res = await http()
      .post('/api/editions')
      .set(auth(organizer))
      .send({
        name,
        registrationStartsAt: '2026-09-01T00:00:00.000Z',
        registrationEndsAt: '2026-10-20T00:00:00.000Z',
        endsAt: '2027-04-30T00:00:00.000Z',
      })
      .expect(201);
    await http()
      .post(`/api/editions/${res.body.id}/activate`)
      .set(auth(organizer))
      .expect(200);
    return res.body.id as string;
  }

  async function createTeam(name = 'Pitagorejczycy') {
    const res = await http()
      .post('/api/teams')
      .set(auth(teacher))
      .send({ name, categoryId })
      .expect(201);
    return res.body.id as string;
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(app);
    await createOrganizer(app);
    await createTeacher(app);
    categoryId = (await createCategories(app)).primary.id;
    organizer = await login('organizator@example.com', ORGANIZER_PASSWORD);
    teacher = await login('opiekun@example.com', TEACHER_PASSWORD);
  });

  afterAll(async () => {
    await app.close();
  });

  it('nowa drużyna należy do aktywnej edycji', async () => {
    const editionId = await newActiveEdition('KOALA 2027');
    const teamId = await createTeam();
    const team = await prisma.team.findUniqueOrThrow({ where: { id: teamId } });
    expect(team.editionId).toBe(editionId);
  });

  it('drużyny zgłoszone bez aktywnej edycji dołączają do pierwszej aktywowanej', async () => {
    const teamId = await createTeam();
    expect(
      (await prisma.team.findUniqueOrThrow({ where: { id: teamId } }))
        .editionId,
    ).toBeNull();
    const editionId = await newActiveEdition('KOALA 2027');
    expect(
      (await prisma.team.findUniqueOrThrow({ where: { id: teamId } }))
        .editionId,
    ).toBe(editionId);
    const list = await http().get('/api/teams').set(auth(teacher)).expect(200);
    expect(list.body).toHaveLength(1);
  });

  it('aktywacja nowej edycji archiwizuje drużyny poprzedniej (bez usuwania)', async () => {
    const oldEdition = await newActiveEdition('KOALA 2026');
    const oldTeam = await createTeam();
    const added = await http()
      .post(`/api/teams/${oldTeam}/students`)
      .set(auth(teacher))
      .send({ firstName: 'Ola' })
      .expect(201);

    await newActiveEdition('KOALA 2027');

    // Nauczyciel nie widzi i nie zmienia drużyny z archiwum.
    const list = await http().get('/api/teams').set(auth(teacher)).expect(200);
    expect(list.body).toEqual([]);
    await http().get(`/api/teams/${oldTeam}`).set(auth(teacher)).expect(404);
    await http()
      .patch(`/api/teams/${oldTeam}`)
      .set(auth(teacher))
      .send({ name: 'Nowa nazwa' })
      .expect(404);
    await http()
      .post(`/api/teams/${oldTeam}/students`)
      .set(auth(teacher))
      .send({ firstName: 'Bartek' })
      .expect(404);
    await http()
      .delete(`/api/teams/${oldTeam}/students/${added.body.student.id}`)
      .set(auth(teacher))
      .expect(404);
    await http().delete(`/api/teams/${oldTeam}`).set(auth(teacher)).expect(404);

    // Ta sama nazwa jest wolna w nowej edycji.
    const newTeam = await createTeam();
    expect(newTeam).not.toBe(oldTeam);

    // Dane archiwum zostają w bazie.
    const archived = await prisma.team.findUniqueOrThrow({
      where: { id: oldTeam },
      include: { students: true },
    });
    expect(archived.editionId).toBe(oldEdition);
    expect(archived.students).toHaveLength(1);

    // Uczeń starej drużyny nadal się loguje, ale ma „czysty” profil.
    const studentLogin = await http()
      .post('/api/auth/student/login')
      .send({
        login: added.body.login,
        password: added.body.temporaryPassword,
      })
      .expect(200);
    await http()
      .post('/api/auth/student/change-password')
      .set(auth(studentLogin.body.accessToken))
      .send({
        currentPassword: added.body.temporaryPassword,
        newPassword: 'NoweHaslo2026!',
      })
      .expect(200);
    const relogin = await http()
      .post('/api/auth/student/login')
      .send({ login: added.body.login, password: 'NoweHaslo2026!' })
      .expect(200);
    const profile = await http()
      .get('/api/students/me')
      .set(auth(relogin.body.accessToken))
      .expect(200);
    expect(profile.body.team).toBeNull();
  });

  it('zakończenie edycji bez nowej ukrywa jej drużyny, a nazwa w kolejnej jest wolna', async () => {
    const editionId = await newActiveEdition('KOALA 2026');
    await createTeam();
    await http()
      .post(`/api/editions/${editionId}/finish`)
      .set(auth(organizer))
      .expect(200);
    const list = await http().get('/api/teams').set(auth(teacher)).expect(200);
    expect(list.body).toEqual([]);
    await createTeam();
    await http()
      .post('/api/teams')
      .set(auth(teacher))
      .send({ name: 'pitagorejczycy', categoryId })
      .expect(409);
  });

  it('panel administratora pokazuje edycję drużyn i filtruje po niej', async () => {
    const oldTeamId = await createTeam('Bez edycji');
    const oldEdition = await newActiveEdition('KOALA 2026');
    const newEdition = await newActiveEdition('KOALA 2027');
    const newTeamId = await createTeam('Nowa');
    const draft = await http()
      .post('/api/editions')
      .set(auth(organizer))
      .send({
        name: 'KOALA 2028',
        registrationStartsAt: '2027-09-01T00:00:00.000Z',
        registrationEndsAt: '2027-10-20T00:00:00.000Z',
        endsAt: '2028-04-30T00:00:00.000Z',
      })
      .expect(201);

    await createAdmin(app);
    const admin = await login('admin@example.com', ADMIN_PASSWORD);

    // Lista edycji do filtra: aktywna, szkic, archiwum – z liczbą drużyn.
    const editions = await http()
      .get('/api/admin/editions')
      .set(auth(admin))
      .expect(200);
    expect(editions.body).toEqual([
      { id: newEdition, name: 'KOALA 2027', status: 'ACTIVE', teamsCount: 1 },
      { id: draft.body.id, name: 'KOALA 2028', status: 'DRAFT', teamsCount: 0 },
      { id: oldEdition, name: 'KOALA 2026', status: 'FINISHED', teamsCount: 1 },
    ]);
    await http().get('/api/admin/editions').set(auth(teacher)).expect(403);

    // Bez filtra – wszystkie edycje, każda drużyna z edycją.
    const all = await http()
      .get('/api/admin/teams?sort=name')
      .set(auth(admin))
      .expect(200);
    expect(
      all.body.items.map((t: { name: string; edition: { name: string } }) => [
        t.name,
        t.edition.name,
      ]),
    ).toEqual([
      ['Bez edycji', 'KOALA 2026'],
      ['Nowa', 'KOALA 2027'],
    ]);
    expect(all.body.items[0].edition.status).toBe('FINISHED');

    const current = await http()
      .get(`/api/admin/teams?editionId=${newEdition}`)
      .set(auth(admin))
      .expect(200);
    expect(current.body.items.map((t: { id: string }) => t.id)).toEqual([
      newTeamId,
    ]);
    const archived = await http()
      .get(`/api/admin/teams?editionId=${oldEdition}`)
      .set(auth(admin))
      .expect(200);
    expect(archived.body.items.map((t: { id: string }) => t.id)).toEqual([
      oldTeamId,
    ]);
    const none = await http()
      .get('/api/admin/teams?editionId=none')
      .set(auth(admin))
      .expect(200);
    expect(none.body.total).toBe(0);
    await http()
      .get('/api/admin/teams?editionId=zla')
      .set(auth(admin))
      .expect(400);

    // Szczegóły nauczyciela – drużyny z edycjami.
    const teacherRow = await prisma.user.findUniqueOrThrow({
      where: { email: 'opiekun@example.com' },
    });
    const details = await http()
      .get(`/api/admin/users/${teacherRow.id}`)
      .set(auth(admin))
      .expect(200);
    expect(
      details.body.teams.map(
        (t: { edition: { name: string } }) => t.edition.name,
      ),
    ).toEqual(['KOALA 2026', 'KOALA 2027']);
  });
});
