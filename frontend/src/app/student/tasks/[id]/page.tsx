"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { stageKindLabel, taskTypeLabel } from "@/app/organizer/tasks/task-helpers";
import { ApiError, apiFormData, apiJson } from "@/lib/koala-client";
import type {
  StudentProfile,
  StudentTaskItem,
  TaskSubmissionItem,
  TaskSubmissionStatus,
} from "@/lib/koala-types";
import { StageCountdown } from "../stage-countdown";
import {
  formatFileSize,
  formatStudentDateTime,
  getStageTimeState,
  SOLUTION_ACCEPT_ATTRIBUTE,
  submissionStatusLabel,
  validateSolutionFile,
} from "../submission-helpers";
import styles from "../../student-tasks.module.css";

export default function StudentTaskDetailPage() {
  return (
    <Suspense fallback={<p className={styles.muted}>Ładowanie zadania...</p>}>
      <StudentTaskDetail />
    </Suspense>
  );
}

function StudentTaskDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [task, setTask] = useState<StudentTaskItem | null>(null);
  const [submissions, setSubmissions] = useState<TaskSubmissionItem[]>([]);
  const [submissionsUnavailable, setSubmissionsUnavailable] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [answerText, setAnswerText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deadlineOpen, setDeadlineOpen] = useState(true);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  const handleAuthRedirect = useCallback(
    (err: Error): boolean => {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/student/login");
        return true;
      }
      if (
        err instanceof ApiError &&
        err.status === 403 &&
        err.code === "ACCOUNT_DEACTIVATED"
      ) {
        router.replace("/student/login?reason=deactivated");
        return true;
      }
      if (
        err instanceof ApiError &&
        err.status === 403 &&
        err.code === "PASSWORD_CHANGE_REQUIRED"
      ) {
        router.replace("/student/set-password");
        return true;
      }
      return false;
    },
    [router],
  );

  useEffect(() => {
    let active = true;

    Promise.all([
      apiJson<StudentProfile>("/api/student/me"),
      apiJson<StudentTaskItem>(`/api/student/tasks/${encodeURIComponent(id)}`),
      apiJson<TaskSubmissionItem[] | { items: TaskSubmissionItem[] }>(
        `/api/student/tasks/${encodeURIComponent(id)}/submissions`,
      ).catch((err: Error) => {
        if (err instanceof ApiError && err.status === 404) {
          return { unavailable: true as const };
        }
        throw err;
      }),
    ])
      .then(([profileData, taskData, submissionsData]) => {
        if (!active) return;
        const currentMs = Date.now();
        setNowMs(currentMs);
        setProfile(profileData);
        setTask(taskData);

        const initialTimeState = getStageTimeState(
          taskData.stage,
          currentMs,
          taskData.published,
        );
        setDeadlineOpen(initialTimeState.canSubmit);

        if ("unavailable" in submissionsData) {
          setSubmissionsUnavailable(true);
          if (taskData.latestSubmission) {
            setSubmissions([taskData.latestSubmission]);
          }
        } else {
          setSubmissionsUnavailable(false);
          const list = Array.isArray(submissionsData)
            ? submissionsData
            : Array.isArray(submissionsData?.items)
              ? submissionsData.items
              : [];
          setSubmissions(list);
        }
      })
      .catch((err: Error) => {
        if (!active) return;
        if (handleAuthRedirect(err)) return;
        setError(err.message || "Nie udało się pobrać danych zadania.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, handleAuthRedirect]);

  function handleChosenFile(file: File | null) {
    setFormError("");
    setSuccessMessage("");
    if (!file) return;

    const validationError = validateSolutionFile(file);
    if (validationError) {
      setSelectedFile(null);
      setFormError(validationError);
      return;
    }

    setSelectedFile(file);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!task) return;

    setFormError("");
    setSuccessMessage("");

    const liveState = getStageTimeState(
      task.stage,
      Date.now(),
      task.published,
    );
    if (!liveState.canSubmit) {
      setDeadlineOpen(false);
      setFormError(
        liveState.phase === "upcoming"
          ? "Zadanie nie zostało jeszcze odblokowane."
          : "Czas na przesłanie rozwiązania etapu upłynął.",
      );
      return;
    }

    if (!profile?.team) {
      setFormError("Brak przypisanej drużyny w aktywnej edycji.");
      return;
    }

    const trimmedAnswer = answerText.trim();
    if (!selectedFile && !trimmedAnswer) {
      setFormError(
        task.type === "SHORT_ANSWER"
          ? "Wpisz odpowiedź lub załącz plik z rozwiązaniem."
          : "Wybierz plik z rozwiązaniem (PDF, JPG lub PNG).",
      );
      return;
    }

    if (selectedFile) {
      const validationError = validateSolutionFile(selectedFile);
      if (validationError) {
        setFormError(validationError);
        return;
      }
    }

    const formData = new FormData();
    if (selectedFile) {
      formData.append("file", selectedFile);
    }
    if (trimmedAnswer) {
      formData.append("answerText", trimmedAnswer);
    }

    setSubmitting(true);
    try {
      const created = await apiFormData<
        TaskSubmissionItem | { submission: TaskSubmissionItem }
      >(`/api/student/tasks/${encodeURIComponent(task.id)}/submissions`, formData);

      const savedItem: TaskSubmissionItem =
        created && typeof created === "object" && "submission" in created
          ? created.submission
          : (created as TaskSubmissionItem);

      setSuccessMessage("Rozwiązanie zostało zapisane");
      setSelectedFile(null);
      setAnswerText("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      if (savedItem && savedItem.id) {
        setSubmissions((prev) => [
          savedItem,
          ...prev.map((item) =>
            item.status === "SUBMITTED"
              ? { ...item, status: "SUPERSEDED" as TaskSubmissionStatus }
              : item,
          ),
        ]);
        setSubmissionsUnavailable(false);
      }
    } catch (err) {
      const errorObj =
        err instanceof Error ? err : new Error("Nie udało się zapisać rozwiązania.");
      if (handleAuthRedirect(errorObj)) return;
      if (err instanceof ApiError && err.status === 404) {
        setFormError(
          "Endpoint przesyłania rozwiązań nie jest jeszcze dostępny po stronie backendu.",
        );
      } else {
        setFormError(errorObj.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const latestSubmission = submissions[0] ?? task?.latestSubmission ?? null;
  const currentStatus: TaskSubmissionStatus =
    latestSubmission?.status ?? task?.submissionStatus ?? "NOT_SUBMITTED";

  const timeState =
    task && nowMs !== null
      ? getStageTimeState(task.stage, nowMs, task.published)
      : null;
  const canSend =
    Boolean(task) && Boolean(profile?.team) && deadlineOpen && Boolean(timeState?.canSubmit);

  return (
    <div className={styles.page}>
      <header className={styles.nav}>
        <Link href="/student/dashboard" className={styles.logo}>
          KOALA
        </Link>
        <nav className={styles.navLinks} aria-label="Nawigacja ucznia">
          <Link href="/student/tasks" className={styles.navLinkActive}>
            Zadania
          </Link>
          <span className={styles.muted}>Ranking (wkrótce)</span>
          <Link href="/student/dashboard">Moja drużyna</Link>
          <Link href="/student/change-password">Zmień hasło</Link>
          <LogoutButton
            kind="student"
            className={styles.logoutButton}
            onError={setError}
          />
        </nav>
      </header>

      <main className={styles.main}>
        <Link href="/student/tasks" className={styles.backLink}>
          ← Wróć do listy zadań
        </Link>

        {loading && <p className={styles.muted}>Ładowanie zadania...</p>}

        {error && (
          <div role="alert" className={styles.error}>
            {error}
          </div>
        )}

        {task && !loading && (
          <>
            <div className={styles.topRow}>
              <div>
                <p className={styles.eyebrow}>
                  {stageKindLabel(task.stage.kind)} · {task.category.name}
                </p>
                <h1 className={styles.title}>{task.title}</h1>
                <div className={styles.metaRow}>
                  <span>
                    <strong>Typ:</strong> {taskTypeLabel(task.type)}
                  </span>
                  <span>
                    <strong>Maks. punktów:</strong> {task.maxPoints}
                  </span>
                  <span>
                    <strong>Edycja:</strong> {task.edition.name}
                  </span>
                </div>
              </div>

              <StageCountdown
                startsAt={task.stage.startsAt}
                endsAt={task.stage.endsAt}
                published={task.published}
                onDeadlineStateChange={setDeadlineOpen}
              />
            </div>

            <div className={styles.columns}>
              <div className={styles.stack}>
                {/* Treść zadania */}
                <section className={styles.card}>
                  <h2>Treść zadania</h2>
                  <p className={styles.taskContent}>{task.content}</p>
                </section>

                {/* Formularz odpowiedzi i uploadu pliku */}
                <section className={styles.card}>
                  <h2>Prześlij rozwiązanie</h2>

                  {!profile?.team ? (
                    <div className={styles.notice} role="status">
                      Nie należysz do aktywnej drużyny, więc nie możesz wysłać
                      rozwiązania.
                    </div>
                  ) : timeState?.phase === "upcoming" ? (
                    <div className={styles.notice} role="status">
                      Zadanie zostanie odblokowane{" "}
                      <strong>
                        {formatStudentDateTime(task.stage.startsAt)}
                      </strong>
                      .
                    </div>
                  ) : !deadlineOpen || timeState?.phase === "closed" ? (
                    <div className={styles.error} role="alert">
                      Czas na przesłanie rozwiązania minął (
                      {formatStudentDateTime(task.stage.endsAt)}). Wysyłka została
                      zablokowana.
                    </div>
                  ) : null}

                  <form className={styles.form} onSubmit={handleSubmit}>
                    <div
                      className={`${styles.dropzone} ${
                        isDragging ? styles.dropzoneActive : ""
                      } ${!canSend || submitting ? styles.dropzoneDisabled : ""}`}
                      role="button"
                      tabIndex={canSend && !submitting ? 0 : -1}
                      aria-label="Strefa przesyłania pliku z rozwiązaniem"
                      onClick={() => {
                        if (canSend && !submitting) {
                          fileInputRef.current?.click();
                        }
                      }}
                      onKeyDown={(event) => {
                        if (
                          (event.key === "Enter" || event.key === " ") &&
                          canSend &&
                          !submitting
                        ) {
                          event.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }}
                      onDragEnter={(event) => {
                        event.preventDefault();
                        if (canSend && !submitting) setIsDragging(true);
                      }}
                      onDragOver={(event) => {
                        event.preventDefault();
                        if (canSend && !submitting) setIsDragging(true);
                      }}
                      onDragLeave={(event) => {
                        event.preventDefault();
                        setIsDragging(false);
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        setIsDragging(false);
                        if (!canSend || submitting) return;
                        const dropped = event.dataTransfer.files?.[0] ?? null;
                        handleChosenFile(dropped);
                      }}
                    >
                      <input
                        ref={fileInputRef}
                        id="solution-file-input"
                        type="file"
                        aria-label="Plik z rozwiązaniem"
                        accept={SOLUTION_ACCEPT_ATTRIBUTE}
                        className={styles.fileInputHidden}
                        disabled={!canSend || submitting}
                        onChange={(event) => {
                          const chosen = event.target.files?.[0] ?? null;
                          handleChosenFile(chosen);
                        }}
                      />
                      <span className={styles.dropzoneTitle}>
                        Przeciągnij i upuść plik tutaj lub kliknij, aby wybrać
                      </span>
                      <span className={styles.dropzoneHint}>
                        Dozwolone formaty: PDF, JPG, PNG · maksymalny rozmiar: 10
                        MB
                      </span>
                    </div>

                    {selectedFile && (
                      <div className={styles.selectedFileCard}>
                        <div>
                          <strong>{selectedFile.name}</strong>
                          <div className={styles.selectedFileMeta}>
                            {formatFileSize(selectedFile.size)}
                          </div>
                        </div>
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          disabled={submitting}
                          onClick={() => {
                            setSelectedFile(null);
                            if (fileInputRef.current) {
                              fileInputRef.current.value = "";
                            }
                          }}
                        >
                          Usuń plik
                        </button>
                      </div>
                    )}

                    <label className={styles.fieldLabel}>
                      {task.type === "SHORT_ANSWER"
                        ? "Odpowiedź tekstowa / liczbowa"
                        : "Komentarz lub odpowiedź dodatkowa (opcjonalnie)"}
                      <textarea
                        className={styles.textarea}
                        rows={task.type === "SHORT_ANSWER" ? 2 : 3}
                        maxLength={2000}
                        disabled={!canSend || submitting}
                        value={answerText}
                        onChange={(event) => setAnswerText(event.target.value)}
                        placeholder={
                          task.type === "SHORT_ANSWER"
                            ? "Wpisz wynik lub krótką odpowiedź..."
                            : "Dodaj opis lub komentarz do załączonego pliku..."
                        }
                      />
                    </label>

                    {formError && (
                      <div className={styles.error} role="alert">
                        {formError}
                      </div>
                    )}

                    {successMessage && (
                      <div className={styles.successNotice} role="status">
                        {successMessage}
                      </div>
                    )}

                    <div>
                      <button
                        type="submit"
                        className={styles.primaryButton}
                        disabled={!canSend || submitting}
                      >
                        {submitting
                          ? "Wysyłanie..."
                          : "Wyślij rozwiązanie"}
                      </button>
                    </div>
                  </form>
                </section>

                {/* Historia wysyłek */}
                <section className={styles.card}>
                  <h2>Historia wysyłek</h2>

                  {submissionsUnavailable && submissions.length === 0 ? (
                    <p className={styles.muted}>
                      Historia wysyłek będzie dostępna po uruchomieniu zapisu
                      rozwiązań po stronie serwera.
                    </p>
                  ) : submissions.length === 0 ? (
                    <p className={styles.muted}>
                      Twoja drużyna nie wysłała jeszcze żadnego rozwiązania dla
                      tego zadania.
                    </p>
                  ) : (
                    <ul className={styles.historyList}>
                      {submissions.map((item, index) => (
                        <li key={item.id} className={styles.historyItem}>
                          <div className={styles.historyTop}>
                            <strong>
                              Wersja #{submissions.length - index} ·{" "}
                              {formatStudentDateTime(item.submittedAt)}
                            </strong>
                            <span
                              className={`${styles.badge} ${
                                item.status === "GRADED"
                                  ? styles.badgeOpen
                                  : item.status === "SUBMITTED"
                                    ? styles.badgeSubmitted
                                    : styles.badgeUpcoming
                              }`}
                            >
                              {submissionStatusLabel(item.status)}
                            </span>
                          </div>

                          {item.fileName && (
                            <div className={styles.mutedSmall}>
                              Plik: <strong>{item.fileName}</strong>
                              {item.fileSize
                                ? ` (${formatFileSize(item.fileSize)})`
                                : ""}
                            </div>
                          )}

                          {item.answerText && (
                            <div className={styles.mutedSmall}>
                              Odpowiedź: {item.answerText}
                            </div>
                          )}

                          {item.submittedBy && (
                            <div className={styles.mutedSmall}>
                              Przesłał(a): {item.submittedBy.firstName}
                              {item.submittedBy.login
                                ? ` (${item.submittedBy.login})`
                                : ""}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              {/* Pasek boczny: status zgłoszenia */}
              <aside className={styles.card}>
                <h2>Status zgłoszenia</h2>
                <dl className={styles.summaryList}>
                  <div className={styles.summaryRow}>
                    <dt>Aktualny status</dt>
                    <dd>
                      <span
                        className={`${styles.badge} ${
                          currentStatus === "GRADED"
                            ? styles.badgeOpen
                            : currentStatus === "SUBMITTED"
                              ? styles.badgeSubmitted
                              : styles.badgeUpcoming
                        }`}
                      >
                        {submissionStatusLabel(currentStatus)}
                      </span>
                    </dd>
                  </div>

                  <div className={styles.summaryRow}>
                    <dt>Drużyna</dt>
                    <dd>{profile?.team?.name ?? "Brak drużyny"}</dd>
                  </div>

                  <div className={styles.summaryRow}>
                    <dt>Liczba wysłanych wersji</dt>
                    <dd>{submissions.length}</dd>
                  </div>

                  {latestSubmission && (
                    <>
                      <div className={styles.summaryRow}>
                        <dt>Ostatnia wysyłka</dt>
                        <dd>
                          {formatStudentDateTime(latestSubmission.submittedAt)}
                        </dd>
                      </div>
                      {latestSubmission.fileName && (
                        <div className={styles.summaryRow}>
                          <dt>Załączony plik</dt>
                          <dd>{latestSubmission.fileName}</dd>
                        </div>
                      )}
                      {latestSubmission.score !== undefined &&
                        latestSubmission.score !== null && (
                          <div className={styles.summaryRow}>
                            <dt>Wynik</dt>
                            <dd>
                              {latestSubmission.score} / {task.maxPoints} pkt
                            </dd>
                          </div>
                        )}
                    </>
                  )}
                </dl>
              </aside>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
