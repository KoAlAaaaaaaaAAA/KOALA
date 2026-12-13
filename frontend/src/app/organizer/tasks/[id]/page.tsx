"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { formatDateTime } from "@/app/admin/admin-helpers";
import { ApiError, apiJson } from "@/lib/koala-client";
import type { TaskItem } from "@/lib/koala-types";
import {
  OrganizerShell,
  organizerStatusLabel,
  useOrganizerAuth,
} from "../../organizer-shell";
import styles from "../../organizer.module.css";
import { stageKindLabel, taskTypeLabel } from "../task-helpers";

export default function TaskPreviewPage() {
  return (
    <Suspense
      fallback={
        <main className={styles.loadingPage}>Ładowanie podglądu zadania...</main>
      }
    >
      <TaskPreviewContent />
    </Suspense>
  );
}

function TaskPreviewContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, loading: authLoading, error: authError } = useOrganizerAuth();

  const [task, setTask] = useState<TaskItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user || !params?.id) return;
    let active = true;

    apiJson<TaskItem>(`/api/tasks/${params.id}`)
      .then((data) => {
        if (active) {
          setTask(data);
          setError("");
        }
      })
      .catch((err: Error) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace("/login");
          return;
        }
        setError(err.message);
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
      <main className={styles.loadingPage}>Ładowanie podglądu zadania...</main>
    );
  }

  if (authError || !user) {
    return (
      <main className={styles.loadingPage}>
        {authError || "Brak dostępu do podglądu zadania."}
      </main>
    );
  }

  return (
    <OrganizerShell user={user}>
      <div className={styles.headerRow}>
        <div>
          <p className={styles.sectionLabel}>Podgląd zadania</p>
          <h1 className={styles.title}>
            {task ? task.title : "Zadanie konkursowe"}
          </h1>
        </div>

        <div className={styles.headerActions}>
          <Link href="/organizer/tasks" className={styles.secondaryButton}>
            ← Baza zadań
          </Link>
          {task && task.edition.status !== "FINISHED" && (
            <Link
              href={`/organizer/tasks/${task.id}/edit`}
              className={styles.primaryButton}
            >
              Edytuj zadanie
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className={styles.errorBox}>
          {error}
        </div>
      )}

      <section className={styles.card}>
        {loading ? (
          <p className={styles.muted}>Ładowanie szczegółów...</p>
        ) : task ? (
          <div className={styles.editionsList}>
            <div className={styles.cardTopRow}>
              <div className={styles.editionTitleGroup}>
                <span
                  className={`${styles.statusBadge} ${
                    task.published ? styles.statusActive : styles.statusDraft
                  }`}
                >
                  {task.published
                    ? "Widoczne dla uczniów"
                    : "Ukryte (etap nieaktywny)"}
                </span>
              </div>
              <span className={styles.muted}>
                Zaktualizowano: {formatDateTime(task.updatedAt)}
              </span>
            </div>

            <div className={styles.metaGrid}>
              <div>
                <p className={styles.metaLabel}>Edycja</p>
                <p className={styles.metaValue}>
                  {task.edition.name} (
                  {organizerStatusLabel(task.edition.status)})
                </p>
              </div>
              <div>
                <p className={styles.metaLabel}>Etap</p>
                <p className={styles.metaValue}>
                  {stageKindLabel(task.stage.kind)}
                </p>
              </div>
              <div>
                <p className={styles.metaLabel}>Kategoria wiekowa</p>
                <p className={styles.metaValue}>{task.category.name}</p>
              </div>
              <div>
                <p className={styles.metaLabel}>Typ / Punktacja</p>
                <p className={styles.metaValue}>
                  {taskTypeLabel(task.type)} · {task.maxPoints} pkt
                </p>
              </div>
            </div>

            <div>
              <p className={styles.metaLabel}>Treść polecenia</p>
              <pre className={styles.taskContentPreview}>{task.content}</pre>
            </div>

            {task.answerKey && (
              <div>
                <p className={styles.metaLabel}>
                  Klucz odpowiedzi / wytyczne dla jury
                </p>
                <pre className={styles.taskContentPreview}>
                  {task.answerKey}
                </pre>
              </div>
            )}
          </div>
        ) : null}
      </section>
    </OrganizerShell>
  );
}
