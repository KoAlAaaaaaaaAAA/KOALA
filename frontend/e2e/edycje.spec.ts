import { expect, test, type Page } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  TEACHER_PASSWORD,
  createTeacher,
  uniqueEmail,
} from './support/db';
import {
  expectTeacherDashboard,
  loginStudent,
  loginTeacher,
} from './support/auth';
import { CATEGORY, addStudent, createTeam } from './support/teams';
import { OrganizerApi, type Edition } from './support/editions';

/**
 * KOALA-145: testy E2E story KOALA-17 „Tworzenie nowej edycji konkursu”.
 *
 * Organizator przełącza edycje przez API, a skutki sprawdzamy w interfejsie
 * nauczyciela, ucznia i administratora: aktywacja nowej edycji archiwizuje
 * drużyny poprzedniej (bez usuwania i bez wylogowania użytkowników),
 * a drużyny zgłoszone bez aktywnej edycji dołączają do najbliższej aktywowanej.
 */
test.describe.configure({ mode: 'serial', timeout: 90_000 });

const suffix = Date.now().toString(36);

async function openAdminTeams(page: Page, search: string) {
  await loginTeacher(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByLabel('Wyszukaj').fill(search);
}

/** Wiersz drużyny w tabeli panelu administratora. */
const teamRow = (page: Page, edition: string) =>
  page.getByRole('row').filter({ hasText: edition });

/** Pierwsze logowanie ucznia: zmiana hasła jednorazowego i ponowne logowanie. */
async function firstStudentLogin(page: Page, login: string, password: string) {
  const newPassword = 'Uczen2026!';
  await loginStudent(page, login, password);
  await expect(page).toHaveURL(/\/student\/set-password$/);
  await page.getByLabel('Hasło jednorazowe').fill(password);
  await page.getByLabel('Nowe hasło', { exact: true }).fill(newPassword);
  await page.getByLabel('Powtórz nowe hasło').fill(newPassword);
  await page.getByRole('button', { name: 'Zapisz nowe hasło' }).click();
  await expect(page).toHaveURL(/\/student\/login$/);
  await loginStudent(page, login, newPassword);
  await expect(page).toHaveURL(/\/student\/dashboard$/);
}

test.describe('Edycje konkursu (KOALA-17)', () => {
  test('aktywacja nowej edycji archiwizuje drużyny poprzedniej bez wylogowania', async ({
    browser,
    page,
    request,
  }) => {
    const organizer = await OrganizerApi.login(request);
    const teamName = `Archimedesi ${suffix}`;
    const previous = await organizer.createActive('Poprzednia');

    // Nauczyciel zgłasza drużynę w bieżącej edycji i zakłada konto ucznia.
    const teacherEmail = uniqueEmail('edycje');
    await createTeacher({ email: teacherEmail });
    await loginTeacher(page, teacherEmail, TEACHER_PASSWORD);
    await expectTeacherDashboard(page);
    await createTeam(page, teamName);
    const credentials = await addStudent(page, 'Hania');

    const studentContext = await browser.newContext();
    const student = await studentContext.newPage();
    await firstStudentLogin(student, credentials.login, credentials.password);
    await expect(student.getByRole('heading', { name: teamName })).toBeVisible();

    // Organizator aktywuje nową edycję – poprzednia trafia do archiwum.
    const current = await organizer.createActive('Bieżąca');
    expect((await organizer.get(previous.id)).status).toBe('FINISHED');

    // Nauczyciel nadal jest zalogowany, ale widzi tylko bieżącą edycję.
    await page.goto('/dashboard/teams');
    await expect(page).toHaveURL(/\/dashboard\/teams$/);
    await expect(
      page.getByRole('heading', { name: 'Nie masz jeszcze żadnych drużyn' }),
    ).toBeVisible();

    // W nowej edycji można zgłosić drużynę o tej samej nazwie.
    await createTeam(page, teamName);
    await expect(page.getByText('0 / 4 uczniów')).toBeVisible();

    // Uczeń też zostaje zalogowany i ma „czysty” profil.
    await student.reload();
    await expect(student).toHaveURL(/\/student\/dashboard$/);
    await expect(
      student.getByText('Nie jesteś aktualnie przypisany do żadnej drużyny.'),
    ).toBeVisible();
    await expect(student.getByText(`Hania (${credentials.login})`)).toBeVisible();
    await studentContext.close();

    // Administrator widzi obie drużyny – archiwalna nie została usunięta.
    const admin = await browser.newPage();
    await openAdminTeams(admin, teamName);
    await expect(teamRow(admin, `${previous.name} (archiwum)`)).toHaveCount(1);
    await expect(
      teamRow(admin, current.name).filter({ hasNotText: 'archiwum' }),
    ).toHaveCount(1);

    // Filtr edycji pokazuje tylko drużyny wybranej edycji.
    const editionFilter = admin.getByLabel('Edycja konkursu');
    await expect(
      editionFilter.locator(`option[value="${previous.id}"]`),
    ).toHaveText(new RegExp(`^${previous.name} – archiwum \\(\\d+\\)$`));
    await editionFilter.selectOption(previous.id);
    await expect(teamRow(admin, `${previous.name} (archiwum)`)).toHaveCount(1);
    await expect(teamRow(admin, current.name)).toHaveCount(0);
    await expect(teamRow(admin, `${previous.name} (archiwum)`)).toContainText(
      CATEGORY,
    );
    await admin.close();
  });

  test('drużyna zgłoszona bez aktywnej edycji dołącza do najbliższej aktywowanej', async ({
    browser,
    page,
    request,
  }) => {
    const organizer = await OrganizerApi.login(request);
    const teamName = `Bez edycji ${suffix}`;

    // Kończymy bieżącą edycję – nie ma żadnej aktywnej.
    let active: Edition = await organizer.createActive('Kończona');
    active = await organizer.finish(active.id);
    expect(active.status).toBe('FINISHED');

    const teacherEmail = uniqueEmail('bez-edycji');
    await createTeacher({ email: teacherEmail });
    await loginTeacher(page, teacherEmail, TEACHER_PASSWORD);
    await expectTeacherDashboard(page);
    await createTeam(page, teamName);

    const admin = await browser.newPage();
    await openAdminTeams(admin, teamName);
    await expect(teamRow(admin, 'Bez edycji').filter({ hasText: teamName })).toHaveCount(1);

    // Aktywacja nowej edycji przypina do niej zgłoszoną drużynę.
    const next = await organizer.createActive('Następna');
    await admin.reload();
    await admin.getByLabel('Wyszukaj').fill(teamName);
    await expect(teamRow(admin, next.name).filter({ hasText: teamName })).toHaveCount(1);
    await admin.close();

    // Nauczyciel dalej widzi swoją drużynę.
    await page.goto('/dashboard/teams');
    await expect(page.getByRole('heading', { name: teamName })).toBeVisible();
  });
});
