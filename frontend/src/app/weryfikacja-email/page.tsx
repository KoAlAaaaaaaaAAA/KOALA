'use client';

import {
  Suspense,
  useEffect,
  useRef,
  useState,
} from 'react';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { verifyEmail } from '@/lib/auth-client';

type Status =
  | 'loading'
  | 'success'
  | 'error';

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailContent />
    </Suspense>
  );
}

function VerifyEmailContent() {
  const token = useSearchParams().get('token');

  const [status, setStatus] = useState<Status>(
    token ? 'loading' : 'error',
  );

  const [error, setError] = useState(
    token ? '' : 'Brak tokenu weryfikacyjnego w adresie.',
  );

  const requestRef = useRef<
    Promise<void> | null
  >(null);

  useEffect(() => {
    if (!token) {
      return;
    }

    // Token można wykorzystać tylko raz.
    // Ref zapobiega podwójnemu wysłaniu żądania
    // podczas ponownego uruchamiania efektu.
    if (!requestRef.current) {
      requestRef.current = verifyEmail(token);
    }

    let active = true;

    requestRef.current
      .then(() => {
        if (active) {
          setStatus('success');
        }
      })
      .catch(err => {
        if (active) {
          setStatus('error');
          setError(
            err instanceof Error
              ? err.message
              : 'Nie udało się zweryfikować konta.'
          );
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  return (
    <main className="auth-page">
      <section className="auth-card">
        <h1 className="brand">KOALA</h1>

        <h2>
          Weryfikacja adresu e-mail
        </h2>

        {status === 'loading' && (
          <div
            className="alert info"
            role="status"
          >
            Trwa weryfikacja adresu e-mail...
          </div>
        )}

        {status === 'success' && (
          <div
            className="alert success"
            role="status"
          >
            <p>
              Adres e-mail został potwierdzony!
            </p>
            <p>
              Twoje konto jest już aktywne.
              Możesz się zalogować.
            </p>
          </div>
        )}

        {status === 'error' && (
          <div
            className="alert error"
            role="alert"
          >
            <p>
              Nie udało się zweryfikować
              adresu e-mail.
            </p>

            <p>{error}</p>

            <p>
              Jeśli link wygasł, poproś
              o nowy na stronie logowania.
            </p>
          </div>
        )}

        {status !== 'loading' && (
          <p className="auth-footer">
            <Link href="/login">
              Przejdź do logowania
            </Link>
          </p>
        )}
      </section>
    </main>
  );
}