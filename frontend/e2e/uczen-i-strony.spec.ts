import { expect, test } from '@playwright/test';
import {
  STUDENT_PASSWORD,
  createTeacher,
  createTeamWithStudents,
  issuePasswordResetToken,
  uniqueEmail,
} from './support/db';
import { alertOf, loginStudent } from './support/auth';

async function seedStudent(tag: string) {
  const teacherEmail = uniqueEmail(`uczen-${tag}`);
  await createTeacher({ email: teacherEmail });
  const { logins } = await createTeamWithStudents({
    teacherEmail,
    teamName: `Drużyna ${tag}`,
    students: ['Marta', 'Piotr'],
  });
  return { login: logins[0], teamName: `Drużyna ${tag}` };
}

test.describe('Konto ucznia', () => {
  test('uczeń zmienia hasło z panelu i loguje się nowym', async ({ page }) => {
    const { login, teamName } = await seedStudent('zmiana');
    const newPassword = 'ZmienioneHaslo2026!';

    await loginStudent(page, login, STUDENT_PASSWORD);
    await expect(page).toHaveURL(/\/student\/dashboard$/);
    await expect(page.getByRole('heading', { name: teamName })).toBeVisible();
    await expect(page.getByText('Piotr', { exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'Zmień hasło' }).click();
    await expect(page).toHaveURL(/\/student\/change-password$/);
    await expect(page.getByRole('heading', { name: 'Zmień hasło' })).toBeVisible();

    // Walidacja po stronie formularza.
    await page.getByLabel('Aktualne hasło').fill(STUDENT_PASSWORD);
    await page.getByLabel('Nowe hasło', { exact: true }).fill(newPassword);
    await page.getByLabel('Powtórz nowe hasło').fill(`${newPassword}x`);
    await page.getByRole('button', { name: 'Zapisz nowe hasło' }).click();
    await expect(alertOf(page)).toHaveText('Hasła muszą być identyczne.');

    await page.getByLabel('Nowe hasło', { exact: true }).fill(STUDENT_PASSWORD);
    await page.getByLabel('Powtórz nowe hasło').fill(STUDENT_PASSWORD);
    await page.getByRole('button', { name: 'Zapisz nowe hasło' }).click();
    await expect(alertOf(page)).toHaveText('Nowe hasło musi różnić się od poprzedniego.');

    // Złe aktualne hasło odrzuca backend.
    await page.getByLabel('Aktualne hasło').fill('ZleHaslo2026!');
    await page.getByLabel('Nowe hasło', { exact: true }).fill(newPassword);
    await page.getByLabel('Powtórz nowe hasło').fill(newPassword);
    await page.getByRole('button', { name: 'Zapisz nowe hasło' }).click();
    await expect(alertOf(page)).toBeVisible();
    await expect(page).toHaveURL(/\/student\/change-password$/);

    await page.getByLabel('Aktualne hasło').fill(STUDENT_PASSWORD);
    await page.getByRole('button', { name: 'Zapisz nowe hasło' }).click();
    await expect(page).toHaveURL(/\/student\/login$/);

    await loginStudent(page, login, STUDENT_PASSWORD);
    await expect(alertOf(page)).toBeVisible();
    await loginStudent(page, login, newPassword);
    await expect(page).toHaveURL(/\/student\/dashboard$/);
  });

  test('reset hasła ucznia: prośba ucznia, nowe hasło jednorazowe od nauczyciela', async ({
    page,
  }) => {
    const { login } = await seedStudent('reset');
    const oneTimePassword = 'Jednorazowe2026';
    const ownPassword = 'WlasneHaslo2026!';

    await page.goto('/student/login');
    await page.getByRole('link', { name: 'Nie pamiętam hasła' }).click();
    await expect(page).toHaveURL(/\/student\/reset-password$/);
    await page.getByRole('textbox', { name: 'Login' }).fill(login);
    await page.getByRole('button', { name: 'Wyślij link' }).click();
    await expect(page.getByRole('status')).toBeVisible();

    // Link z e-maila otwiera nauczyciel-opiekun.
    const token = await issuePasswordResetToken(login);
    await page.goto(`/reset-hasla?token=${token}`);
    await expect(
      page.getByRole('heading', { name: 'Nowe hasło dla ucznia Marta' }),
    ).toBeVisible();
    await expect(page.getByText(login)).toBeVisible();
    await page.getByLabel('Nowe hasło', { exact: true }).fill(oneTimePassword);
    await page.getByLabel('Powtórz nowe hasło').fill(oneTimePassword);
    await page.getByRole('button', { name: 'Zapisz nowe hasło' }).click();
    await expect(page.getByRole('status')).toBeVisible();

    // Link jest jednorazowy.
    await page.goto(`/reset-hasla?token=${token}`);
    await expect(alertOf(page)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Poproś o nowy link' })).toBeVisible();

    // Uczeń loguje się hasłem jednorazowym i musi ustawić własne.
    await loginStudent(page, login, STUDENT_PASSWORD);
    await expect(alertOf(page)).toBeVisible();
    await loginStudent(page, login, oneTimePassword);
    await expect(page).toHaveURL(/\/student\/set-password$/);
    await page.getByLabel('Hasło jednorazowe').fill(oneTimePassword);
    await page.getByLabel('Nowe hasło', { exact: true }).fill(ownPassword);
    await page.getByLabel('Powtórz nowe hasło').fill(ownPassword);
    await page.getByRole('button', { name: 'Zapisz nowe hasło' }).click();
    await expect(page).toHaveURL(/\/student\/login$/);
    await loginStudent(page, login, ownPassword);
    await expect(page).toHaveURL(/\/student\/dashboard$/);
  });

  test('niepoprawny link resetu hasła', async ({ page }) => {
    await page.goto('/reset-hasla?token=niepoprawny-token');
    await expect(alertOf(page)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Poproś o nowy link' })).toBeVisible();
  });
});

test.describe('Strony informacyjne', () => {
  test('klauzula RODO otwiera się z formularza rejestracji', async ({ page }) => {
    await page.goto('/register');
    const [rodo] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('link', { name: /przetwarzania danych osobowych/ }).click(),
    ]);
    await expect(rodo).toHaveURL(/\/rodo$/);
    await expect(
      rodo.getByRole('heading', {
        name: 'Informacja o przetwarzaniu danych osobowych (RODO)',
      }),
    ).toBeVisible();
  });
});
