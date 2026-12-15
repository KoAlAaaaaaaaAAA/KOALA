import { expect, test } from '@playwright/test';
import { expectTeacherDashboard, loginTeacher } from './support/auth';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  ORGANIZER_EMAIL,
  ORGANIZER_PASSWORD,
  TEACHER_PASSWORD,
  createTeacher,
  createUserWithRoles,
  uniqueEmail,
} from './support/db';

/**
 * Testy E2E zarządzania użytkownikami, rolami i ochrony tras (KOALA-147, KOALA-152).
 * Wymagają działającego systemu (`docker compose up -d --build`).
 */
test.describe('Zarządzanie użytkownikami i rolami (KOALA-147)', () => {
  test('administrator wyszukuje, filtruje i zmienia role użytkownika oraz ma zablokowane odebranie sobie roli Administrator', async ({
    page,
  }) => {
    const email = uniqueEmail('roles-edit');
    await createTeacher({
      email,
      firstName: 'Karolina',
      lastName: 'Rola',
    });

    await loginTeacher(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await expect(page).toHaveURL(/\/admin$/);

    await page
      .getByRole('tab', { name: /Zarządzanie użytkownikami/ })
      .click();

    await page.getByLabel('Wyszukaj').fill(email);
    const rows = page.locator('tbody > tr');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Karolina Rola');
    await expect(rows.first()).toContainText('Nauczyciel');
    await expect(rows.first()).toContainText('Aktywne');

    // Filtrowanie po roli i statusie
    await page.getByLabel('Rola użytkownika').selectOption('TEACHER');
    await page.getByLabel('Status konta użytkownika').selectOption('ACTIVE');
    await expect(rows).toHaveCount(1);

    await page.getByLabel('Rola użytkownika').selectOption('JURY');
    await expect(
      page.getByText('Brak użytkowników spełniających wybrane kryteria.'),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Wyczyść filtry' }).click();
    await page.getByLabel('Wyszukaj').fill(email);
    await expect(rows).toHaveCount(1);

    // Nadanie ról Organizator i Jury
    await rows.first().getByRole('button', { name: 'Edytuj role' }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();

    await modal.getByLabel(/Organizator/).check();
    await modal.getByLabel(/Jury/).check();
    await modal.getByRole('button', { name: 'Zapisz role' }).click();

    await expect(
      page.locator('[role="status"]').filter({ hasText: 'Zaktualizowano role dla' }),
    ).toBeVisible();
    await expect(rows.first()).toContainText('Organizator');
    await expect(rows.first()).toContainText('Jury');
    await expect(rows.first()).toContainText('Nauczyciel');

    // Odebranie roli Jury
    await rows.first().getByRole('button', { name: 'Edytuj role' }).click();
    await modal.getByLabel(/Jury/).uncheck();
    await modal.getByRole('button', { name: 'Zapisz role' }).click();

    await expect(rows.first()).toContainText('Organizator');
    await expect(rows.first()).not.toContainText('Jury');

    // Blokada odebrania sobie własnych uprawnień Administratora
    await page.getByLabel('Wyszukaj').fill(ADMIN_EMAIL);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(ADMIN_EMAIL);
    await rows.first().getByRole('button', { name: 'Edytuj role' }).click();

    await expect(modal).toContainText(
      'nie możesz odebrać sobie roli Administrator',
    );
    await expect(modal.getByLabel(/Administrator/)).toBeDisabled();
    await modal.getByRole('button', { name: 'Anuluj' }).click();
  });

  test('przekierowanie po logowaniu i ochrona tras według roli (Jury, Organizator, Nauczyciel)', async ({
    page,
  }) => {
    const juryEmail = uniqueEmail('jury-rbac');
    await createUserWithRoles({
      email: juryEmail,
      roles: ['JURY'],
      firstName: 'Jan',
      lastName: 'Juror',
    });

    // Jury -> automatyczne przekierowanie na /jury, blokada /admin i /organizer
    await loginTeacher(page, juryEmail, TEACHER_PASSWORD);
    await expect(page).toHaveURL(/\/jury$/);
    await expect(page.getByRole('heading', { name: 'Panel jury' })).toBeVisible();

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/jury$/);

    await page.goto('/organizer');
    await expect(page).toHaveURL(/\/jury$/);

    await page.getByRole('button', { name: 'Wyloguj' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Organizator -> automatyczne przekierowanie na /organizer, blokada /admin
    await loginTeacher(page, ORGANIZER_EMAIL, ORGANIZER_PASSWORD);
    await expect(page).toHaveURL(/\/organizer$/);

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/organizer$/);

    await page.getByRole('button', { name: 'Wyloguj' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Nauczyciel -> przekierowanie na /dashboard, blokada /jury i /admin
    const teacherEmail = uniqueEmail('teacher-rbac');
    await createTeacher({ email: teacherEmail });
    await loginTeacher(page, teacherEmail, TEACHER_PASSWORD);
    await expectTeacherDashboard(page);

    await page.goto('/jury');
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});
