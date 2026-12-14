"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { getDefaultDashboardForUser, hasAnyRole, roleLabel } from "@/lib/rbac";
import styles from "@/app/dashboard/page.module.css";

type JuryUser = {
  id?: string;
  firstName?: string;
  lastName?: string;
  email: string;
  role?: string;
  roles?: string[];
};

export default function JuryDashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<JuryUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadUser() {
      try {
        const response = await fetch("/api/auth/me", {
          cache: "no-store",
          credentials: "same-origin",
        });

        if (response.status === 401) {
          router.replace("/login");
          return;
        }

        if (!response.ok) {
          const errBody = await response.json().catch(() => null);
          if (
            response.status === 403 &&
            errBody?.code === "ACCOUNT_DEACTIVATED"
          ) {
            router.replace("/login?reason=deactivated");
            return;
          }
          throw new Error(
            typeof errBody?.message === "string"
              ? errBody.message
              : "Nie udało się pobrać danych użytkownika.",
          );
        }

        const data = await response.json();
        const currentUser: JuryUser = data.user ?? data;

        if (!hasAnyRole(currentUser, ["JURY", "ADMIN"])) {
          router.replace(getDefaultDashboardForUser(currentUser));
          return;
        }

        if (active) {
          setUser(currentUser);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Wystąpił błąd podczas pobierania danych.",
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadUser();

    return () => {
      active = false;
    };
  }, [router]);

  if (loading) {
    return (
      <main className={styles.loading}>Ładowanie panelu jury...</main>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.navbar}>
        <Link href="/jury" className={styles.logo}>
          KOALA
        </Link>

        <span className={styles.appName}>
          Konkurs matematyczno-informatyczny
        </span>

        <div className={styles.navRight}>
          {user && (
            <span className={styles.userName}>
              {`${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() ||
                user.email}
            </span>
          )}

          <LogoutButton className={styles.logoutButton} onError={setError} />
        </div>
      </header>

      <main className={styles.container}>
        <p className={styles.sectionLabel}>Strefa jury</p>
        <h1 className={styles.title}>Panel jury</h1>
        <p className={styles.subtitle}>
          Dedykowany panel do oceny rozwiązań konkursowych i weryfikacji
          zgłoszeń drużyn.
        </p>

        {error && (
          <div className={styles.error} role="alert">
            {error}
          </div>
        )}

        {user && (
          <>
            <section className={styles.card}>
              <h2>Twoje konto</h2>
              <div className={styles.userInfo}>
                <p>
                  <strong>Imię i nazwisko:</strong>{" "}
                  {`${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() ||
                    "Brak danych"}
                </p>
                <p>
                  <strong>E-mail:</strong> {user.email}
                </p>
                {user.role && (
                  <p>
                    <strong>Rola:</strong> {roleLabel(user.role)}
                  </p>
                )}
              </div>
            </section>

            <section className={styles.card}>
              <h2>Ocena prac</h2>
              <p className={styles.cardDescription}>
                Moduł oceniania nadesłanych rozwiązań pojawi się w tym miejscu po
                uruchomieniu kolejnego etapu oceny.
              </p>
              {hasAnyRole(user, ["ADMIN"]) && (
                <div className={styles.actions}>
                  <Link href="/admin" className={styles.secondaryButton}>
                    Wróć do panelu administratora
                  </Link>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
