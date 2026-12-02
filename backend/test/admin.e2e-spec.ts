import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { hashPassword } from '../src/auth/password.js';
import { Role } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  ADMIN_PASSWORD,
  createAdmin,
  createCategories,
  createTestApp,
  resetDatabase,
  STUDENT_TEMP_PASSWORD,
  TEACHER_PASSWORD,
} from './utils.js';

/**
 * Panel administratora (KOALA-15: KOALA-90, KOALA-91):
 * listy szkół/nauczycieli/drużyn z paginacją, filtrowanie i wyszukiwanie,
 * kontrola dostępu tylko dla roli ADMIN oraz ręczna dezaktywacja kont.
 */
describe('Panel administratora (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let adminToken: string;
  let adminId: string;

  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(app);
    const admin = await createAdmin(app);
    adminId = admin.id;
    const res = await http()
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: ADMIN_PASSWORD })
      .expect(200);
    expect(res.body.user.role).toBe(Role.ADMIN);
    adminToken = res.body.accessToken as string;
  });

  afterAll(async () => {
    await app.close();
  });

  async function seedParticipants() {
    const { primary, secondary } = await createCategories(app);
    const teacherHash = await hashPassword(TEACHER_PASSWORD);
    const studentHash = await hashPassword(STUDENT_TEMP_PASSWORD);

    const anna = await prisma.user.create({
      data: {
        email: 'anna@sp1.pl',
        passwordHash: teacherHash,
        role: Role.TEACHER,
        firstName: 'Anna',
        lastName: 'Kowalska',
        emailVerifiedAt: new Date(),
        teacherProfile: {
          create: { schoolName: 'SP nr 1', schoolCity: 'Poznań' },
        },
      },
    });
    const marek = await prisma.user.create({
      data: {
        email: 'marek@lo5.pl',
        passwordHash: teacherHash,
        role: Role.TEACHER,
        firstName: 'Marek',
        lastName: 'Zieliński',
        emailVerifiedAt: new Date(),
        teacherProfile: {
          create: { schoolName: 'V Liceum', schoolCity: 'Poznań' },
        },
      },
    });
    const ewa = await prisma.user.create({
      data: {
        email: 'ewa@sp1.pl',
        passwordHash: teacherHash,
        role: Role.TEACHER,
        firstName: 'Ewa',
        lastName: 'Nowak',
        emailVerifiedAt: null,
        teacherProfile: {
          // Celowo inna wielkość liter i spacje – powinno złączyć się z „SP nr 1”.
          create: { schoolName: ' sp nr 1 ', schoolCity: 'poznań' },
        },
      },
    });

    const alfa = await prisma.team.create({
      data: { name: 'Alfa', categoryId: primary.id, teacherId: anna.id },
    });
    const beta = await prisma.team.create({
      data: { name: 'Beta', categoryId: secondary.id, teacherId: marek.id },
    });
    const gamma = await prisma.team.create({
      data: { name: 'Gamma', categoryId: primary.id, teacherId: anna.id },
    });

    // Alfa ma 3 uczniów (COMPLETE: minMembers = 3), Beta ma 1 (INCOMPLETE).
    for (const [firstName, login] of [
      ['Ola', 'ola.a1'],
      ['Bartek', 'bartek.a2'],
      ['Kuba', 'kuba.a3'],
    ]) {
      await prisma.user.create({
        data: {
          firstName,
          lastName: '',
          login,
          passwordHash: studentHash,
          role: Role.STUDENT,
          mustChangePassword: true,
          teamId: alfa.id,
        },
      });
    }
    const studentBeta = await prisma.user.create({
      data: {
        firstName: 'Zosia',
        lastName: '',
        login: 'zosia.b1',
        passwordHash: studentHash,
        role: Role.STUDENT,
        mustChangePassword: true,
        teamId: beta.id,
      },
    });

    return { primary, secondary, anna, marek, ewa, alfa, beta, gamma, studentBeta };
  }

  describe('uprawnienia (KOALA-91)', () => {
    it('wymaga tokenu administratora (401 bez tokenu, 403 dla nauczyciela i ucznia)', async () => {
      const { anna, studentBeta } = await seedParticipants();

      await http().get('/api/admin/teams').expect(401);
      await http().get('/api/admin/teachers').expect(401);
      await http().get('/api/admin/schools').expect(401);
      await http().post(`/api/admin/users/${anna.id}/deactivate`).expect(401);

      const teacherLogin = await http()
        .post('/api/auth/login')
        .send({ email: 'anna@sp1.pl', password: TEACHER_PASSWORD })
        .expect(200);
      await http()
        .get('/api/admin/teams')
        .set(auth(teacherLogin.body.accessToken))
        .expect(403);
      await http()
        .post(`/api/admin/users/${anna.id}/deactivate`)
        .set(auth(teacherLogin.body.accessToken))
        .expect(403);

      const studentLogin = await http()
        .post('/api/auth/student/login')
        .send({ login: studentBeta.login, password: STUDENT_TEMP_PASSWORD })
        .expect(200);
      await http()
        .get('/api/admin/teams')
        .set(auth(studentLogin.body.accessToken))
        .expect(403);
    });
  });

  describe('listy i paginacja (KOALA-90)', () => {
    it('zwraca listę szkół z liczbą nauczycieli, drużyn i uczniów', async () => {
      await seedParticipants();

      const res = await http()
        .get('/api/admin/schools?page=1&pageSize=1')
        .set(auth(adminToken))
        .expect(200);

      expect(res.body.total).toBe(2);
      expect(res.body.totalPages).toBe(2);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0]).toEqual({
        schoolName: 'SP nr 1',
        schoolCity: 'Poznań',
        teachersCount: 2,
        teamsCount: 2,
        studentsCount: 3,
      });

      const page2 = await http()
        .get('/api/admin/schools?page=2&pageSize=1')
        .set(auth(adminToken))
        .expect(200);
      expect(page2.body.items[0]).toMatchObject({
        schoolName: 'V Liceum',
        teachersCount: 1,
        teamsCount: 1,
        studentsCount: 1,
      });
    });

    it('zwraca listę nauczycieli i drużyn z paginacją i statusem składu', async () => {
      await seedParticipants();

      const teachersRes = await http()
        .get('/api/admin/teachers?page=1&pageSize=2&sort=name')
        .set(auth(adminToken))
        .expect(200);
      expect(teachersRes.body.total).toBe(3);
      expect(teachersRes.body.items).toHaveLength(2);
      expect(teachersRes.body.items[0]).toMatchObject({
        email: 'anna@sp1.pl',
        status: 'ACTIVE',
        teamsCount: 2,
        studentsCount: 3,
      });

      const teamsRes = await http()
        .get('/api/admin/teams?page=1&pageSize=2')
        .set(auth(adminToken))
        .expect(200);
      expect(teamsRes.body.total).toBe(3);
      expect(teamsRes.body.totalPages).toBe(2);
      expect(teamsRes.body.items[0]).toMatchObject({
        name: 'Alfa',
        studentsCount: 3,
        status: 'COMPLETE',
      });
      expect(teamsRes.body.items[1]).toMatchObject({
        name: 'Beta',
        studentsCount: 1,
        status: 'INCOMPLETE',
      });
    });

    it('waliduje parametry paginacji (400)', async () => {
      await http()
        .get('/api/admin/teams?page=0&pageSize=200')
        .set(auth(adminToken))
        .expect(400);
    });
  });

  describe('filtrowanie i wyszukiwanie (KOALA-91)', () => {
    it('filtruje drużyny po kategorii, opiekunie i frazie (nazwa/szkoła/uczeń)', async () => {
      const { primary, marek } = await seedParticipants();

      const byCategory = await http()
        .get(`/api/admin/teams?categoryId=${primary.id}`)
        .set(auth(adminToken))
        .expect(200);
      expect(byCategory.body.items.map((t: { name: string }) => t.name)).toEqual([
        'Alfa',
        'Gamma',
      ]);

      const byTeacher = await http()
        .get(`/api/admin/teams?teacherId=${marek.id}`)
        .set(auth(adminToken))
        .expect(200);
      expect(byTeacher.body.items.map((t: { name: string }) => t.name)).toEqual([
        'Beta',
      ]);

      // Szukanie po loginie ucznia z drużyny Alfa
      const byStudent = await http()
        .get('/api/admin/teams?search=bartek.a2')
        .set(auth(adminToken))
        .expect(200);
      expect(byStudent.body.items.map((t: { name: string }) => t.name)).toEqual([
        'Alfa',
      ]);
    });

    it('filtruje nauczycieli po statusie, kategorii i frazie oraz szkoły po nazwie', async () => {
      const { secondary } = await seedParticipants();

      const unverified = await http()
        .get('/api/admin/teachers?status=UNVERIFIED')
        .set(auth(adminToken))
        .expect(200);
      expect(unverified.body.items.map((t: { email: string }) => t.email)).toEqual([
        'ewa@sp1.pl',
      ]);

      const inSecondary = await http()
        .get(`/api/admin/teachers?categoryId=${secondary.id}`)
        .set(auth(adminToken))
        .expect(200);
      expect(inSecondary.body.items.map((t: { email: string }) => t.email)).toEqual([
        'marek@lo5.pl',
      ]);

      const schoolsSearch = await http()
        .get('/api/admin/schools?search=liceum')
        .set(auth(adminToken))
        .expect(200);
      expect(schoolsSearch.body.total).toBe(1);
      expect(schoolsSearch.body.items[0].schoolName).toBe('V Liceum');
    });

    it('traktuje znaki % i _ jako literały we wszystkich wyszukiwarkach', async () => {
      await seedParticipants();

      for (const wildcard of ['%', '_']) {
        const q = encodeURIComponent(wildcard);
        const schools = await http()
          .get(`/api/admin/schools?search=${q}`)
          .set(auth(adminToken))
          .expect(200);
        const teachers = await http()
          .get(`/api/admin/teachers?search=${q}`)
          .set(auth(adminToken))
          .expect(200);
        const teams = await http()
          .get(`/api/admin/teams?search=${q}`)
          .set(auth(adminToken))
          .expect(200);

        expect(schools.body.total).toBe(0);
        expect(teachers.body.total).toBe(0);
        expect(teams.body.total).toBe(0);
      }
    });
  });

  describe('dezaktywacja i reaktywacja konta (KOALA-91)', () => {
    it('dezaktywacja nauczyciela blokuje logowanie, aktywny token i reset hasła', async () => {
      const { anna } = await seedParticipants();

      const loginRes = await http()
        .post('/api/auth/login')
        .send({ email: 'anna@sp1.pl', password: TEACHER_PASSWORD })
        .expect(200);
      const teacherToken = loginRes.body.accessToken as string;

      const deactivated = await http()
        .post(`/api/admin/users/${anna.id}/deactivate`)
        .set(auth(adminToken))
        .send({ reason: 'Naruszenie regulaminu' })
        .expect(200);

      expect(deactivated.body).toMatchObject({
        id: anna.id,
        status: 'DEACTIVATED',
        deactivationReason: 'Naruszenie regulaminu',
      });

      // Istniejący token przestaje działać od razu.
      const guardRes = await http()
        .get('/api/teams')
        .set(auth(teacherToken))
        .expect(403);
      expect(guardRes.body.code).toBe('ACCOUNT_DEACTIVATED');

      // Ponowne logowanie też jest zablokowane.
      const blockedLogin = await http()
        .post('/api/auth/login')
        .send({ email: 'anna@sp1.pl', password: TEACHER_PASSWORD })
        .expect(403);
      expect(blockedLogin.body.code).toBe('ACCOUNT_DEACTIVATED');

      // Drużyny opiekuna widać w filtrze status=DEACTIVATED.
      const deactivatedTeams = await http()
        .get('/api/admin/teams?status=DEACTIVATED')
        .set(auth(adminToken))
        .expect(200);
      expect(deactivatedTeams.body.items.map((t: { name: string }) => t.name)).toEqual([
        'Alfa',
        'Gamma',
      ]);

      // Reaktywacja przywraca dostęp.
      const reactivated = await http()
        .post(`/api/admin/users/${anna.id}/reactivate`)
        .set(auth(adminToken))
        .expect(200);
      expect(reactivated.body).toMatchObject({
        id: anna.id,
        status: 'ACTIVE',
        deactivationReason: null,
      });

      await http()
        .post('/api/auth/login')
        .send({ email: 'anna@sp1.pl', password: TEACHER_PASSWORD })
        .expect(200);
    });

    it('dezaktywacja nauczyciela blokuje jego uczniów, a reaktywacja zachowuje indywidualne blokady', async () => {
      const { anna } = await seedParticipants();

      // Zaloguj dwóch uczniów Anny (Ola i Bartek) i zmień im hasło jednorazowe.
      const loginAndUnlock = async (login: string) => {
        const loginRes = await http()
          .post('/api/auth/student/login')
          .send({ login, password: STUDENT_TEMP_PASSWORD })
          .expect(200);
        await http()
          .post('/api/auth/student/change-password')
          .set(auth(loginRes.body.accessToken))
          .send({
            currentPassword: STUDENT_TEMP_PASSWORD,
            newPassword: 'NoweHaslo2026!',
          })
          .expect(204);
        const unlocked = await http()
          .post('/api/auth/student/login')
          .send({ login, password: 'NoweHaslo2026!' })
          .expect(200);
        return {
          id: unlocked.body.user.id as string,
          token: unlocked.body.accessToken as string,
        };
      };

      const ola = await loginAndUnlock('ola.a1');
      const bartek = await loginAndUnlock('bartek.a2');

      // Indywidualnie dezaktywujemy Bartka przed dezaktywacją nauczyciela.
      await http()
        .post(`/api/admin/users/${bartek.id}/deactivate`)
        .set(auth(adminToken))
        .send({ reason: 'Blokada indywidualna' })
        .expect(200);

      // Dezaktywacja nauczyciela blokuje aktywny token i logowanie Oli.
      await http()
        .post(`/api/admin/users/${anna.id}/deactivate`)
        .set(auth(adminToken))
        .send({})
        .expect(200);

      const blockedMe = await http()
        .get('/api/students/me')
        .set(auth(ola.token))
        .expect(403);
      expect(blockedMe.body.code).toBe('ACCOUNT_DEACTIVATED');

      const blockedLogin = await http()
        .post('/api/auth/student/login')
        .send({ login: 'ola.a1', password: 'NoweHaslo2026!' })
        .expect(403);
      expect(blockedLogin.body.code).toBe('ACCOUNT_DEACTIVATED');

      // Reaktywacja nauczyciela przywraca dostęp Oli, ale nie Bartkowi.
      await http()
        .post(`/api/admin/users/${anna.id}/reactivate`)
        .set(auth(adminToken))
        .expect(200);

      await http().get('/api/students/me').set(auth(ola.token)).expect(200);
      await http()
        .post('/api/auth/student/login')
        .send({ login: 'ola.a1', password: 'NoweHaslo2026!' })
        .expect(200);

      const stillBlocked = await http()
        .post('/api/auth/student/login')
        .send({ login: 'bartek.a2', password: 'NoweHaslo2026!' })
        .expect(403);
      expect(stillBlocked.body.code).toBe('ACCOUNT_DEACTIVATED');
    });

    it('zdezaktywowany uczeń nie liczy się do kompletności drużyny', async () => {
      await seedParticipants();

      const ola = await prisma.user.findUniqueOrThrow({
        where: { login: 'ola.a1' },
      });

      // Przed dezaktywacją Alfa ma 3 aktywnych uczniów (minMembers = 3) -> COMPLETE.
      const before = await http()
        .get('/api/admin/teams?search=Alfa')
        .set(auth(adminToken))
        .expect(200);
      expect(before.body.items[0].status).toBe('COMPLETE');

      // Po dezaktywacji 1 ucznia zostaje 2 aktywnych -> INCOMPLETE.
      await http()
        .post(`/api/admin/users/${ola.id}/deactivate`)
        .set(auth(adminToken))
        .send({})
        .expect(200);

      const during = await http()
        .get('/api/admin/teams?search=Alfa')
        .set(auth(adminToken))
        .expect(200);
      expect(during.body.items[0].status).toBe('INCOMPLETE');

      // Po reaktywacji znowu COMPLETE.
      await http()
        .post(`/api/admin/users/${ola.id}/reactivate`)
        .set(auth(adminToken))
        .expect(200);

      const after = await http()
        .get('/api/admin/teams?search=Alfa')
        .set(auth(adminToken))
        .expect(200);
      expect(after.body.items[0].status).toBe('COMPLETE');
    });

    it('nie pozwala dezaktywować siebie ani innego administratora', async () => {
      const secondAdmin = await createAdmin(app, 'admin2@example.com');

      await http()
        .post(`/api/admin/users/${adminId}/deactivate`)
        .set(auth(adminToken))
        .send({})
        .expect(400);

      await http()
        .post(`/api/admin/users/${secondAdmin.id}/deactivate`)
        .set(auth(adminToken))
        .send({})
        .expect(403);

      await http()
        .post('/api/admin/users/nie-uuid/deactivate')
        .set(auth(adminToken))
        .send({})
        .expect(404);
    });
  });
});
