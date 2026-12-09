import { expect, type Page } from '@playwright/test';

/** Logowanie nauczyciela/administratora przez formularz na /login. */
export async function loginTeacher(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Adres e-mail').fill(email);
  await page.getByLabel('Hasło').fill(password);
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
}

/** Logowanie ucznia przez formularz na /student/login. */
export async function loginStudent(page: Page, login: string, password: string) {
  await page.goto('/student/login');
  await page.getByLabel('Login').fill(login);
  await page.getByLabel('Hasło').fill(password);
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
}

export async function expectTeacherDashboard(page: Page) {
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByRole('heading', { name: 'Panel nauczyciela' }),
  ).toBeVisible();
}

/**
 * Komunikat błędu na stronie. Pomija ogłaszacz zmian trasy Next.js,
 * który też ma role="alert".
 */
export function alertOf(page: Page) {
  return page.locator('[role="alert"]:not(#__next-route-announcer__)');
}
