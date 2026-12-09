import { expect, test, type Page } from '@playwright/test';
import { TEACHER_PASSWORD, createTeacher, uniqueEmail } from './support/db';
import { alertOf, expectTeacherDashboard, loginStudent, loginTeacher } from './support/auth';

const CATEGORY = 'Szkoła podstawowa, klasy 6–8';

async function createTeam(page: Page, name: string) {
  await page.goto('/dashboard/teams/new');
  await page.getByLabel('Nazwa drużyny').fill(name);
  await page.getByLabel('Kategoria wiekowa').selectOption({ label: CATEGORY });
  await page.getByRole('button', { name: 'Utwórz drużynę' }).click();
  await expect(page).toHaveURL(/\/dashboard\/teams\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

/** Dodaje ucznia i zwraca dane logowania pokazane nauczycielowi. */
async function addStudent(page: Page, firstName: string) {
  await page.getByLabel('Imię ucznia').fill(firstName);
  await page.getByRole('button', { name: 'Dodaj ucznia' }).click();
  const credentials = page.getByRole('status').filter({
    hasText: 'Dane logowania nowego ucznia',
  });
  await expect(credentials).toBeVisible();
  const text = (await credentials.textContent()) ?? '';
  const login = text.match(/Login:\s*(\S+?)Hasło/)?.[1];
  const password = text.match(/Hasło jednorazowe:\s*(\S+?)Zapisz/)?.[1];
  if (!login || !password) throw new Error(`Brak danych logowania: ${text}`);
  return { login, password };
}

test.describe('Drużyny nauczyciela i konto ucznia', () => {
  let teacherEmail: string;

  test.beforeEach(async ({ page }) => {
    teacherEmail = uniqueEmail('druzyny');
    await createTeacher({ email: teacherEmail });
    await loginTeacher(page, teacherEmail, TEACHER_PASSWORD);
    await expectTeacherDashboard(page);
  });

  test('nauczyciel zakłada drużynę i widzi ją na liście', async ({ page }) => {
    await page.getByRole('link', { name: '+ Utwórz drużynę' }).click();
    await expect(page).toHaveURL(/\/dashboard\/teams\/new$/);

    // Bez nazwy i kategorii nie da się wysłać formularza.
    await expect(page.getByRole('button', { name: 'Utwórz drużynę' })).toBeDisabled();

    await createTeam(page, 'Pitagorejczycy');
    await expect(page.getByRole('main').locator('p', { hasText: CATEGORY })).toBeVisible();
    await expect(page.getByText('0 / 4 uczniów')).toBeVisible();
    await expect(
      page.getByText('Drużyna nie osiągnęła jeszcze minimalnej liczby uczniów.'),
    ).toBeVisible();

    await page.getByRole('link', { name: 'Moje drużyny' }).click();
    await expect(page).toHaveURL(/\/dashboard\/teams$/);
    await expect(page.getByRole('heading', { name: 'Pitagorejczycy' })).toBeVisible();
  });

  test('nauczyciel zmienia nazwę drużyny', async ({ page }) => {
    await createTeam(page, 'Euklidesi');

    await page.getByRole('button', { name: 'Zmień nazwę drużyny' }).click();
    const input = page.getByRole('textbox', { name: 'Nazwa drużyny' });
    await input.fill('Euklidesi 2');
    await input.press('Enter');

    await expect(page.getByRole('heading', { name: 'Euklidesi 2' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Euklidesi 2' })).toBeVisible();
  });

  test('limit uczniów i usuwanie ucznia', async ({ page }) => {
    await createTeam(page, 'Limit');
    for (const name of ['Ala', 'Ola', 'Ela', 'Ula']) {
      await addStudent(page, name);
    }
    await expect(page.getByText('4 / 4 uczniów')).toBeVisible();
    await expect(page.getByText('Osiągnięto maksymalną liczbę uczniów.')).toBeVisible();
    await expect(page.getByLabel('Imię ucznia')).toHaveCount(0);

    page.once('dialog', (dialog) => void dialog.accept());
    await page
      .locator('div', { has: page.getByText('Ula', { exact: true }) })
      .getByRole('button', { name: 'Usuń ucznia' })
      .last()
      .click();
    await expect(page.getByText('3 / 4 uczniów')).toBeVisible();
    await expect(page.getByLabel('Imię ucznia')).toBeVisible();
  });

  test('nauczyciel usuwa drużynę', async ({ page }) => {
    await createTeam(page, 'Do usunięcia');

    page.once('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Usuń drużynę' }).click();
    await expect(page).toHaveURL(/\/dashboard\/teams$/);
    await expect(page.getByRole('heading', { name: 'Moje drużyny' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Do usunięcia' })).toHaveCount(0);
  });

  test('uczeń loguje się hasłem jednorazowym, ustawia własne i widzi drużynę', async ({
    page,
    browser,
  }) => {
    await createTeam(page, 'Algorytmicy');
    const { login, password } = await addStudent(page, 'Kuba');
    await addStudent(page, 'Basia');

    // Uczeń w osobnej przeglądarce (osobne ciasteczka).
    const studentContext = await browser.newContext();
    const student = await studentContext.newPage();
    const newPassword = 'MojeHaslo2026!';

    await loginStudent(student, login, 'ZleHaslo2026!');
    await expect(alertOf(student)).toBeVisible();

    await loginStudent(student, login, password);
    await expect(student).toHaveURL(/\/student\/set-password$/);
    await expect(student.getByRole('heading', { name: 'Ustaw nowe hasło' })).toBeVisible();

    // Bez zmiany hasła jednorazowego panel ucznia jest niedostępny.
    await student.goto('/student/dashboard');
    await expect(student).toHaveURL(/\/student\/set-password$/);

    await student.getByLabel('Hasło jednorazowe').fill(password);
    await student.getByLabel('Nowe hasło', { exact: true }).fill('slabehaslo');
    await student.getByLabel('Powtórz nowe hasło').fill('slabehaslo');
    await student.getByRole('button', { name: 'Zapisz nowe hasło' }).click();
    await expect(alertOf(student)).toContainText('Nowe hasło musi mieć 8–128 znaków');

    await student.getByLabel('Nowe hasło', { exact: true }).fill(newPassword);
    await student.getByLabel('Powtórz nowe hasło').fill(newPassword);
    await student.getByRole('button', { name: 'Zapisz nowe hasło' }).click();
    await expect(student).toHaveURL(/\/student\/login$/);

    // Stare hasło jednorazowe przestało działać.
    await loginStudent(student, login, password);
    await expect(alertOf(student)).toBeVisible();

    await loginStudent(student, login, newPassword);
    await expect(student).toHaveURL(/\/student\/dashboard$/);
    await expect(student.getByRole('heading', { name: 'Algorytmicy' })).toBeVisible();
    await expect(student.getByText(CATEGORY)).toBeVisible();
    await expect(student.getByText(`Kuba (${login})`)).toBeVisible();
    await expect(student.getByText('Basia', { exact: true })).toBeVisible();

    await student.getByRole('button', { name: 'Wyloguj' }).click();
    await expect(student).toHaveURL(/\/student\/login$/);
    await student.goto('/student/dashboard');
    await expect(student).toHaveURL(/\/student\/login$/);

    await studentContext.close();
  });
});
