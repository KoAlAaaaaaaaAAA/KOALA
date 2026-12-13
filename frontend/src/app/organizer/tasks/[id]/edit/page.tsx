"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ApiError, apiJson } from "@/lib/koala-client";
import type { Edition, TaskCategoryOption, TaskItem } from "@/lib/koala-types";
import { OrganizerShell, useOrganizerAuth } from "../../../organizer-shell";
import styles from "../../../organizer.module.css";
import { TaskForm } from "../../task-form";

export default function EditTaskPage() {
  return (
    <Suspense
      fallback={
        <main className={styles.loadingPage}>Ładowanie edytora zadania...</main>
      }
    >
      <EditTaskContent />
    </Suspense>
  );
}

function EditTaskContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, loading: authLoading, error: authError } = useOrganizerAuth();

  const [task, setTask] = useState<TaskItem | null>(null);
  const [editions, setEditions] = useState<Edition[]>([]);
  const [categories, setCategories] = useState<TaskCategoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!user || !params?.id) return;
    let active = true;

    Promise.all([
      apiJson<TaskItem>(`/api/tasks/${params.id}`),
      apiJson<Edition[]>("/api/editions"),
      apiJson<TaskCategoryOption[]>("/api/tasks/categories"),
    ])
      .then(([taskData, editionsData, categoriesData]) => {
        if (!active) return;
        setTask(taskData);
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
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, params?.id, router]);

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
          <p className={styles.sectionLabel}>Edycja zadania</p>
          <h1 className={styles.title}>{task ? task.title : "Edytuj zadanie"}</h1>
        </div>

        <div className={styles.headerActions}>
          <Link
            href={
              task ? `/organizer/tasks/${task.id}` : "/organizer/tasks"
            }
            className={styles.secondaryButton}
          >
            ← Wróć
          </Link>
        </div>
      </div>

      <section className={styles.card}>
        {loadError && (
          <div role="alert" className={styles.errorBox}>
            {loadError}
          </div>
        )}
        {loading ? (
          <p className={styles.muted}>Ładowanie zadania...</p>
        ) : task ? (
          <TaskForm
            mode="edit"
            editions={editions}
            categories={categories}
            task={task}
          />
        ) : null}
      </section>
    </OrganizerShell>
  );
}
