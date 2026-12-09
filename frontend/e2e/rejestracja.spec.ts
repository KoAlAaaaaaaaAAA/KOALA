import { expect, test } from '@playwright/test';
import { issueVerificationToken, uniqueEmail } from './support/db';
import { alertOf, expectTeacherDashboard, loginTeacher } from './support/auth';

const PASSWORD = 'Rejestracja2026!';

test.describe('Rejestracja nauczyciela', () => {
  test('pokazuje błędy walidacji pustego formularza', async ({ page }) => {
    await page.goto('/register');
    await page.getByRole('button', { name: 'Zarejestruj się' }).click();

    await expect(page.getByText('Imię jest wymagane.')).toBeVisible();
    await expect(page.getByText('Nazwisko jest wymagane.')).toBeVisible();
    await expect(page.getByText('Podaj poprawny adres e-mail.')).toBeVisible();
    await expect(page.getByText('Nazwa szkoły jest wymagana.')).toBeVisible();
    await expect(
      page.getByText('Musisz zaakceptować regulamin i informacje RODO.'),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/register$/);
  });

  test('odrzuca różne hasła w polach hasła', async ({ page }) => {
    await page.goto('/register');
    await page.locator('#password').fill(PASSWORD);
    await page.locator('#confirmPassword').fill(`${PASSWORD}x`);
    await page.getByRole('button', { name: 'Zarejestruj się' }).click();

    await expect(page.getByText('Hasła muszą być identyczne.')).toBeVisible();
  });

  test('rejestracja → logowanie bez aktywacji → link aktywacyjny → panel', async ({
    page,
  }) => {
    const email = uniqueEmail('rejestracja');

    await page.goto('/register');
    await page.locator('#firstName').fill('Zofia');
    await page.locator('#lastName').fill('Kowalska');
    await page.locator('#email').fill(email);
    await page.locator('#schoolName').fill('V Liceum Ogólnokształcące');
    await page.locator('#schoolCity').fill('Poznań');
    await page.locator('#password').fill(PASSWORD);
    await page.locator('#confirmPassword').fill(PASSWORD);
    await page.locator('#acceptTerms').check();
    await page.getByRole('button', { name: 'Zarejestruj się' }).click();

    await expect(page.getByText('Konto zostało utworzone!')).toBeVisible();

    // Konto nieaktywne, dopóki nauczyciel nie kliknie linku z e-maila.
    await loginTeacher(page, email, PASSWORD);
    await expect(alertOf(page)).toHaveText(
      'Konto nie jest aktywne. Potwierdź adres e-mail.',
    );

    const token = await issueVerificationToken(email);
    await page.goto(`/weryfikacja-email?token=${token}`);
    await expect(
      page.getByText('Adres e-mail został potwierdzony!'),
    ).toBeVisible();

    await loginTeacher(page, email, PASSWORD);
    await expectTeacherDashboard(page);
    await expect(page.getByText('Zofia Kowalska').first()).toBeVisible();
  });

  test('ponowna rejestracja na zajęty adres pokazuje błąd', async ({ page }) => {
    const email = uniqueEmail('zajety');
    const fill = async () => {
      await page.goto('/register');
      await page.locator('#firstName').fill('Jan');
      await page.locator('#lastName').fill('Nowak');
      await page.locator('#email').fill(email);
      await page.locator('#schoolName').fill('SP nr 2');
      await page.locator('#schoolCity').fill('Gniezno');
      await page.locator('#password').fill(PASSWORD);
      await page.locator('#confirmPassword').fill(PASSWORD);
      await page.locator('#acceptTerms').check();
      await page.getByRole('button', { name: 'Zarejestruj się' }).click();
    };

    await fill();
    await expect(page.getByText('Konto zostało utworzone!')).toBeVisible();

    await fill();
    await expect(page.locator('.alert.error')).toBeVisible();
    await expect(page.getByText('Konto zostało utworzone!')).toHaveCount(0);
  });

  test('niepoprawny link aktywacyjny pokazuje błąd', async ({ page }) => {
    await page.goto('/weryfikacja-email?token=niepoprawny-token');
    await expect(
      page.getByText('Nie udało się zweryfikować adresu e-mail.'),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Przejdź do logowania' }),
    ).toBeVisible();
  });
});
