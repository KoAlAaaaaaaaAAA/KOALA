"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LogoutButton } from "@/components/logout-button";
import styles from "./admin.module.css";

type AdminUser = {
  id?: string;
  firstName?: string;
  lastName?: string;
  email: string;
  role?: string;
};

export default function AdminPage() {
  const router = useRouter();

  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadAdmin() {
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
          throw new Error(
            typeof errBody?.message === "string"
              ? errBody.message
              : "Nie udało się pobrać danych użytkownika.",
          );
        }

        const data = await response.json();
        const user: AdminUser = data.user ?? data;

        if (user.role === "STUDENT") {
          router.replace("/student/dashboard");
          return;
        }

        if (user.role !== "ADMIN") {
          router.replace("/dashboard");
          return;
        }

        if (active) {
          setAdmin(user);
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

    loadAdmin();

    return () => {
      active = false;
    };
  }, [router]);

  if (loading) {
    return (
      <main className={styles.loading}>
        Ładowanie panelu administratora...
      </main>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.navbar}>
        <Link href="/admin" className={styles.logo}>
          KOALA
        </Link>

        <span className={styles.appName}>
          Konkurs matematyczno-informatyczny
        </span>

        <nav className={styles.navLinks} aria-label="Nawigacja administratora">
          <Link
            href="/admin"
            className={`${styles.navTab} ${styles.navTabActive}`}
            aria-current="page"
          >
            Panel administratora
          </Link>
        </nav>

        <div className={styles.navRight}>
          {admin && (
            <span className={styles.userName}>
              {`${admin.firstName ?? ""} ${admin.lastName ?? ""}`.trim() ||
                admin.email}
            </span>
          )}

          <LogoutButton
            className={styles.logoutButton}
            onError={setError}
          />
        </div>
      </header>

      <main className={styles.container}>
        <p className={styles.sectionLabel}>Strefa administratora</p>

        <h1 className={styles.title}>Panel administratora</h1>

        <p className={styles.subtitle}>
          Monitoruj przebieg zapisów i zarządzaj uczestnikami biorącymi udział
          w konkursie KOALA.
        </p>

        {error && (
          <div className={styles.error} role="alert">
            {error}
          </div>
        )}

        {admin && (
          <section className={styles.card}>
            <h2>Twoje konto</h2>

            <div className={styles.userInfo}>
              <p>
                <strong>Imię i nazwisko:</strong>{" "}
                {`${admin.firstName ?? ""} ${admin.lastName ?? ""}`.trim() ||
                  "Brak danych"}
              </p>

              <p>
                <strong>E-mail:</strong> {admin.email}
              </p>

              {admin.role && (
                <p>
                  <strong>Rola:</strong> {admin.role}
                </p>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
