import { expect, test, type Page } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  STUDENT_PASSWORD,
  TEACHER_PASSWORD,
  createTeacher,
  createTeamWithStudents,
  uniqueEmail,
} from './support/db';
import { alertOf, loginStudent, loginTeacher } from './support/auth';

/**
 * Panel administratora (KOALA-15, KOALA-91): zakładki, wyszukiwanie,
 * filtry, szczegóły uczestnika i ręczna dezaktywacja/przywrócenie konta.
 * Każdy test ma własną szkołę i nauczyciela, więc wyszukiwanie po
 * unikalnej nazwie pokazuje tylko jego dane.
 */

async function seedSchool(tag: string) {
  const school = `Szkoła E2E ${tag} ${Date.now().toString(36)}`;
  const teacherEmail = uniqueEmail(`admin-${tag}`);
  await createTeacher({
    email: teacherEmail,
    firstName: 'Irena',
    lastName: `Kowal${tag}`,
    schoolName: school,
    schoolCity: 'Kalisz',
  });
  const full = await createTeamWithStudents({
    teacherEmail,
    teamName: `Pełna ${tag}`,
    students: ['Adam', 'Basia', 'Celina'],
  });
  const small = await createTeamWithStudents({
    teacherEmail,
    teamName: `Mała ${tag}`,
    students: ['Darek'],
  });
  return { school, teacherEmail, teacherName: `Irena Kowal${tag}`, full, small };
}

async function openAdmin(page: Page) {
  await loginTeacher(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Panel administratora' })).toBeVisible();
}

const search = (page: Page, text: string) => page.getByLabel('Wyszukaj').fill(text);
const rows = (page: Page) => page.locator('tbody > tr');
const drawer = (page: Page) => page.getByRole('dialog');

test.describe('Panel administratora', () => {
  test('drużyny: wyszukiwanie, status kompletności, skład i filtry', async ({ page }) => {
    const data = await seedSchool('druzyny');
    await openAdmin(page);
    await expect(page.getByRole('tab', { name: /Drużyny i składy/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await search(page, data.school);
    await expect(rows(page)).toHaveCount(2);
    const full = rows(page).filter({ hasText: 'Pełna druzyny' });
    const small = rows(page).filter({ hasText: 'Mała druzyny' });
    await expect(full).toContainText('3 / 4');
    await expect(full).toContainText('Kompletna');
    await expect(small).toContainText('1 / 4');
    await expect(small).toContainText('Niekompletna');

    // Rozwinięcie wiersza pokazuje skład drużyny.
    await page.getByRole('button', { name: 'Rozwiń skład drużyny Pełna druzyny' }).click();
    for (const login of data.full.logins) {
      await expect(page.getByText(login)).toBeVisible();
    }
    await page.getByRole('button', { name: 'Zwiń skład drużyny Pełna druzyny' }).click();

    // Wyszukiwanie po loginie ucznia znajduje jego drużynę.
    await search(page, data.small.logins[0]);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText('Mała druzyny');

    // Kliknięcie nauczyciela filtruje jego drużyny, chip filtra da się usunąć.
    await search(page, data.school);
    await full.getByRole('button', { name: data.teacherName }).click();
    await expect(drawer(page)).toBeVisible();
    await page.getByRole('button', { name: 'Zamknij panel szczegółów' }).click();
    await expect(drawer(page)).toHaveCount(0);

    // Filtr statusu konta opiekuna.
    await page.locator('#admin-team-status').selectOption('DEACTIVATED');
    await expect(page.getByText('Brak drużyn spełniających wybrane kryteria.')).toBeVisible();
    await page.getByRole('button', { name: 'Wyczyść filtry' }).click();
    await expect(page.getByLabel('Wyszukaj')).toHaveValue('');
  });

  test('nauczyciele i szkoły: wyszukiwanie oraz przejście ze szkoły do nauczycieli', async ({
    page,
  }) => {
    const data = await seedSchool('szkoly');
    await openAdmin(page);

    await page.getByRole('tab', { name: /Nauczyciele i drużyny/ }).click();
    await search(page, data.teacherEmail);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText(data.teacherName);
    await expect(rows(page)).toContainText(data.school);
    await expect(rows(page)).toContainText('Aktywne');

    await page.getByRole('tab', { name: /Szkoły/ }).click();
    await search(page, data.school);
    const school = rows(page).filter({ hasText: data.school });
    await expect(school).toHaveCount(1);
    // Nauczyciele, drużyny, uczniowie.
    await expect(school.locator('td').nth(2)).toHaveText('1');
    await expect(school.locator('td').nth(3)).toHaveText('2');
    await expect(school.locator('td').nth(4)).toHaveText('4');

    await school.getByRole('button', { name: 'Pokaż nauczycieli' }).click();
    await expect(page.getByRole('tab', { name: /Nauczyciele i drużyny/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(rows(page).filter({ hasText: data.teacherName })).toHaveCount(1);
    await page.getByRole('button', { name: 'Usuń filtr szkoły' }).click();
    await expect(page.getByRole('button', { name: 'Usuń filtr szkoły' })).toHaveCount(0);
  });

  test('dezaktywacja i przywrócenie konta nauczyciela', async ({ browser, page }) => {
    const data = await seedSchool('nauczyciel');
    await openAdmin(page);
    await search(page, data.school);
    await rows(page)
      .filter({ hasText: 'Pełna nauczyciel' })
      .getByRole('button', { name: 'Szczegóły', exact: true })
      .click();

    const details = drawer(page);
    await expect(details.getByRole('heading', { name: data.teacherName })).toBeVisible();
    await expect(details).toContainText(data.teacherEmail);
    await expect(details).toContainText('Przypisane drużyny (2)');

    // Nauczyciel jest zalogowany w osobnej przeglądarce.
    const teacherContext = await browser.newContext();
    const teacher = await teacherContext.newPage();
    await loginTeacher(teacher, data.teacherEmail, TEACHER_PASSWORD);
    await expect(teacher).toHaveURL(/\/dashboard$/);

    await details.getByRole('button', { name: 'Dezaktywuj konto' }).click();
    await details.getByRole('button', { name: 'Anuluj' }).click();
    await details.getByRole('button', { name: 'Dezaktywuj konto' }).click();
    await details.getByLabel('Powód dezaktywacji (opcjonalny)').fill('Test E2E');
    await details.getByRole('button', { name: 'Potwierdź dezaktywację' }).click();
    await expect(details.getByText('Konto dezaktywowane')).toBeVisible();
    await expect(details).toContainText('Test E2E');

    // Aktywna sesja przestaje działać, a logowanie jest zablokowane.
    await teacher.goto('/dashboard/teams');
    await expect(teacher).toHaveURL(/\/login\?reason=deactivated$/);
    await expect(alertOf(teacher)).toContainText('Konto zostało dezaktywowane');
    await loginTeacher(teacher, data.teacherEmail, TEACHER_PASSWORD);
    await expect(alertOf(teacher)).toBeVisible();
    await expect(teacher).toHaveURL(/\/login$/);

    await details.getByRole('button', { name: 'Przywróć konto' }).click();
    await expect(details.getByRole('button', { name: 'Dezaktywuj konto' })).toBeVisible();

    await loginTeacher(teacher, data.teacherEmail, TEACHER_PASSWORD);
    await expect(teacher).toHaveURL(/\/dashboard$/);
    await teacherContext.close();
  });

  test('dezaktywacja i przywrócenie konta ucznia', async ({ browser, page }) => {
    const data = await seedSchool('uczen');
    const login = data.full.logins[0];
    await openAdmin(page);
    await search(page, login);
    await page.getByRole('button', { name: 'Rozwiń skład drużyny Pełna uczen' }).click();
    await page
      .getByRole('listitem')
      .filter({ hasText: login })
      .getByRole('button', { name: 'Szczegóły / Moderacja' })
      .click();

    const details = drawer(page);
    await expect(details).toContainText(login);
    await expect(details).toContainText('Drużyna ucznia');

    const studentContext = await browser.newContext();
    const student = await studentContext.newPage();
    await loginStudent(student, login, STUDENT_PASSWORD);
    await expect(student).toHaveURL(/\/student\/dashboard$/);

    await details.getByRole('button', { name: 'Dezaktywuj konto' }).click();
    await details.getByRole('button', { name: 'Potwierdź dezaktywację' }).click();
    await expect(details.getByText('Konto dezaktywowane')).toBeVisible();

    await student.reload();
    await expect(student).toHaveURL(/\/student\/login\?reason=deactivated$/);
    await expect(alertOf(student)).toContainText('Konto zostało dezaktywowane');

    await details.getByRole('button', { name: 'Przywróć konto' }).click();
    await expect(details.getByRole('button', { name: 'Dezaktywuj konto' })).toBeVisible();
    await loginStudent(student, login, STUDENT_PASSWORD);
    await expect(student).toHaveURL(/\/student\/dashboard$/);
    await studentContext.close();
  });

  test('uczeń nie wejdzie do panelu administratora', async ({ page }) => {
    const data = await seedSchool('bez-dostepu');
    await loginStudent(page, data.small.logins[0], STUDENT_PASSWORD);
    await expect(page).toHaveURL(/\/student\/dashboard$/);
    await page.goto('/admin');
    await expect(page).not.toHaveURL(/\/admin$/);
  });
});
