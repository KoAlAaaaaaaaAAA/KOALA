"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { stageKindLabel, taskTypeLabel } from "@/app/organizer/tasks/task-helpers";
import { ApiError, apiJson } from "@/lib/koala-client";
import type {
  EditionStageKind,
  PaginatedTasks,
  StudentProfile,
  StudentTaskItem,
} from "@/lib/koala-types";
import { StageCountdown } from "./stage-countdown";
import {
  formatStudentDateTime,
  getStageTimeState,
  submissionStatusLabel,
} from "./submission-helpers";
import styles from "../student-tasks.module.css";

export default function StudentTasksPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [tasks, setTasks] = useState<StudentTaskItem[]>([]);
  const [stageFilter, setStageFilter] = useState<"" | EditionStageKind>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;

    Promise.all([
      apiJson<StudentProfile>("/api/student/me"),
      apiJson<PaginatedTasks | StudentTaskItem[]>(
        "/api/student/tasks?limit=50",
      ),
    ])
      .then(([profileData, tasksData]) => {
        if (!active) return;
        setNowMs(Date.now());
        setProfile(profileData);
        const items = Array.isArray(tasksData)
          ? tasksData
          : Array.isArray(tasksData?.items)
            ? (tasksData.items as StudentTaskItem[])
            : [];
        setTasks(items);
      })
      .catch((err: Error) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace("/student/login");
          return;
        }
        if (
          err instanceof ApiError &&
          err.status === 403 &&
          err.code === "ACCOUNT_DEACTIVATED"
        ) {
          router.replace("/student/login?reason=deactivated");
          return;
        }
        if (
          err instanceof ApiError &&
          err.status === 403 &&
          err.code === "PASSWORD_CHANGE_REQUIRED"
        ) {
          router.replace("/student/set-password");
          return;
        }
        setError(err.message || "Nie udało się pobrać listy zadań.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [router]);

  const teamCategory = profile?.team?.categoryName;
  const categoryTasks = teamCategory
    ? tasks.filter((task) => task.category.name === teamCategory)
    : tasks;

  const visibleTasks = (categoryTasks.length > 0 ? categoryTasks : tasks).filter(
    (task) => (!stageFilter ? true : task.stage.kind === stageFilter),
  );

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
        <div className={styles.topRow}>
          <div>
            <p className={styles.eyebrow}>Panel ucznia</p>
            <h1 className={styles.title}>Zadania konkursowe</h1>
            <p className={styles.subtitle}>
              {profile?.team
                ? `Drużyna ${profile.team.name} · Kategoria: ${profile.team.categoryName}`
                : "Przeglądaj zadania przypisane do aktywnego etapu konkursu."}
            </p>
          </div>

          <label className={styles.fieldLabel}>
            Etap konkursu
            <select
              className={styles.textarea}
              style={{ minWidth: 210, padding: "9px 12px" }}
              value={stageFilter}
              onChange={(event) =>
                setStageFilter(event.target.value as "" | EditionStageKind)
              }
            >
              <option value="">Wszystkie etapy</option>
              <option value="STAGE_I_SERIES_1">Etap I – seria 1</option>
              <option value="STAGE_I_SERIES_2">Etap I – seria 2</option>
              <option value="STAGE_II">Etap II</option>
              <option value="STAGE_III">Etap III (finał)</option>
            </select>
          </label>
        </div>

        {loading && <p className={styles.muted}>Ładowanie zadań...</p>}

        {error && (
          <div role="alert" className={styles.error}>
            {error}
          </div>
        )}

        {!loading && !error && !profile?.team && (
          <div className={styles.notice} role="status">
            Nie jesteś aktualnie przypisany do drużyny w aktywnej edycji, więc
            wysyłanie rozwiązań jest zablokowane.
          </div>
        )}

        {!loading && !error && visibleTasks.length === 0 && (
          <section className={styles.card}>
            <h2>Brak dostępnych zadań</h2>
            <p className={styles.muted}>
              Zadania odblokowują się automatycznie wraz z rozpoczęciem etapu
              konkursowego.
            </p>
          </section>
        )}

        {!loading && !error && visibleTasks.length > 0 && (
          <div className={styles.taskList}>
            {visibleTasks.map((task) => {
              const timeState =
                nowMs === null
                  ? {
                      phase: "upcoming" as const,
                      canSubmit: false,
                      targetTimestampMs: null,
                      remainingMs: null,
                    }
                  : getStageTimeState(task.stage, nowMs, task.published);

              return (
                <article key={task.id} className={styles.taskCard}>
                  <div className={styles.taskCardHeader}>
                    <div>
                      <h2 className={styles.taskCardTitle}>{task.title}</h2>
                      <div className={styles.badgesRow}>
                        <span
                          className={`${styles.badge} ${
                            timeState.phase === "open"
                              ? styles.badgeOpen
                              : timeState.phase === "closed"
                                ? styles.badgeClosed
                                : styles.badgeUpcoming
                          }`}
                        >
                          {timeState.phase === "open"
                            ? "Otwarte do wysyłki"
                            : timeState.phase === "closed"
                              ? "Czas minął"
                              : "Oczekuje na odblokowanie"}
                        </span>

                        {task.submissionStatus && (
                          <span
                            className={`${styles.badge} ${styles.badgeSubmitted}`}
                          >
                            {submissionStatusLabel(task.submissionStatus)}
                          </span>
                        )}
                      </div>
                    </div>

                    <StageCountdown
                      startsAt={task.stage.startsAt}
                      endsAt={task.stage.endsAt}
                      published={task.published}
                    />
                  </div>

                  <p className={styles.taskContent}>{task.content}</p>

                  <div className={styles.metaRow}>
                    <span>
                      <strong>Etap:</strong> {stageKindLabel(task.stage.kind)}
                    </span>
                    <span>
                      <strong>Kategoria:</strong> {task.category.name}
                    </span>
                    <span>
                      <strong>Typ:</strong> {taskTypeLabel(task.type)}
                    </span>
                    <span>
                      <strong>Maks. punktów:</strong> {task.maxPoints}
                    </span>
                    {task.stage.endsAt && (
                      <span>
                        <strong>Termin:</strong>{" "}
                        {formatStudentDateTime(task.stage.endsAt)}
                      </span>
                    )}
                  </div>

                  <div>
                    <Link
                      href={`/student/tasks/${task.id}`}
                      className={styles.primaryButton}
                    >
                      {timeState.canSubmit
                        ? "Prześlij rozwiązanie →"
                        : "Zobacz szczegóły zadania →"}
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
