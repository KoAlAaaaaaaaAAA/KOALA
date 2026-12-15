/**
 * Dostęp do bazy w testach E2E frontendu (KOALA-146).
 *
 * Testy klikają po prawdziwym frontendzie i backendzie, a do bazy sięgają
 * tylko tam, gdzie w normalnym użyciu potrzebny jest e-mail (link
 * weryfikacyjny, link resetu hasła) albo konto, którego nie da się założyć
 * z interfejsu (administrator).
 *
 * Wszystkie konta testowe mają adresy w domenie E2E_DOMAIN, dzięki czemu
 * sprzątanie usuwa tylko dane z testów – reszta lokalnej bazy zostaje.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { Client } from 'pg';

export const DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  'postgresql://koala:koala@localhost:5433/koala?schema=public';

export const E2E_DOMAIN = 'e2e.koala.test';

/** Hasła kont zakładanych bezpośrednio w bazie (skróty Argon2id poniżej). */
export const ADMIN_EMAIL = `admin@${E2E_DOMAIN}`;
export const ADMIN_PASSWORD = 'E2eAdmin2026!';
export const TEACHER_PASSWORD = 'E2eNauczyciel2026!';
export const ORGANIZER_EMAIL = `organizator@${E2E_DOMAIN}`;
export const ORGANIZER_PASSWORD = 'E2eOrganizator2026!';

// Skróty Argon2id powyższych haseł (jak `hashPassword` w backendzie),
// żeby testy frontendu nie potrzebowały natywnego modułu argon2.
const ADMIN_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$MAGkHIWSBxiFumMmwuMVcg$4K8AuA8wTkzY7BpWh4nyzMCpiggq8wv+vubffacvT50';
const TEACHER_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$zlIcxNLS2sHNpihFGeirAQ$HkhL6cD66V1OqgFDWWisgrqKAZi1LX1RRvnGFTKKIfc';
const ORGANIZER_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$6iXToJ9qYJyKFFmluS4dZA$3PCpsnA6zvBVkfW4g3DVfYfXVLIAsE5XT9iWLElx/u8';

/** Kategorie jak w migracji `teams_management` (testy backendu je czyszczą). */
const CATEGORIES = [
  { name: 'Szkoła podstawowa, klasy 6–8', min: 3, max: 4 },
  { name: 'Szkoła ponadpodstawowa', min: 3, max: 4 },
];

async function withDb<T>(fn: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    return await fn(db);
  } finally {
    await db.end();
  }
}

/** Unikalny adres e-mail w domenie testów. */
export function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${randomBytes(3).toString('hex')}@${E2E_DOMAIN}`;
}

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

/** Usuwa konta testowe (i uczniów z ich drużyn). Drużyny znikają kaskadowo. */
export function cleanupTestData(): Promise<void> {
  return withDb(async (db) => {
    const domain = `%@${E2E_DOMAIN}`;
    await db.query(
      `DELETE FROM users WHERE team_id IN (
         SELECT t.id FROM teams t JOIN users u ON u.id = t.teacher_id
         WHERE u.email LIKE $1)`,
      [domain],
    );
    await db.query('DELETE FROM users WHERE email LIKE $1', [domain]);
  });
}

/** Kategorie drużyn i konto administratora potrzebne w testach. */
export function seedBaseData(): Promise<void> {
  return withDb(async (db) => {
    for (const c of CATEGORIES) {
      await db.query(
        `INSERT INTO team_categories (id, name, min_members, max_members)
         VALUES ($1, $2, $3, $4) ON CONFLICT (name) DO NOTHING`,
        [randomUUID(), c.name, c.min, c.max],
      );
    }
    await db.query(
      `INSERT INTO users (id, email, password_hash, role, first_name, last_name,
                          email_verified_at, updated_at)
       VALUES ($1, $2, $3, 'ADMIN', 'Adam', 'Testowy', now(), now())`,
      [randomUUID(), ADMIN_EMAIL, ADMIN_PASSWORD_HASH],
    );
    await db.query(
      `INSERT INTO users (id, email, password_hash, role, first_name, last_name,
                          email_verified_at, updated_at)
       VALUES ($1, $2, $3, 'ORGANIZER', 'Olga', 'Testowa', now(), now())`,
      [randomUUID(), ORGANIZER_EMAIL, ORGANIZER_PASSWORD_HASH],
    );
  });
}

/** Hasło uczniów zakładanych w bazie (STUDENT_PASSWORD, ten sam skrót). */
export const STUDENT_PASSWORD = TEACHER_PASSWORD;

/** Aktywny nauczyciel (e-mail potwierdzony) z hasłem TEACHER_PASSWORD. */
export function createTeacher(opts: {
  email: string;
  firstName?: string;
  lastName?: string;
  schoolName?: string;
  schoolCity?: string;
}): Promise<string> {
  return withDb(async (db) => {
    const id = randomUUID();
    await db.query(
      `INSERT INTO users (id, email, password_hash, role, first_name, last_name,
                          email_verified_at, terms_accepted_at, updated_at)
       VALUES ($1, $2, $3, 'TEACHER', $4, $5, now(), now(), now())`,
      [
        id,
        opts.email,
        TEACHER_PASSWORD_HASH,
        opts.firstName ?? 'Ewa',
        opts.lastName ?? 'Testowa',
      ],
    );
    await db.query(
      `INSERT INTO teacher_profiles (user_id, school_name, school_city)
       VALUES ($1, $2, $3)`,
      [id, opts.schoolName ?? 'Szkoła Podstawowa nr 1', opts.schoolCity ?? 'Poznań'],
    );
    return id;
  });
}

/**
 * Drużyna nauczyciela z uczniami, którzy mają już własne hasło
 * (STUDENT_PASSWORD) – jak po pierwszym logowaniu. Loginy dostają
 * unikalny przyrostek, który funkcja zwraca razem z danymi.
 */
export function createTeamWithStudents(opts: {
  teacherEmail: string;
  teamName: string;
  students: string[];
}): Promise<{ teamId: string; logins: string[] }> {
  return withDb(async (db) => {
    const suffix = randomBytes(3).toString('hex');
    const teamId = randomUUID();
    await db.query(
      `INSERT INTO teams (id, name, category_id, teacher_id, edition_id, updated_at)
       SELECT $1, $2, c.id, u.id,
              (SELECT id FROM editions WHERE status = 'ACTIVE'), now()
       FROM users u, team_categories c
       WHERE u.email = $3 AND c.name = $4`,
      [teamId, opts.teamName, opts.teacherEmail, CATEGORIES[0].name],
    );
    const logins: string[] = [];
    for (const firstName of opts.students) {
      const login = `${firstName.toLowerCase()}.${suffix}`;
      await db.query(
        `INSERT INTO users (id, login, password_hash, role, first_name, last_name,
                            team_id, updated_at)
         VALUES ($1, $2, $3, 'STUDENT', $4, '', $5, now())`,
        [randomUUID(), login, TEACHER_PASSWORD_HASH, firstName, teamId],
      );
      logins.push(login);
    }
    return { teamId, logins };
  });
}

/**
 * Wystawia token jak w linku z e-maila (w bazie tylko skrót SHA-256)
 * i zwraca jego jawną postać do wpisania w adres strony.
 */
async function issueToken(
  table: 'email_verification_tokens' | 'password_reset_tokens',
  emailOrLogin: string,
): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await withDb(async (db) => {
    const { rowCount } = await db.query(
      `INSERT INTO ${table} (id, user_id, token_hash, expires_at)
       SELECT $1, id, $2, now() + interval '1 hour' FROM users
       WHERE email = $3 OR login = $3`,
      [randomUUID(), sha256(token), emailOrLogin.toLowerCase()],
    );
    if (rowCount !== 1) throw new Error(`Brak konta ${emailOrLogin} w bazie.`);
  });
  return token;
}

/** Token z linku aktywacyjnego (zamiast czytania skrzynki pocztowej). */
export const issueVerificationToken = (email: string) =>
  issueToken('email_verification_tokens', email);

/**
 * Token z linku resetu hasła (zamiast czytania skrzynki pocztowej).
 * Dla ucznia podaj login – link trafia wtedy do jego nauczyciela.
 */
export const issuePasswordResetToken = (emailOrLogin: string) =>
  issueToken('password_reset_tokens', emailOrLogin);

/**
 * Edycje konkursu (KOALA-17) są globalne: aktywacja edycji testowej kończy
 * bieżącą i przypina do niej drużyny bez edycji. Przed testami zapisujemy
 * ten stan, a po nich go przywracamy i usuwamy edycje testowe, żeby testy
 * nie zmieniały lokalnej bazy. Zapis trafia też do pliku, więc przerwane
 * uruchomienie zostanie posprzątane przy następnym.
 */
export const E2E_EDITION_PREFIX = 'E2E ';

// Playwright uruchamiamy z katalogu frontend (npm run test:e2e).
const SNAPSHOT_FILE = join(
  process.cwd(),
  'node_modules/.cache/koala-e2e/editions-snapshot.json',
);

interface EditionsSnapshot {
  activeEditionId: string | null;
  teamsWithoutEdition: string[];
}

export function snapshotEditions(): Promise<void> {
  return withDb(async (db) => {
    const active = await db.query<{ id: string }>(
      `SELECT id FROM editions WHERE status = 'ACTIVE' AND name NOT LIKE $1`,
      [`${E2E_EDITION_PREFIX}%`],
    );
    const teams = await db.query<{ id: string }>(
      'SELECT id FROM teams WHERE edition_id IS NULL',
    );
    const snapshot: EditionsSnapshot = {
      activeEditionId: active.rows[0]?.id ?? null,
      teamsWithoutEdition: teams.rows.map((t) => t.id),
    };
    mkdirSync(dirname(SNAPSHOT_FILE), { recursive: true });
    writeFileSync(SNAPSHOT_FILE, JSON.stringify(snapshot));
  });
}

/** Usuwa edycje testowe i przywraca zapisany stan (wywołać po cleanupTestData). */
export function restoreEditions(): Promise<void> {
  if (!existsSync(SNAPSHOT_FILE)) return Promise.resolve();
  const snapshot = JSON.parse(
    readFileSync(SNAPSHOT_FILE, 'utf8'),
  ) as EditionsSnapshot;
  return withDb(async (db) => {
    await db.query('BEGIN');
    try {
      await db.query(
        'UPDATE teams SET edition_id = NULL WHERE id = ANY($1::uuid[])',
        [snapshot.teamsWithoutEdition],
      );
      await db.query(
        'DELETE FROM tasks WHERE edition_id IN (SELECT id FROM editions WHERE name LIKE $1)',
        [`${E2E_EDITION_PREFIX}%`],
      );
      await db.query('DELETE FROM editions WHERE name LIKE $1', [
        `${E2E_EDITION_PREFIX}%`,
      ]);
      if (snapshot.activeEditionId) {
        await db.query(
          `UPDATE editions SET status = 'ACTIVE', finished_at = NULL
           WHERE id = $1 AND NOT EXISTS
             (SELECT 1 FROM editions WHERE status = 'ACTIVE')`,
          [snapshot.activeEditionId],
        );
      }
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    }
    rmSync(SNAPSHOT_FILE);
  });
}

export interface StageScheduleSnapshot {
  editionId: string;
  stages: Array<{
    kind: string;
    startsAt: Date | null;
    endsAt: Date | null;
  }>;
}

/**
 * Ustawia daty etapów aktywnej edycji na potrzeby testów E2E zadań ucznia
 * (etap otwarty, zamknięty i przyszły) i zwraca poprzedni stan do przywrócenia.
 */
export function setupActiveEditionStagesForTasks(): Promise<StageScheduleSnapshot> {
  return withDb(async (db) => {
    const editionRes = await db.query<{ id: string }>(
      `SELECT id FROM editions WHERE status = 'ACTIVE' LIMIT 1`,
    );
    let editionId = editionRes.rows[0]?.id;
    let isNewE2eEdition = false;

    // Na CI świeża baza po seedBaseData() nie ma jeszcze aktywnej edycji –
    // tworzymy tymczasową edycję z prefiksem E2E_, którą globalTeardown usunie.
    if (!editionId) {
      const inserted = await db.query<{ id: string }>(
        `INSERT INTO editions (id, name, status, registration_starts_at,
                               registration_ends_at, ends_at, activated_at, updated_at)
         VALUES ($1, $2, 'ACTIVE'::edition_status, '2026-09-01T00:00:00.000Z',
                 '2027-10-20T00:00:00.000Z', '2027-04-30T00:00:00.000Z', now(), now())
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [randomUUID(), `${E2E_EDITION_PREFIX}Aktywna Edycja ${Date.now()}`],
      );
      editionId =
        inserted.rows[0]?.id ??
        (
          await db.query<{ id: string }>(
            `SELECT id FROM editions WHERE status = 'ACTIVE' LIMIT 1`,
          )
        ).rows[0]?.id;
      if (!editionId) throw new Error('Nie udało się utworzyć aktywnej edycji testowej.');
      isNewE2eEdition = true;
    }

    const existing = isNewE2eEdition
      ? { rows: [] }
      : await db.query<{
          kind: string;
          starts_at: Date | null;
          ends_at: Date | null;
        }>(
          `SELECT kind, starts_at, ends_at FROM edition_stages WHERE edition_id = $1`,
          [editionId],
        );

    const schedules: Array<{ kind: string; startOffset: string; endOffset: string }> = [
      { kind: 'STAGE_I_SERIES_1', startOffset: '-1 day', endOffset: '7 days' },
      { kind: 'STAGE_II', startOffset: '-10 days', endOffset: '-1 day' },
      { kind: 'STAGE_III', startOffset: '7 days', endOffset: '14 days' },
    ];

    for (const s of schedules) {
      await db.query(
        `INSERT INTO edition_stages (id, edition_id, kind, starts_at, ends_at)
         VALUES ($1, $2, $3::edition_stage_kind, now() + $4::interval, now() + $5::interval)
         ON CONFLICT (edition_id, kind) DO UPDATE
         SET starts_at = now() + $4::interval, ends_at = now() + $5::interval`,
        [randomUUID(), editionId, s.kind, s.startOffset, s.endOffset],
      );
    }

    return {
      editionId,
      stages: existing.rows.map((r) => ({
        kind: r.kind,
        startsAt: r.starts_at,
        endsAt: r.ends_at,
      })),
    };
  });
}

/** Przywraca daty etapów sprzed testu. */
export function restoreStageSchedules(snapshot: StageScheduleSnapshot): Promise<void> {
  return withDb(async (db) => {
    for (const st of snapshot.stages) {
      await db.query(
        `UPDATE edition_stages SET starts_at = $3, ends_at = $4
         WHERE edition_id = $1 AND kind = $2::edition_stage_kind`,
        [snapshot.editionId, st.kind, st.startsAt, st.endsAt],
      );
    }
  });
}

/** Tworzy zadanie w aktywnej edycji i zwraca jego ID. */
export function createTaskInActiveEdition(opts: {
  title: string;
  content: string;
  stageKind: 'STAGE_I_SERIES_1' | 'STAGE_I_SERIES_2' | 'STAGE_II' | 'STAGE_III';
  categoryIndex?: number;
  type?: 'OPEN' | 'SHORT_ANSWER';
  maxPoints?: number;
  answerKey?: string | null;
}): Promise<string> {
  return withDb(async (db) => {
    const id = randomUUID();
    const categoryName = CATEGORIES[opts.categoryIndex ?? 0].name;
    const res = await db.query<{ id: string }>(
      `INSERT INTO tasks (id, title, content, type, max_points, answer_key,
                          edition_id, stage_id, category_id, updated_at)
       SELECT $1, $2, $3, $4::task_type, $5, $6, e.id, s.id, c.id, now()
       FROM editions e
       JOIN edition_stages s ON s.edition_id = e.id AND s.kind = $7::edition_stage_kind
       JOIN team_categories c ON c.name = $8
       WHERE e.status = 'ACTIVE'
       RETURNING id`,
      [
        id,
        opts.title,
        opts.content,
        opts.type ?? 'OPEN',
        opts.maxPoints ?? 10,
        opts.answerKey ?? null,
        opts.stageKind,
        categoryName,
      ],
    );
    if (res.rowCount !== 1) {
      throw new Error(`Nie udało się utworzyć zadania testowego (${opts.stageKind}).`);
    }
    return id;
  });
}

/** Usuwa wskazane zadania testowe wraz z ich zgłoszeniami. */
export function deleteTasksByIds(taskIds: string[]): Promise<void> {
  if (taskIds.length === 0) return Promise.resolve();
  return withDb(async (db) => {
    await db.query('DELETE FROM submissions WHERE task_id = ANY($1::uuid[])', [taskIds]);
    await db.query('DELETE FROM tasks WHERE id = ANY($1::uuid[])', [taskIds]);
  });
}

/**
 * Zakłada konto z dowolnymi rolami (np. JURY, ORGANIZER, ADMIN) w domenie E2E.
 * Hasło konta to TEACHER_PASSWORD.
 */
export function createUserWithRoles(opts: {
  email: string;
  roles: Array<'TEACHER' | 'JURY' | 'ORGANIZER' | 'CONTENT_EDITOR' | 'ADMIN'>;
  firstName?: string;
  lastName?: string;
}): Promise<string> {
  return withDb(async (db) => {
    const id = randomUUID();
    const primaryRole = opts.roles[0];
    await db.query(
      `INSERT INTO users (id, email, password_hash, role, roles, first_name, last_name,
                          email_verified_at, terms_accepted_at, updated_at)
       VALUES ($1, $2, $3, $4::role, $5::role[], $6, $7, now(), now(), now())`,
      [
        id,
        opts.email,
        TEACHER_PASSWORD_HASH,
        primaryRole,
        opts.roles,
        opts.firstName ?? 'Jan',
        opts.lastName ?? 'Testowy',
      ],
    );
    return id;
  });
}
