import { expect, test } from '@playwright/test';
import { alertOf } from './support/auth';

test.describe('Strony wymagające zalogowania', () => {
  test('strona główna prowadzi do logowania nauczyciela', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole('heading', { name: 'Logowanie nauczyciela' }),
    ).toBeVisible();
  });

  for (const path of ['/dashboard', '/dashboard/teams', '/dashboard/teams/new', '/admin']) {
    test(`${path} bez sesji przekierowuje na /login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
    });
  }

  test('/student/dashboard bez sesji przekierowuje na logowanie ucznia', async ({
    page,
  }) => {
    await page.goto('/student/dashboard');
    await expect(page).toHaveURL(/\/student\/login$/);
  });

  test('komunikat o dezaktywacji konta na stronie logowania', async ({ page }) => {
    await page.goto('/login?reason=deactivated');
    await expect(alertOf(page)).toContainText(
      'Konto zostało dezaktywowane przez administratora.',
    );
  });

  test('nawigacja między logowaniem, rejestracją i strefą ucznia', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('link', { name: 'Zarejestruj się' }).click();
    await expect(page).toHaveURL(/\/register$/);
    await page.getByRole('link', { name: 'Zaloguj się' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByRole('link', { name: 'Zaloguj się jako uczeń' }).click();
    await expect(page).toHaveURL(/\/student\/login$/);
    await expect(page.getByRole('heading', { name: 'Logowanie ucznia' })).toBeVisible();
  });
});
