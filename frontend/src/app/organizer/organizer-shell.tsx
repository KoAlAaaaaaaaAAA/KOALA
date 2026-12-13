"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { formatFullName, roleLabel } from "@/app/admin/admin-helpers";
import type { EditionStatus } from "@/lib/koala-types";
import styles from "./organizer.module.css";

export type OrganizerUser = {
  id?: string;
  firstName?: string;
  lastName?: string;
  email: string;
  role?: string;
};

export function useOrganizerAuth() {
  const router = useRouter();
  const [user, setUser] = useState<OrganizerUser | null>(null);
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
        const currentUser: OrganizerUser = data.user ?? data;

        if (currentUser.role === "STUDENT") {
          router.replace("/student/dashboard");
          return;
        }

        if (
          currentUser.role !== "ORGANIZER" &&
          currentUser.role !== "CONTENT_EDITOR" &&
          currentUser.role !== "ADMIN"
        ) {
          router.replace("/dashboard");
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

  return { user, loading, error };
}

export function organizerStatusLabel(status: EditionStatus): string {
  switch (status) {
    case "ACTIVE":
      return "Aktywna";
    case "DRAFT":
      return "Szkic";
    case "FINISHED":
      return "Zakończona";
  }
}

export function OrganizerShell({
  user,
  children,
}: {
  user: OrganizerUser;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [logoutError, setLogoutError] = useState("");

  const isDashboard = pathname === "/organizer";
  const isEditions = pathname.startsWith("/organizer/editions");
  const isTasks = pathname.startsWith("/organizer/tasks");
  const canManageEditions =
    user.role === "ORGANIZER" || user.role === "ADMIN";

  return (
    <div className={styles.page}>
      <header className={styles.navbar}>
        <div className={styles.brandGroup}>
          <Link
            href={canManageEditions ? "/organizer" : "/organizer/tasks"}
            className={styles.logo}
          >
            KOALA
          </Link>
          <span className={styles.appName}>Panel organizatora</span>
        </div>

        <nav className={styles.navLinks} aria-label="Nawigacja organizatora">
          {canManageEditions && (
            <>
              <Link
                href="/organizer"
                className={`${styles.navLink} ${isDashboard ? styles.navLinkActive : ""}`}
              >
                Panel główny
              </Link>
              <Link
                href="/organizer/editions"
                className={`${styles.navLink} ${isEditions ? styles.navLinkActive : ""}`}
              >
                Edycje konkursu
              </Link>
            </>
          )}
          <Link
            href="/organizer/tasks"
            className={`${styles.navLink} ${isTasks ? styles.navLinkActive : ""}`}
          >
            Baza zadań
          </Link>
          {user.role === "ADMIN" && (
            <Link href="/admin" className={styles.navLink}>
              Panel administratora
            </Link>
          )}
        </nav>

        <div className={styles.navRight}>
          <div className={styles.userInfo}>
            <span className={styles.userName}>
              {formatFullName(user.firstName, user.lastName, user.email)}
            </span>
            {user.role && (
              <span className={styles.rolePill}>{roleLabel(user.role)}</span>
            )}
          </div>
          <LogoutButton
            className={styles.logoutButton}
            onError={setLogoutError}
          />
        </div>
      </header>

      <main className={styles.container}>
        {logoutError && (
          <div role="alert" className={styles.errorBox}>
            {logoutError}
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
