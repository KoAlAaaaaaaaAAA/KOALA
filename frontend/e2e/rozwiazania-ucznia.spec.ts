import { expect, test } from '@playwright/test';
import { alertOf, loginStudent } from './support/auth';
import {
  STUDENT_PASSWORD,
  createTaskInActiveEdition,
  createTeacher,
  createTeamWithStudents,
  deleteTasksByIds,
  restoreStageSchedules,
  setupActiveEditionStagesForTasks,
  uniqueEmail,
  type StageScheduleSnapshot,
} from './support/db';

/**
 * Testy E2E modułu „Zadania” ucznia i przesyłania rozwiązań (KOALA-19, KOALA-155).
 * Wymagają działającego systemu (`docker compose up -d --build`).
 */
test.describe('Zadania ucznia i przesyłanie rozwiązań (KOALA-19)', () => {
  test.describe.configure({ mode: 'serial' });

  let stageSnapshot: StageScheduleSnapshot | null = null;
  const createdTaskIds: string[] = [];

  test.beforeAll(async () => {
    stageSnapshot = await setupActiveEditionStagesForTasks();
  });

  test.afterAll(async () => {
    await deleteTasksByIds(createdTaskIds);
    if (stageSnapshot) {
      await restoreStageSchedules(stageSnapshot);
    }
  });

  test('lista odblokowanych zadań, walidacja pliku, wysyłka z wersjonowaniem i blokada po terminie', async ({
    page,
  }) => {
    const tag = Date.now().toString(36);
    const teacherEmail = uniqueEmail('student-tasks');
    await createTeacher({ email: teacherEmail });
    const team = await createTeamWithStudents({
      teacherEmail,
      teamName: `Zadaniowcy ${tag}`,
      students: ['Marek', 'Zosia'],
    });

    const openTitle = `Otwarte zadanie E2E ${tag}`;
    const closedTitle = `Zamknięte zadanie E2E ${tag}`;
    const lockedTitle = `Przyszłe zadanie E2E ${tag}`;
    const otherCatTitle = `Inna kategoria E2E ${tag}`;

    const openId = await createTaskInActiveEdition({
      title: openTitle,
      content: 'Rozwiąż zadanie otwarte i załącz plik PDF.',
      stageKind: 'STAGE_I_SERIES_1',
      categoryIndex: 0,
    });
    const closedId = await createTaskInActiveEdition({
      title: closedTitle,
      content: 'Zadanie z zakończonego etapu.',
      stageKind: 'STAGE_II',
      categoryIndex: 0,
    });
    const lockedId = await createTaskInActiveEdition({
      title: lockedTitle,
      content: 'Zadanie z przyszłego etapu.',
      stageKind: 'STAGE_III',
      categoryIndex: 0,
    });
    const otherCatId = await createTaskInActiveEdition({
      title: otherCatTitle,
      content: 'Zadanie dla innej kategorii wiekowej.',
      stageKind: 'STAGE_I_SERIES_1',
      categoryIndex: 1,
    });
    createdTaskIds.push(openId, closedId, lockedId, otherCatId);

    await loginStudent(page, team.logins[0], STUDENT_PASSWORD);
    await expect(page).toHaveURL(/\/student\/dashboard$/);

    // Przejście z panelu ucznia do modułu „Zadania” (KOALA-154)
    await page.getByRole('link', { name: 'Przejdź do zadań' }).click();
    await expect(page).toHaveURL(/\/student\/tasks$/);
    await expect(
      page.getByRole('heading', { name: 'Zadania konkursowe' }),
    ).toBeVisible();

    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { name: openTitle })).toBeVisible();
    await expect(main.getByRole('heading', { name: closedTitle })).toBeVisible();
    // Zadanie z przyszłego etapu i innej kategorii nie jest widoczne
    await expect(main.getByRole('heading', { name: lockedTitle })).toHaveCount(0);
    await expect(main.getByRole('heading', { name: otherCatTitle })).toHaveCount(0);

    // Filtrowanie po etapie
    await main.getByLabel('Etap konkursu').selectOption('STAGE_I_SERIES_1');
    await expect(main.getByRole('heading', { name: openTitle })).toBeVisible();
    await expect(main.getByRole('heading', { name: closedTitle })).toHaveCount(0);

    // Przejście do formularza zadania otwartego
    const openCard = main.locator('article').filter({ hasText: openTitle });
    await openCard.getByRole('link', { name: 'Prześlij rozwiązanie →' }).click();
    await expect(page).toHaveURL(new RegExp(`/student/tasks/${openId}$`));

    const fileInput = page.getByLabel('Plik z rozwiązaniem');

    // Walidacja nieobsługiwanego typu pliku
    await fileInput.setInputFiles({
      name: 'zly-plik.exe',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('MZ-invalid'),
    });
    await expect(alertOf(page)).toContainText('Nieobsługiwany format pliku');

    // Wysłanie poprawnego pliku PDF (wersja #1)
    await fileInput.setInputFiles({
      name: 'rozwiazanie-v1.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n'),
    });
    await expect(page.getByText('rozwiazanie-v1.pdf')).toBeVisible();
    await page
      .getByLabel(/Komentarz lub odpowiedź dodatkowa/)
      .fill('Pierwsza wersja rozwiązania E2E');
    await page.getByRole('button', { name: 'Wyślij rozwiązanie' }).click();

    await expect(
      page.locator('[role="status"]').filter({ hasText: 'Rozwiązanie zostało zapisane' }),
    ).toBeVisible();
    await expect(page.getByText(/Wersja #1/)).toBeVisible();

    // Wysłanie drugiej wersji pliku (wersjonowanie KOALA-105)
    await fileInput.setInputFiles({
      name: 'rozwiazanie-v2.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n%v2\n%%EOF\n'),
    });
    await page.getByRole('button', { name: 'Wyślij rozwiązanie' }).click();

    await expect(
      page.locator('[role="status"]').filter({ hasText: 'Rozwiązanie zostało zapisane' }),
    ).toBeVisible();
    await expect(page.getByText(/Wersja #2/)).toBeVisible();
    await expect(page.getByText('Zastąpione')).toBeVisible();

    // Weryfikacja blokady po upływie czasu końcowego etapu
    await page.goto(`/student/tasks/${closedId}`);
    await expect(alertOf(page)).toContainText('Czas na przesłanie rozwiązania minął');
    await expect(
      page.getByRole('button', { name: 'Wyślij rozwiązanie' }),
    ).toBeDisabled();
  });
});
