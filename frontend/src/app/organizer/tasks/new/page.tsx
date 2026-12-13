"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError, apiJson } from "@/lib/koala-client";
import type { Edition, TaskCategoryOption } from "@/lib/koala-types";
import { OrganizerShell, useOrganizerAuth } from "../../organizer-shell";
import styles from "../../organizer.module.css";
import { TaskForm } from "../task-form";

export default function NewTaskPage() {
  return (
    <Suspense
      fallback={
        <main className={styles.loadingPage}>Ładowanie edytora zadania...</main>
      }
    >
      <NewTaskContent />
    </Suspense>
  );
}

function NewTaskContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialEditionId = searchParams.get("editionId") ?? undefined;
  const { user, loading: authLoading, error: authError } = useOrganizerAuth();

  const [editions, setEditions] = useState<Edition[]>([]);
  const [categories, setCategories] = useState<TaskCategoryOption[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;

    Promise.all([
      apiJson<Edition[]>("/api/editions"),
      apiJson<TaskCategoryOption[]>("/api/tasks/categories"),
    ])
      .then(([editionsData, categoriesData]) => {
        if (!active) return;
        setEditions(Array.isArray(editionsData) ? editionsData : []);
        setCategories(Array.isArray(categoriesData) ? categoriesData : []);
      })
      .catch((err: Error) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace("/login");
          return;
        }
        setLoadError(err.message);
      })
      .finally(() => {
        if (active) setLoadingData(false);
      });

    return () => {
      active = false;
    };
  }, [user, router]);

  if (authLoading) {
    return (
      <main className={styles.loadingPage}>Ładowanie edytora zadania...</main>
    );
  }

  if (authError || !user) {
    return (
      <main className={styles.loadingPage}>
        {authError || "Brak dostępu do edytora zadań."}
      </main>
    );
  }

  return (
    <OrganizerShell user={user}>
      <div className={styles.headerRow}>
        <div>
          <p className={styles.sectionLabel}>Baza zadań</p>
          <h1 className={styles.title}>Nowe zadanie konkursowe</h1>
          <p className={styles.subtitle}>
            Dodaj treść polecenia, punktację, klucz odpowiedzi oraz przypisz
            zadanie do edycji, etapu i kategorii.
          </p>
        </div>

        <div className={styles.headerActions}>
          <Link href="/organizer/tasks" className={styles.secondaryButton}>
            ← Wróć do bazy zadań
          </Link>
        </div>
      </div>

      <section className={styles.card}>
        {loadError && (
          <div role="alert" className={styles.errorBox}>
            {loadError}
          </div>
        )}
        {loadingData ? (
          <p className={styles.muted}>Ładowanie danych formularza...</p>
        ) : (
          <TaskForm
            mode="create"
            editions={editions}
            categories={categories}
            initialEditionId={initialEditionId}
          />
        )}
      </section>
    </OrganizerShell>
  );
}
