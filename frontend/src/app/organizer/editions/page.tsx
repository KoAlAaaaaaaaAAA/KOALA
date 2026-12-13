"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { formatDateTime } from "@/app/admin/admin-helpers";
import { ApiError, apiJson } from "@/lib/koala-client";
import type { Edition, EditionStatus } from "@/lib/koala-types";
import {
  OrganizerShell,
  organizerStatusLabel,
  useOrganizerAuth,
} from "../organizer-shell";
import styles from "../organizer.module.css";

type StatusFilter = "ALL" | EditionStatus;

type ConfirmAction =
  | { kind: "activate"; edition: Edition }
  | { kind: "finish"; edition: Edition }
  | { kind: "delete"; edition: Edition };

function parseStatusParam(value: string | null): StatusFilter {
  if (value === "ACTIVE" || value === "DRAFT" || value === "FINISHED") {
    return value;
  }
  return "ALL";
}

function statusBadgeClass(status: EditionStatus): string {
  switch (status) {
    case "ACTIVE":
      return styles.statusActive;
    case "DRAFT":
      return styles.statusDraft;
    case "FINISHED":
      return styles.statusFinished;
  }
}

export default function OrganizerEditionsPage() {
  return (
    <Suspense
      fallback={
        <main className={styles.loadingPage}>Ładowanie listy edycji...</main>
      }
    >
      <OrganizerEditionsContent />
    </Suspense>
  );
}

function OrganizerEditionsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading, error: authError } = useOrganizerAuth();

  const statusFilter = parseStatusParam(searchParams.get("status"));
  const [editions, setEditions] = useState<Edition[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null,
  );
  const [submittingAction, setSubmittingAction] = useState(false);
  const [expandedStages, setExpandedStages] = useState<Record<string, boolean>>(
    {},
  );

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
      setListError(err.message);
    },
    [router],
  );

  useEffect(() => {
    if (!user) return;
    let active = true;

    apiJson<Edition[]>("/api/editions")
      .then((data) => {
        if (active) {
          setEditions(Array.isArray(data) ? data : []);
          setListError("");
        }
      })
      .catch((err: Error) => {
        if (active) {
          handleApiError(err);
        }
      })
      .finally(() => {
        if (active) {
          setLoadingList(false);
        }
      });

    return () => {
      active = false;
      setActionMessage("");
      setListError("");
    };
  }, [user, handleApiError]);

  function handleSelectFilter(next: StatusFilter) {
    const url =
      next === "ALL"
        ? "/organizer/editions"
        : `/organizer/editions?status=${next}`;
    router.replace(url, { scroll: false });
  }

  function toggleStages(id: string) {
    setExpandedStages((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function executeConfirmedAction() {
    if (!confirmAction) return;
    setSubmittingAction(true);
    setListError("");
    setActionMessage("");

    try {
      const { kind, edition } = confirmAction;
      if (kind === "activate") {
        await apiJson<Edition>(`/api/editions/${edition.id}/activate`, {
          method: "POST",
          body: "{}",
        });
        setActionMessage(
          `Edycja „${edition.name}” została aktywowana. Poprzednia aktywna edycja (jeśli istniała) została przeniesiona do archiwum.`,
        );
      } else if (kind === "finish") {
        await apiJson<Edition>(`/api/editions/${edition.id}/finish`, {
          method: "POST",
          body: "{}",
        });
        setActionMessage(
          `Edycja „${edition.name}” została zakończona i przeniesiona do archiwum.`,
        );
      } else if (kind === "delete") {
        await apiJson<void>(`/api/editions/${edition.id}`, {
          method: "DELETE",
        });
        setActionMessage(`Szkic „${edition.name}” został usunięty.`);
      }

      setConfirmAction(null);
      const fresh = await apiJson<Edition[]>("/api/editions");
      setEditions(Array.isArray(fresh) ? fresh : []);
    } catch (err) {
      setConfirmAction(null);
      handleApiError(err as Error);
    } finally {
      setSubmittingAction(false);
    }
  }

  if (authLoading) {
    return (
      <main className={styles.loadingPage}>Ładowanie panelu organizatora...</main>
    );
  }

  if (authError || !user) {
    return (
      <main className={styles.loadingPage}>
        {authError || "Brak dostępu do panelu organizatora."}
      </main>
    );
  }

  const activeEdition = editions.find((e) => e.status === "ACTIVE") ?? null;
  const counts = {
    ALL: editions.length,
    ACTIVE: editions.filter((e) => e.status === "ACTIVE").length,
    DRAFT: editions.filter((e) => e.status === "DRAFT").length,
    FINISHED: editions.filter((e) => e.status === "FINISHED").length,
  };

  const visibleEditions =
    statusFilter === "ALL"
      ? editions
      : editions.filter((e) => e.status === statusFilter);

  return (
    <OrganizerShell user={user}>
      <div className={styles.headerRow}>
        <div>
          <p className={styles.sectionLabel}>Zarządzanie edycjami</p>
          <h1 className={styles.title}>Edycje konkursu</h1>
          <p className={styles.subtitle}>
            Przeglądaj bieżącą edycję, szkice i archiwum. W danym momencie tylko
            jedna edycja może posiadać status „Aktywna”.
          </p>
        </div>

        <div className={styles.headerActions}>
          <Link href="/organizer/editions/new" className={styles.primaryButton}>
            + Nowa edycja
          </Link>
        </div>
      </div>

      {actionMessage && (
        <div role="status" className={styles.successNotice}>
          {actionMessage}
        </div>
      )}

      {listError && (
        <div role="alert" className={styles.errorBox}>
          {listError}
        </div>
      )}

      <section className={styles.card}>
        <div className={styles.tabsRow} role="tablist" aria-label="Filtr statusu edycji">
          {(
            [
              ["ALL", "Wszystkie"],
              ["ACTIVE", "Aktywna"],
              ["DRAFT", "Szkice"],
              ["FINISHED", "Zakończone"],
            ] as const
          ).map(([key, label]) => {
            const isActive = statusFilter === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectFilter(key)}
                className={`${styles.tabButton} ${isActive ? styles.tabActive : ""}`}
              >
                {label}
                <span className={styles.tabCount}>{counts[key]}</span>
              </button>
            );
          })}
        </div>

        {loadingList ? (
          <p className={styles.muted}>Ładowanie listy edycji...</p>
        ) : visibleEditions.length === 0 ? (
          <div className={styles.emptyState}>
            <p>
              {statusFilter === "ALL"
                ? "Nie utworzono jeszcze żadnej edycji konkursu."
                : "Brak edycji o wybranym statusie."}
            </p>
            {statusFilter === "ALL" && (
              <div style={{ marginTop: 14 }}>
                <Link
                  href="/organizer/editions/new"
                  className={styles.primaryButton}
                >
                  + Utwórz pierwszą edycję
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className={styles.editionsList}>
            {visibleEditions.map((edition) => {
              const showStages = Boolean(expandedStages[edition.id]);
              return (
                <article
                  key={edition.id}
                  className={`${styles.editionRow} ${edition.status === "ACTIVE" ? styles.editionRowActive : ""
                    }`}
                >
                  <div className={styles.cardTopRow}>
                    <div className={styles.editionTitleGroup}>
                      <h2 className={styles.editionName}>{edition.name}</h2>
                      <span
                        className={`${styles.statusBadge} ${statusBadgeClass(edition.status)}`}
                      >
                        {organizerStatusLabel(edition.status)}
                      </span>
                    </div>

                    <div className={styles.editionActions}>
                      <Link
                        href={`/organizer/tasks?editionId=${edition.id}`}
                        className={styles.secondaryButton}
                      >
                        Zadania
                      </Link>
                      {edition.status === "DRAFT" && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({ kind: "activate", edition })
                            }
                            className={styles.primaryButton}
                          >
                            Aktywuj edycję
                          </button>
                          <Link
                            href={`/organizer/editions/${edition.id}/edit`}
                            className={styles.secondaryButton}
                          >
                            Edytuj
                          </Link>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({ kind: "delete", edition })
                            }
                            className={styles.dangerButton}
                          >
                            Usuń szkic
                          </button>
                        </>
                      )}

                      {edition.status === "ACTIVE" && (
                        <>
                          <Link
                            href={`/organizer/editions/${edition.id}/edit`}
                            className={styles.secondaryButton}
                          >
                            Edytuj
                          </Link>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({ kind: "finish", edition })
                            }
                            className={styles.dangerButton}
                          >
                            Zakończ edycję
                          </button>
                        </>
                      )}

                      {edition.status === "FINISHED" && (
                        <span className={styles.muted}>
                          Archiwum (tylko do odczytu)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className={styles.metaGrid}>
                    <div>
                      <p className={styles.metaLabel}>Start zapisów</p>
                      <p className={styles.metaValue}>
                        {formatDateTime(edition.registrationStartsAt)}
                      </p>
                    </div>
                    <div>
                      <p className={styles.metaLabel}>Koniec zapisów</p>
                      <p className={styles.metaValue}>
                        {formatDateTime(edition.registrationEndsAt)}
                      </p>
                    </div>
                    <div>
                      <p className={styles.metaLabel}>Zakończenie konkursu</p>
                      <p className={styles.metaValue}>
                        {formatDateTime(edition.endsAt)}
                      </p>
                    </div>
                    <div>
                      <p className={styles.metaLabel}>
                        {edition.status === "FINISHED"
                          ? "Zakończono"
                          : edition.status === "ACTIVE"
                            ? "Aktywowano"
                            : "Utworzono"}
                      </p>
                      <p className={styles.metaValue}>
                        {edition.status === "FINISHED"
                          ? formatDateTime(edition.finishedAt)
                          : edition.status === "ACTIVE"
                            ? formatDateTime(edition.activatedAt)
                            : formatDateTime(edition.createdAt)}
                      </p>
                    </div>
                  </div>

                  {edition.stages.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() => toggleStages(edition.id)}
                        className={styles.linkButton}
                        aria-expanded={showStages}
                      >
                        {showStages
                          ? "Ukryj harmonogram etapów ▲"
                          : `Pokaż harmonogram etapów (${edition.stages.length}) ▼`}
                      </button>

                      {showStages && (
                        <div className={styles.stagesGrid}>
                          {edition.stages.map((stage) => (
                            <div key={stage.kind} className={styles.stageBox}>
                              <p className={styles.stageName}>{stage.name}</p>
                              <p className={styles.stageDates}>
                                Od: {formatDateTime(stage.startsAt)}
                                <br />
                                Do: {formatDateTime(stage.endsAt)}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {confirmAction && (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-modal-title"
        >
          <div className={styles.modalCard}>
            {confirmAction.kind === "activate" && (
              <>
                <h3 id="confirm-modal-title">
                  Aktywować edycję „{confirmAction.edition.name}”?
                </h3>
                <p>
                  {activeEdition ? (
                    <>
                      Obecnie aktywna edycja{" "}
                      <strong>{activeEdition.name}</strong> zostanie
                      automatycznie zakończona i przeniesiona do archiwum. Jej
                      dane pozostaną zachowane w bazie.
                    </>
                  ) : (
                    <>
                      Ta edycja stanie się bieżącą aktywną edycją konkursu
                      KOALA.
                    </>
                  )}
                </p>
                <div className={styles.modalActions}>
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    disabled={submittingAction}
                    className={styles.secondaryButton}
                  >
                    Anuluj
                  </button>
                  <button
                    type="button"
                    onClick={executeConfirmedAction}
                    disabled={submittingAction}
                    className={styles.primaryButton}
                  >
                    {submittingAction
                      ? "Aktywowanie..."
                      : "Potwierdź aktywację"}
                  </button>
                </div>
              </>
            )}

            {confirmAction.kind === "finish" && (
              <>
                <h3 id="confirm-modal-title">
                  Zakończyć edycję „{confirmAction.edition.name}”?
                </h3>
                <p>
                  Edycja zostanie przeniesiona do archiwum i nie będzie można
                  jej już edytować ani ponownie aktywować. Wszystkie dane
                  historyczne zostaną zachowane.
                </p>
                <div className={styles.modalActions}>
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    disabled={submittingAction}
                    className={styles.secondaryButton}
                  >
                    Anuluj
                  </button>
                  <button
                    type="button"
                    onClick={executeConfirmedAction}
                    disabled={submittingAction}
                    className={styles.dangerButton}
                  >
                    {submittingAction ? "Kończenie..." : "Zakończ edycję"}
                  </button>
                </div>
              </>
            )}

            {confirmAction.kind === "delete" && (
              <>
                <h3 id="confirm-modal-title">
                  Usunąć szkic „{confirmAction.edition.name}”?
                </h3>
                <p>
                  Usunięcie szkicu jest nieodwracalne. Czy na pewno chcesz
                  usunąć tę edycję?
                </p>
                <div className={styles.modalActions}>
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    disabled={submittingAction}
                    className={styles.secondaryButton}
                  >
                    Anuluj
                  </button>
                  <button
                    type="button"
                    onClick={executeConfirmedAction}
                    disabled={submittingAction}
                    className={styles.dangerButton}
                  >
                    {submittingAction ? "Usuwanie..." : "Usuń szkic"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </OrganizerShell>
  );
}
