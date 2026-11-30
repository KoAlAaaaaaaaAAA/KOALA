"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import s from "./admin.module.css";

type AdminUser = {
  id?: string;
  firstName?: string;
  lastName?: string;
  email: string;
  role?: string;
};

type AdminTabId = "teams" | "teachers" | "schools";

const ADMIN_TABS: Array<{
  id: AdminTabId;
  label: string;
  description: string;
}> = [
  {
    id: "teams",
    label: "Drużyny",
    description:
      "Podgląd zarejestrowanych drużyn, kategorii wiekowych, liczby członków i statusów.",
  },
  {
    id: "teachers",
    label: "Nauczyciele",
    description:
      "Lista zarejestrowanych nauczycieli, statusów weryfikacji oraz przypisanych drużyn.",
  },
  {
    id: "schools",
    label: "Szkoły",
    description:
      "Zestawienie szkół biorących udział w konkursie wraz z liczbą nauczycieli i drużyn.",
  },
];

function isAdminTabId(value: string | null): value is AdminTabId {
  return value === "teams" || value === "teachers" || value === "schools";
}

function AdminPanelContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const tabParam = searchParams.get("tab");
  const activeTab: AdminTabId = isAdminTabId(tabParam) ? tabParam : "teams";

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
              : "Nie udało się zweryfikować sesji administratora.",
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
              : "Wystąpił błąd podczas ładowania panelu administratora.",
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

  function handleSelectTab(tabId: AdminTabId) {
    if (tabId === activeTab) return;
    router.replace(`/admin?tab=${tabId}`, { scroll: false });
  }

  if (loading) {
    return (
      <main className={s.loading}>Ładowanie panelu administratora...</main>
    );
  }

  if (!admin) {
    return (
      <div className={s.page}>
        <main className={s.main}>
          {error && (
            <div role="alert" className={s.error}>
              {error}
            </div>
          )}
        </main>
      </div>
    );
  }

  const currentTab =
    ADMIN_TABS.find((tab) => tab.id === activeTab) ?? ADMIN_TABS[0];
  const displayName =
    `${admin.firstName ?? ""} ${admin.lastName ?? ""}`.trim() || admin.email;

  return (
    <div className={s.page}>
      <header className={s.topbar}>
        <div className={s.brandGroup}>
          <Link href="/admin" className={s.logo}>
            KOALA
          </Link>
          <span className={s.badge}>Panel administratora</span>
        </div>

        <nav
          className={s.tabs}
          role="tablist"
          aria-label="Sekcje panelu administratora"
        >
          {ADMIN_TABS.map((tab) => {
            const selected = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`admin-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`admin-tabpanel-${tab.id}`}
                className={selected ? `${s.tab} ${s.tabActive}` : s.tab}
                onClick={() => handleSelectTab(tab.id)}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className={s.navRight}>
          <span className={s.userName}>{displayName}</span>
          <LogoutButton className={s.logoutButton} onError={setError} />
        </div>
      </header>

      <main className={s.main}>
        <div className={s.header}>
          <p className={s.eyebrow}>Administracja konkursu</p>
          <h1 className={s.title}>Centralny podgląd uczestników</h1>
          <p className={s.subtitle}>
            Monitoruj przebieg zapisów szkół, nauczycieli oraz drużyn w
            konkursie KOALA.
          </p>
        </div>

        {error && (
          <div role="alert" className={s.error}>
            {error}
          </div>
        )}

        <section
          role="tabpanel"
          id={`admin-tabpanel-${currentTab.id}`}
          aria-labelledby={`admin-tab-${currentTab.id}`}
          className={s.card}
        >
          <h2>{currentTab.label}</h2>
          <p className={s.muted}>{currentTab.description}</p>
        </section>
      </main>
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <main className={s.loading}>Ładowanie panelu administratora...</main>
      }
    >
      <AdminPanelContent />
    </Suspense>
  );
}
