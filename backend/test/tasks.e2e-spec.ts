import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import {
  EditionStageKind,
  EditionStatus,
  Role,
  TaskType,
} from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { hashPassword } from '../src/auth/password.js';
import {
  createOrganizer,
  createTeacher,
  createTestApp,
  ORGANIZER_PASSWORD,
  resetDatabase,
  TEACHER_PASSWORD,
} from './utils.js';

/**
 * Zadania konkursowe (KOALA-18: KOALA-98, KOALA-99).
 */
describe('Zadania konkursowe (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let organizerToken: string;
  let editorToken: string;
  let teacherToken: string;
  let activeEditionId: string;
  let draftEditionId: string;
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

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(app);

    const organizer = await createOrganizer(prisma);
    organizerToken = await login(organizer.email!, ORGANIZER_PASSWORD);

    const editorEmail = 'editor@koala.pl';
    await prisma.user.create({
      data: {
        email: editorEmail,
        passwordHash: await hashPassword(ORGANIZER_PASSWORD),
        role: Role.CONTENT_EDITOR,
        firstName: 'Ewa',
        lastName: 'Edytor',
        emailVerifiedAt: new Date(),
        termsAcceptedAt: new Date(),
      },
    });
    editorToken = await login(editorEmail, ORGANIZER_PASSWORD);

    const teacher = await createTeacher(prisma);
    teacherToken = await login(teacher.email!, TEACHER_PASSWORD);

    const category = await prisma.teamCategory.create({
      data: { name: 'Szkoły podstawowe', minMembers: 3, maxMembers: 4 },
    });
    categoryId = category.id;

    const activeEdition = await prisma.edition.create({
      data: {
        name: 'KOALA 2027',
        status: EditionStatus.ACTIVE,
        registrationStartsAt: new Date('2026-09-01T00:00:00.000Z'),
        registrationEndsAt: new Date('2026-10-20T00:00:00.000Z'),
        endsAt: new Date('2027-04-30T00:00:00.000Z'),
        activatedAt: new Date(),
        stages: {
          create: [
            {
              kind: EditionStageKind.STAGE_I_SERIES_1,
              startsAt: new Date('2025-01-01T00:00:00.000Z'),
            },
            {
              kind: EditionStageKind.STAGE_I_SERIES_2,
              startsAt: new Date('2099-01-01T00:00:00.000Z'),
            },
            { kind: EditionStageKind.STAGE_II },
            { kind: EditionStageKind.STAGE_III },
          ],
        },
      },
    });
    activeEditionId = activeEdition.id;

    const draftEdition = await prisma.edition.create({
      data: {
        name: 'KOALA 2028',
        status: EditionStatus.DRAFT,
        registrationStartsAt: new Date('2027-09-01T00:00:00.000Z'),
        registrationEndsAt: new Date('2027-10-20T00:00:00.000Z'),
        endsAt: new Date('2028-04-30T00:00:00.000Z'),
        stages: {
          create: [
            {
              kind: EditionStageKind.STAGE_I_SERIES_1,
              startsAt: new Date('2025-01-01T00:00:00.000Z'),
            },
          ],
        },
      },
    });
    draftEditionId = draftEdition.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('tworzy zadania OPEN i SHORT_ANSWER oraz waliduje uprawnienia i dane', async () => {
    // Nauczyciel nie może tworzyć zadań (403)
    await http()
      .post('/api/tasks')
      .set(auth(teacherToken))
      .send({
        title: 'Zadanie 1',
        content: 'Treść',
        type: TaskType.OPEN,
        maxPoints: 10,
        stageKind: EditionStageKind.STAGE_I_SERIES_1,
        categoryId,
      })
      .expect(403);

    // Ujemna/zerowa punktacja -> 400
    await http()
      .post('/api/tasks')
      .set(auth(organizerToken))
      .send({
        title: 'Złe punkty',
        content: 'Treść',
        type: TaskType.OPEN,
        maxPoints: 0,
        stageKind: EditionStageKind.STAGE_I_SERIES_1,
        categoryId,
      })
      .expect(400);

    // SHORT_ANSWER bez klucza odpowiedzi -> 400
    await http()
      .post('/api/tasks')
      .set(auth(organizerToken))
      .send({
        title: 'Krótka bez klucza',
        content: 'Ile to 2+2?',
        type: TaskType.SHORT_ANSWER,
        maxPoints: 5,
        stageKind: EditionStageKind.STAGE_I_SERIES_1,
        categoryId,
      })
      .expect(400);

    // Poprawne utworzenie zadania OPEN przez CONTENT_EDITOR (domyślnie aktywna edycja)
    const openRes = await http()
      .post('/api/tasks')
      .set(auth(editorToken))
      .send({
        title: 'Algorytm na grafach',
        content: 'Opisz rozwiązanie zadania...',
        type: TaskType.OPEN,
        maxPoints: 20,
        stageKind: EditionStageKind.STAGE_I_SERIES_1,
        categoryId,
      })
      .expect(201);

    expect(openRes.body.edition.id).toBe(activeEditionId);
    expect(openRes.body.type).toBe(TaskType.OPEN);
    expect(openRes.body.maxPoints).toBe(20);

    // Poprawne utworzenie zadania SHORT_ANSWER z kluczem w aktywnym etapie
    const shortRes = await http()
      .post('/api/tasks')
      .set(auth(organizerToken))
      .send({
        title: 'Liczby pierwsze',
        content: 'Podaj sumę...',
        type: TaskType.SHORT_ANSWER,
        maxPoints: 10,
        answerKey: '42',
        stageKind: EditionStageKind.STAGE_I_SERIES_1,
        categoryId,
      })
      .expect(201);

    expect(shortRes.body.answerKey).toBe('42');
    expect(shortRes.body.published).toBe(true);
  });

  it('ukrywa zadania z nieuruchomionych etapów/szkiców i klucz odpowiedzi przed nauczycielem/uczniem', async () => {
    const publishedRes = await http()
      .post('/api/tasks')
      .set(auth(organizerToken))
      .send({
        title: 'Z aktywnego etapu',
        content: 'Treść',
        type: TaskType.SHORT_ANSWER,
        maxPoints: 5,
        answerKey: 'SECRET_42',
        stageKind: EditionStageKind.STAGE_I_SERIES_1,
        categoryId,
      })
      .expect(201);

    const futureRes = await http()
      .post('/api/tasks')
      .set(auth(organizerToken))
      .send({
        title: 'Z przyszłego etapu',
        content: 'Treść',
        type: TaskType.OPEN,
        maxPoints: 15,
        stageKind: EditionStageKind.STAGE_I_SERIES_2,
        categoryId,
      })
      .expect(201);

    await http()
      .post('/api/tasks')
      .set(auth(organizerToken))
      .send({
        title: 'Ze szkicu',
        content: 'Treść',
        type: TaskType.OPEN,
        maxPoints: 10,
        editionId: draftEditionId,
        stageKind: EditionStageKind.STAGE_I_SERIES_1,
        categoryId,
      })
      .expect(201);

    const staffList = await http()
      .get('/api/tasks')
      .set(auth(organizerToken))
      .expect(200);
    expect(staffList.body.total).toBe(3);

    const teacherList = await http()
      .get('/api/tasks')
      .set(auth(teacherToken))
      .expect(200);
    expect(teacherList.body.total).toBe(1);
    expect(teacherList.body.items[0].id).toBe(publishedRes.body.id);
    expect(teacherList.body.items[0].answerKey).toBeUndefined();

    await http()
      .get(`/api/tasks/${futureRes.body.id}`)
      .set(auth(teacherToken))
      .expect(404);
  });

  it('edytuje i usuwa zadanie konkursowe', async () => {
    const taskRes = await http()
      .post('/api/tasks')
      .set(auth(organizerToken))
      .send({
        title: 'Zadanie do edycji',
        content: 'Treść początkowa',
        type: TaskType.OPEN,
        maxPoints: 25,
        stageKind: EditionStageKind.STAGE_I_SERIES_1,
        categoryId,
      })
      .expect(201);
    const taskId = taskRes.body.id as string;

    const updated = await http()
      .patch(`/api/tasks/${taskId}`)
      .set(auth(organizerToken))
      .send({ maxPoints: 30, title: 'Zadanie po edycji' })
      .expect(200);
    expect(updated.body.maxPoints).toBe(30);
    expect(updated.body.title).toBe('Zadanie po edycji');

    await http()
      .delete(`/api/tasks/${taskId}`)
      .set(auth(organizerToken))
      .expect(204);

    await http()
      .get(`/api/tasks/${taskId}`)
      .set(auth(organizerToken))
      .expect(404);
  });

  it('blokuje modyfikację i usuwanie zadań w zakończonej edycji (archiwum)', async () => {
    const finishedEdition = await prisma.edition.create({
      data: {
        name: 'KOALA 2024',
        status: EditionStatus.FINISHED,
        registrationStartsAt: new Date('2023-09-01T00:00:00.000Z'),
        registrationEndsAt: new Date('2023-10-20T00:00:00.000Z'),
        endsAt: new Date('2024-04-30T00:00:00.000Z'),
        finishedAt: new Date('2024-05-01T00:00:00.000Z'),
        stages: {
          create: [{ kind: EditionStageKind.STAGE_I_SERIES_1 }],
        },
      },
      include: { stages: true },
    });

    await http()
      .post('/api/tasks')
      .set(auth(organizerToken))
      .send({
        title: 'Do archiwum',
        content: 'Treść',
        type: TaskType.OPEN,
        maxPoints: 10,
        editionId: finishedEdition.id,
        stageKind: EditionStageKind.STAGE_I_SERIES_1,
        categoryId,
      })
      .expect(409);

    const archivedTask = await prisma.task.create({
      data: {
        title: 'Archiwalne',
        content: 'Treść',
        type: TaskType.OPEN,
        maxPoints: 10,
        editionId: finishedEdition.id,
        stageId: finishedEdition.stages[0].id,
        categoryId,
      },
    });

    await http()
      .patch(`/api/tasks/${archivedTask.id}`)
      .set(auth(organizerToken))
      .send({ title: 'Zmiana' })
      .expect(409);

    await http()
      .delete(`/api/tasks/${archivedTask.id}`)
      .set(auth(organizerToken))
      .expect(409);
  });
});
