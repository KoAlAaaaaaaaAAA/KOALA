'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import {
  AuthError,
  loginTeacher,
  resendVerificationEmail,
} from '@/lib/auth-client';

const DEACTIVATED_MESSAGE =
  'Konto zostało dezaktywowane przez administratora. Skontaktuj się z organizatorem konkursu.';

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginContent />
    </Suspense>
  );
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [error, setError] = useState(() =>
    searchParams.get('reason') === 'deactivated' ? DEACTIVATED_MESSAGE : '',
  );
  const [message, setMessage] = useState('');

  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] =
    useState(false);

  async function handleSubmit() {
    setError('');
    setMessage('');

    if (!email.trim() || !password) {
      setError('Wypełnij wszystkie pola.');
      return;
    }

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
        email.trim()
      )
    ) {
      setError('Podaj poprawny adres e-mail.');
      return;
    }

    setLoading(true);

    try {
      const result = await loginTeacher({
        email: email.trim().toLowerCase(),
        password,
      });

      const role = result?.user?.role;
      const target =
        role === 'ADMIN'
          ? '/admin'
          : role === 'ORGANIZER'
            ? '/organizer'
            : role === 'CONTENT_EDITOR'
              ? '/organizer/tasks'
              : '/dashboard';
      router.replace(target);
      router.refresh();
    } catch (err) {
      if (
        err instanceof AuthError &&
        err.code === 'EMAIL_NOT_VERIFIED'
      ) {
        setError(
          'Konto nie jest aktywne. Potwierdź adres e-mail.'
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Wystąpił błąd logowania.'
        );
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setError('');
    setMessage('');

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
        email.trim()
      )
    ) {
      setError(
        'Najpierw podaj poprawny adres e-mail.'
      );
      return;
    }

    setResendLoading(true);

    try {
      await resendVerificationEmail(
        email.trim().toLowerCase()
      );

      setMessage(
        'Jeśli konto istnieje i nie jest aktywne, ' +
        'został przygotowany nowy link aktywacyjny. ' 
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Nie udało się ponowić weryfikacji.'
      );
    } finally {
      setResendLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <h1 className="brand">KOALA</h1>

        <h2>Logowanie nauczyciela</h2>

        <p className="subtitle">
          Zaloguj się do systemu konkursowego KOALA.
        </p>

        <form
          noValidate
          onSubmit={event => {
            event.preventDefault();
            void handleSubmit();
          }}
        >
          <label htmlFor="loginEmail">
            Adres e-mail
          </label>

          <input
            id="loginEmail"
            type="email"
            value={email}
            onChange={event =>
              setEmail(event.target.value)
            }
            autoComplete="username"
            maxLength={254}
          />

          <label htmlFor="loginPassword">
            Hasło
          </label>

          <input
            id="loginPassword"
            type="password"
            value={password}
            onChange={event =>
              setPassword(event.target.value)
            }
            autoComplete="current-password"
          />

          {error && (
            <div
              className="alert error"
              role="alert"
            >
              {error}
            </div>
          )}

          {message && (
            <div
              className="alert success"
              role="status"
            >
              {message}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || resendLoading}
          >
            {loading
              ? 'Logowanie...'
              : 'Zaloguj się'}
          </button>

          <button
            type="button"
            className="secondary-button"
            disabled={loading || resendLoading}
            onClick={() => void handleResend()}
          >
            {resendLoading
              ? 'Wysyłanie...'
              : 'Wyślij ponownie link weryfikacyjny'}
          </button>
        </form>

        <p className="auth-footer">
          <Link href="/nie-pamietam-hasla">
            Nie pamiętasz hasła?
          </Link>
        </p>

        <p className="auth-footer">
          Nie masz konta?{' '}
          <Link href="/register">
            Zarejestruj się
          </Link>
        </p>

      <p className="auth-footer">
    Jesteś uczniem?{" "}
    <Link href="/student/login">
      Zaloguj się jako uczeń
    </Link>
  </p>
      </section>
    </main>
  );
}