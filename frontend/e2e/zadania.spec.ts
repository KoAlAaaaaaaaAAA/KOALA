import { expect, test } from '@playwright/test';
import { expectTeacherDashboard, loginTeacher } from './support/auth';
import {
  ORGANIZER_EMAIL,
  ORGANIZER_PASSWORD,
  TEACHER_PASSWORD,
  createTeacher,
  uniqueEmail,
} from './support/db';
import { OrganizerApi } from './support/editions';

/**
 * Testy E2E modułu „Baza zadań” (KOALA-18: KOALA-101, KOALA-102).
 * Wymagają działającego systemu (`docker compose up -d --build`).
 */
test.describe('Baza zadań (KOALA-18)', () => {
  test('organizator tworzy, podgląda, edytuje i usuwa zadanie konkursowe', async ({
    page,
    request,
  }) => {
    const organizer = await OrganizerApi.login(request);
    const draftEdition = await organizer.create('Zadania');
    const suffix = Date.now().toString(36);
    const initialTitle = `Zadanie E2E ${suffix}`;
    const updatedTitle = `Zadanie E2E po edycji ${suffix}`;

    await loginTeacher(page, ORGANIZER_EMAIL, ORGANIZER_PASSWORD);
    await page.getByRole('link', { name: 'Baza zadań' }).click();
    await expect(page).toHaveURL(/\/organizer\/tasks$/);

    // Przejście do edytora nowego zadania
    await page.getByRole('link', { name: '+ Nowe zadanie' }).click();
    await expect(page).toHaveURL(/\/organizer\/tasks\/new$/);

    await page.getByLabel('Edycja konkursu').selectOption(draftEdition.id);
    await page.locator('form').getByLabel('Typ zadania').selectOption('SHORT_ANSWER');
    await page.getByLabel('Maksymalna liczba punktów').fill('15');
    await page.getByLabel('Tytuł zadania').fill(initialTitle);
    await page
      .getByLabel('Treść polecenia')
      .fill('Oblicz sumę pierwszych pięciu liczb pierwszych.');
    await page.getByLabel(/Klucz odpowiedzi/).fill('28');

    await page.getByRole('button', { name: 'Utwórz zadanie' }).click();

    // Podgląd nowo utworzonego zadania
    await expect(page).toHaveURL(/\/organizer\/tasks\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { name: initialTitle })).toBeVisible();
    await expect(page.getByText('28', { exact: true })).toBeVisible();
    await expect(page.getByText('15 pkt')).toBeVisible();

    // Edycja zadania
    await page.getByRole('link', { name: 'Edytuj zadanie' }).click();
    await expect(page).toHaveURL(/\/organizer\/tasks\/[0-9a-f-]+\/edit$/);

    await page.getByLabel('Tytuł zadania').fill(updatedTitle);
    await page.getByLabel('Maksymalna liczba punktów').fill('20');
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click();

    await expect(page).toHaveURL(/\/organizer\/tasks\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { name: updatedTitle })).toBeVisible();
    await expect(page.getByText('20 pkt')).toBeVisible();

    // Powrót na listę, filtrowanie i usunięcie
    await page.getByRole('link', { name: '← Baza zadań' }).click();
    await expect(page).toHaveURL(/\/organizer\/tasks$/);

    await page.getByLabel('Szukaj').fill(updatedTitle);
    const taskCard = page.locator('article').filter({ hasText: updatedTitle });
    await expect(taskCard).toBeVisible();

    await taskCard.getByRole('button', { name: 'Usuń' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Usuń zadanie' })
      .click();

    await expect(page.getByText(`Zadanie „${updatedTitle}” zostało usunięte.`)).toBeVisible();
    await expect(taskCard).toHaveCount(0);
  });

  test('nauczyciel nie ma dostępu do panelu bazy zadań', async ({ page }) => {
    const teacherEmail = uniqueEmail('tasks-guard');
    await createTeacher({ email: teacherEmail });

    await loginTeacher(page, teacherEmail, TEACHER_PASSWORD);
    await expectTeacherDashboard(page);
    await page.goto('/organizer/tasks');
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});
