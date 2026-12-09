import { expect, test } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  TEACHER_PASSWORD,
  createTeacher,
  issuePasswordResetToken,
  uniqueEmail,
} from './support/db';
import { alertOf, expectTeacherDashboard, loginTeacher } from './support/auth';

test.describe('Logowanie nauczyciela i administratora', () => {
  test('walidacja formularza logowania', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Zaloguj się' }).click();
    await expect(alertOf(page)).toHaveText('Wypełnij wszystkie pola.');

    await page.getByLabel('Adres e-mail').fill('to-nie-email');
    await page.getByLabel('Hasło').fill('cokolwiek');
    await page.getByRole('button', { name: 'Zaloguj się' }).click();
    await expect(alertOf(page)).toHaveText('Podaj poprawny adres e-mail.');
  });

  test('ponowne wysłanie linku aktywacyjnego', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Wyślij ponownie link weryfikacyjny' }).click();
    await expect(alertOf(page)).toHaveText('Najpierw podaj poprawny adres e-mail.');

    await page.getByLabel('Adres e-mail').fill(uniqueEmail('ponowny-link'));
    await page.getByRole('button', { name: 'Wyślij ponownie link weryfikacyjny' }).click();
    await expect(page.getByRole('status')).toContainText('nowy link aktywacyjny');
  });

  test('błędne hasło nie loguje', async ({ page }) => {
    const email = uniqueEmail('zle-haslo');
    await createTeacher({ email });

    await loginTeacher(page, email, 'ZleHaslo2026!');
    await expect(alertOf(page)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('nauczyciel loguje się, widzi swój panel i wylogowuje', async ({ page }) => {
    const email = uniqueEmail('nauczyciel');
    await createTeacher({ email, firstName: 'Ewa', lastName: 'Lis' });

    // Wielkość liter w adresie nie ma znaczenia.
    await loginTeacher(page, email.toUpperCase(), TEACHER_PASSWORD);
    await expectTeacherDashboard(page);
    await expect(page.getByText(email)).toBeVisible();
    await expect(page.getByText('Ewa Lis').first()).toBeVisible();

    await page.getByRole('button', { name: 'Wyloguj' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Po wylogowaniu panel nie jest dostępny.
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('administrator trafia do panelu administratora', async ({ page }) => {
    await loginTeacher(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(
      page.getByRole('heading', { name: 'Panel administratora' }),
    ).toBeVisible();
    await expect(
      page.getByRole('tablist', { name: 'Widoki uczestników' }),
    ).toBeVisible();

    // Panel nauczyciela przekierowuje administratora z powrotem.
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/admin$/);
  });

  test('nauczyciel nie wejdzie do panelu administratora', async ({ page }) => {
    const email = uniqueEmail('bez-admina');
    await createTeacher({ email });
    await loginTeacher(page, email, TEACHER_PASSWORD);
    await expectTeacherDashboard(page);

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('reset hasła nauczyciela przez link z e-maila', async ({ page }) => {
    const email = uniqueEmail('reset');
    const newPassword = 'NoweHaslo2026!';
    await createTeacher({ email });

    await page.goto('/login');
    await page.getByRole('link', { name: 'Nie pamiętasz hasła?' }).click();
    await expect(page).toHaveURL(/\/nie-pamietam-hasla$/);
    // Next.js trzyma poprzednią stronę w ukrytym drzewie, stąd getByRole.
    await page.getByRole('textbox', { name: 'Adres e-mail' }).fill(email);
    await page.getByRole('button', { name: 'Wyślij link' }).click();
    await expect(page.getByRole('status')).toBeVisible();

    const token = await issuePasswordResetToken(email);
    await page.goto(`/reset-hasla?token=${token}`);
    await page.getByLabel('Nowe hasło', { exact: true }).fill(newPassword);
    await page.getByLabel('Powtórz nowe hasło').fill(newPassword);
    await page.getByRole('button', { name: 'Zapisz nowe hasło' }).click();
    await expect(page.getByRole('status')).toBeVisible();

    await loginTeacher(page, email, TEACHER_PASSWORD);
    await expect(alertOf(page)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);

    await loginTeacher(page, email, newPassword);
    await expectTeacherDashboard(page);
  });
});
