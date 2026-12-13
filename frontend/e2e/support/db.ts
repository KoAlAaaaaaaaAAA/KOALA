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
