"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError, apiJson } from "@/lib/koala-client";
import type {
  Edition,
  EditionStageKind,
  PaginatedTasks,
  TaskCategoryOption,
  TaskItem,
  TaskType,
} from "@/lib/koala-types";
import {
  OrganizerShell,
  organizerStatusLabel,
  useOrganizerAuth,
} from "../organizer-shell";
import styles from "../organizer.module.css";
import {
  STAGE_OPTIONS,
  stageKindLabel,
  TASK_TYPE_OPTIONS,
  taskTypeLabel,
} from "./task-helpers";

const PAGE_SIZE = 12;

export default function OrganizerTasksPage() {
  return (
    <Suspense
      fallback={
        <main className={styles.loadingPage}>Ładowanie bazy zadań...</main>
      }
    >
      <OrganizerTasksContent />
    </Suspense>
  );
}

function OrganizerTasksContent() {
  const searchParams = useSearchParams();
  const initialEditionId = searchParams.get("editionId") ?? "";
  return (
    <OrganizerTasksInner
      key={initialEditionId}
      initialEditionId={initialEditionId}
    />
  );
}

function OrganizerTasksInner({
  initialEditionId,
}: {
  initialEditionId: string;
}) {
  const router = useRouter();
  const { user, loading: authLoading, error: authError } = useOrganizerAuth();

  const [editions, setEditions] = useState<Edition[]>([]);
  const [categories, setCategories] = useState<TaskCategoryOption[]>([]);
  const [editionId, setEditionId] = useState(initialEditionId);
  const [stageKind, setStageKind] = useState<"" | EditionStageKind>("");
  const [categoryId, setCategoryId] = useState("");
  const [taskType, setTaskType] = useState<"" | TaskType>("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<PaginatedTasks>({
    items: [],
    total: 0,
    page: 1,
    limit: PAGE_SIZE,
  });
  const [loadingList, setLoadingList] = useState(true);
  const [error, setError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<TaskItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleApiError = useCallback(
    (err: Error) => {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      if (
        err instanceof ApiError &&
        err.status === 403 &&
        err.code === "ACCOUNT_DEACTIVATED"
      ) {
        router.replace("/login?reason=deactivated");
        return;
      }
      setError(err.message);
    },
    [router],
  );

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
        if (active) handleApiError(err);
      });

    return () => {
      active = false;
    };
  }, [user, handleApiError]);

  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", String(PAGE_SIZE));
    if (editionId) params.set("editionId", editionId);
    if (stageKind) params.set("stageKind", stageKind);
    if (categoryId) params.set("categoryId", categoryId);
    if (taskType) params.set("type", taskType);
    if (search.trim()) params.set("search", search.trim());

    apiJson<PaginatedTasks>(`/api/tasks?${params.toString()}`)
      .then((res) => {
        if (active) {
          setData(res);
          setError("");
        }
      })
      .catch((err: Error) => {
        if (active) handleApiError(err);
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });

    return () => {
      active = false;
    };
  }, [
    user,
    page,
    editionId,
    stageKind,
    categoryId,
    taskType,
    search,
    refreshTick,
    handleApiError,
  ]);

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    setError("");
    setActionMessage("");

    try {
      await apiJson<void>(`/api/tasks/${confirmDelete.id}`, {
        method: "DELETE",
      });
      setActionMessage(`Zadanie „${confirmDelete.title}” zostało usunięte.`);
      setConfirmDelete(null);
      setLoadingList(true);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      handleApiError(
        err instanceof Error ? err : new Error("Nie udało się usunąć zadania."),
      );
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  if (authLoading) {
    return (
      <main className={styles.loadingPage}>Ładowanie bazy zadań...</main>
    );
  }

  if (authError || !user) {
    return (
      <main className={styles.loadingPage}>
        {authError || "Brak dostępu do bazy zadań."}
      </main>
    );
  }

  const totalPages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));

  return (
    <OrganizerShell user={user}>
      <div className={styles.headerRow}>
        <div>
          <p className={styles.sectionLabel}>Moduł zadań</p>
          <h1 className={styles.title}>Baza zadań</h1>
          <p className={styles.subtitle}>
            Twórz zadania otwarte i z krótką odpowiedzią, przypisuj je do
            edycji, etapu oraz kategorii wiekowej.
          </p>
        </div>

        <div className={styles.headerActions}>
          <Link
            href={
              editionId
                ? `/organizer/tasks/new?editionId=${editionId}`
                : "/organizer/tasks/new"
            }
            className={styles.primaryButton}
          >
            + Nowe zadanie
          </Link>
        </div>
      </div>

      {actionMessage && (
        <div role="status" className={styles.successNotice}>
          {actionMessage}
        </div>
      )}
      {error && (
        <div role="alert" className={styles.errorBox}>
          {error}
        </div>
      )}

      <section className={styles.card}>
        <div className={styles.filtersBar}>
          <label className={styles.field}>
            <span>Edycja</span>
            <select
              className={styles.input}
              value={editionId}
              onChange={(e) => {
                setEditionId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Wszystkie edycje</option>
              {editions.map((ed) => (
                <option key={ed.id} value={ed.id}>
                  {ed.name} ({organizerStatusLabel(ed.status)})
                </option>
              ))}
            </select>
          </label>

          <label className={styles.field}>
            <span>Etap</span>
            <select
              className={styles.input}
              value={stageKind}
              onChange={(e) => {
                setStageKind(e.target.value as "" | EditionStageKind);
                setPage(1);
              }}
            >
              <option value="">Wszystkie etapy</option>
              {STAGE_OPTIONS.map((opt) => (
                <option key={opt.kind} value={opt.kind}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.field}>
            <span>Kategoria wiekowa</span>
            <select
              className={styles.input}
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Wszystkie kategorie</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.field}>
            <span>Typ zadania</span>
            <select
              className={styles.input}
              value={taskType}
              onChange={(e) => {
                setTaskType(e.target.value as "" | TaskType);
                setPage(1);
              }}
            >
              <option value="">Wszystkie typy</option>
              {TASK_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.field}>
            <span>Szukaj</span>
            <input
              type="search"
              className={styles.input}
              placeholder="Tytuł lub treść..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </label>
        </div>

        {loadingList ? (
          <p className={styles.muted}>Ładowanie zadań...</p>
        ) : data.items.length === 0 ? (
          <div className={styles.emptyState}>
            <p>Brak zadań spełniających wybrane kryteria.</p>
            <div style={{ marginTop: 14 }}>
              <Link
                href={
                  editionId
                    ? `/organizer/tasks/new?editionId=${editionId}`
                    : "/organizer/tasks/new"
                }
                className={styles.primaryButton}
              >
                + Dodaj pierwsze zadanie
              </Link>
            </div>
          </div>
        ) : (
          <div className={styles.editionsList}>
            {data.items.map((task) => {
              const isArchived = task.edition.status === "FINISHED";
              return (
                <article key={task.id} className={styles.editionRow}>
                  <div className={styles.cardTopRow}>
                    <div className={styles.editionTitleGroup}>
                      <h2 className={styles.editionName}>{task.title}</h2>
                      <span
                        className={`${styles.statusBadge} ${
                          task.published
                            ? styles.statusActive
                            : styles.statusDraft
                        }`}
                      >
                        {task.published
                          ? "Widoczne dla uczniów"
                          : "Ukryte (etap nieaktywny)"}
                      </span>
                    </div>

                    <div className={styles.editionActions}>
                      <Link
                        href={`/organizer/tasks/${task.id}`}
                        className={styles.secondaryButton}
                      >
                        Podgląd
                      </Link>
                      {!isArchived && (
                        <>
                          <Link
                            href={`/organizer/tasks/${task.id}/edit`}
                            className={styles.secondaryButton}
                          >
                            Edytuj
                          </Link>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(task)}
                            className={styles.dangerButton}
                          >
                            Usuń
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <p className={styles.taskExcerpt}>{task.content}</p>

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
                      <p className={styles.metaLabel}>Kategoria</p>
                      <p className={styles.metaValue}>
                        {task.category.name}
                      </p>
                    </div>
                    <div>
                      <p className={styles.metaLabel}>Typ / Punktacja</p>
                      <p className={styles.metaValue}>
                        {taskTypeLabel(task.type)} · {task.maxPoints} pkt
                      </p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {data.total > PAGE_SIZE && (
          <div className={styles.paginationRow}>
            <span className={styles.muted}>
              Strona {page} z {totalPages} (łącznie {data.total} zadań)
            </span>
            <div className={styles.editionActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                ← Poprzednia
              </button>
              <button
                type="button"
                className={styles.secondaryButton}
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Następna →
              </button>
            </div>
          </div>
        )}
      </section>

      {confirmDelete && (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-task-title"
        >
          <div className={styles.modalCard}>
            <h2 id="delete-task-title">Usuń zadanie</h2>
            <p>
              Czy na pewno chcesz usunąć zadanie{" "}
              <strong>{confirmDelete.title}</strong>? Tej operacji nie można
              cofnąć.
            </p>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
              >
                Anuluj
              </button>
              <button
                type="button"
                className={styles.dangerButton}
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
              >
                {deleting ? "Usuwanie..." : "Usuń zadanie"}
              </button>
            </div>
          </div>
        </div>
      )}
    </OrganizerShell>
  );
}
