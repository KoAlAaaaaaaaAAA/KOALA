// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import './navigation-mock';
import RegisterPage from '@/app/register/page';
import { jsonResponse, mockFetch } from '../helpers';

async function fill(values: Partial<Record<string, string>>, accept = true) {
  const user = userEvent.setup();
  for (const [id, value] of Object.entries(values)) {
    if (value) await user.type(document.getElementById(id)!, value);
  }
  if (accept) await user.click(document.getElementById('acceptTerms')!);
  await user.click(screen.getByRole('button', { name: 'Zarejestruj się' }));
}

const valid = {
  firstName: ' Anna ',
  lastName: 'Nowak',
  email: 'Anna.Nowak@Example.com',
  schoolName: 'SP 1',
  schoolCity: 'Poznań',
  password: 'Koala2026!',
  confirmPassword: 'Koala2026!',
};

describe('Formularz rejestracji nauczyciela', () => {
  it('pokazuje wszystkie błędy pustego formularza i nic nie wysyła', async () => {
    const fetch = mockFetch();
    render(<RegisterPage />);
    await fill({}, false);
    for (const text of [
      'Imię jest wymagane.',
      'Nazwisko jest wymagane.',
      'Podaj poprawny adres e-mail.',
      'Nazwa szkoły jest wymagana.',
      'Miejscowość szkoły jest wymagana.',
      'Musisz zaakceptować regulamin i informacje RODO.',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['za krótkie', 'Ko1a'],
    ['bez cyfry', 'KoalaKoala'],
    ['bez wielkiej litery', 'koala2026!'],
    ['bez małej litery', 'KOALA2026!'],
  ])('odrzuca hasło %s', async (_name, password) => {
    mockFetch();
    render(<RegisterPage />);
    await fill({ ...valid, password, confirmPassword: password });
    expect(screen.getByText(/Hasło musi mieć 8–128 znaków/)).toBeInTheDocument();
  });

  it('odrzuca różne hasła', async () => {
    mockFetch();
    render(<RegisterPage />);
    await fill({ ...valid, confirmPassword: 'Inne2026!' });
    expect(screen.getByText('Hasła muszą być identyczne.')).toBeInTheDocument();
  });

  it('wysyła przycięte dane z e-mailem małymi literami i pokazuje sukces', async () => {
    const fetch = mockFetch(jsonResponse({ id: 'u1' }, 201));
    render(<RegisterPage />);
    await fill(valid);
    expect(await screen.findByText('Konto zostało utworzone!')).toBeInTheDocument();
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({
      firstName: 'Anna',
      lastName: 'Nowak',
      email: 'anna.nowak@example.com',
      password: 'Koala2026!',
      schoolName: 'SP 1',
      schoolCity: 'Poznań',
      acceptTerms: true,
    });
  });

  it('pokazuje błąd z serwera (np. zajęty e-mail)', async () => {
    mockFetch(jsonResponse({ message: 'Konto z tym adresem już istnieje.' }, 409));
    render(<RegisterPage />);
    await fill(valid);
    expect(await screen.findByText('Konto z tym adresem już istnieje.')).toBeInTheDocument();
    expect(screen.queryByText('Konto zostało utworzone!')).not.toBeInTheDocument();
  });
});
