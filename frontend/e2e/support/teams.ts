import { expect, type Page } from '@playwright/test';

export const CATEGORY = 'Szkoła podstawowa, klasy 6–8';

/** Zakłada drużynę formularzem nauczyciela i czeka na stronę drużyny. */
export async function createTeam(page: Page, name: string) {
  await page.goto('/dashboard/teams/new');
  await page.getByLabel('Nazwa drużyny').fill(name);
  await page.getByLabel('Kategoria wiekowa').selectOption({ label: CATEGORY });
  await page.getByRole('button', { name: 'Utwórz drużynę' }).click();
  await expect(page).toHaveURL(/\/dashboard\/teams\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

/** Dodaje ucznia i zwraca dane logowania pokazane nauczycielowi. */
export async function addStudent(page: Page, firstName: string) {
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
