"use client";

import { useEffect, useState } from "react";
import {
  formatCountdown,
  formatStudentDateTime,
  getStageTimeState,
} from "./submission-helpers";
import styles from "../student-tasks.module.css";

type StageCountdownProps = {
  startsAt: string | null;
  endsAt: string | null;
  published?: boolean;
  onDeadlineStateChange?: (canSubmit: boolean) => void;
};

const URGENT_THRESHOLD_MS = 15 * 60 * 1000;

export function StageCountdown({
  startsAt,
  endsAt,
  published = true,
  onDeadlineStateChange,
}: StageCountdownProps) {
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const initial = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, []);

  const state =
    nowMs === null
      ? null
      : getStageTimeState({ startsAt, endsAt }, nowMs, published);

  useEffect(() => {
    if (state) {
      onDeadlineStateChange?.(state.canSubmit);
    }
  }, [state, onDeadlineStateChange]);

  if (!state) {
    return (
      <div className={`${styles.countdownBox} ${styles.countdownUpcoming}`}>
        <span className={styles.countdownLabel}>Czas etapu</span>
        <strong className={styles.countdownClock}>--:--:--</strong>
        <span className={styles.countdownMeta}>Sprawdzanie terminu...</span>
      </div>
    );
  }

  if (state.phase === "upcoming" && state.remainingMs !== null) {
    return (
      <div className={`${styles.countdownBox} ${styles.countdownUpcoming}`}>
        <span className={styles.countdownLabel}>Odblokowanie zadania za</span>
        <strong className={styles.countdownClock}>
          {formatCountdown(state.remainingMs)}
        </strong>
        <span className={styles.countdownMeta}>
          Start etapu: {formatStudentDateTime(startsAt)}
        </span>
      </div>
    );
  }

  if (state.phase === "closed") {
    return (
      <div className={`${styles.countdownBox} ${styles.countdownClosed}`}>
        <span className={styles.countdownLabel}>Termin etapu upłynął</span>
        <strong className={styles.countdownClock}>00:00:00</strong>
        <span className={styles.countdownMeta}>
          Koniec etapu: {formatStudentDateTime(endsAt)}
        </span>
      </div>
    );
  }

  if (state.phase === "unscheduled") {
    return (
      <div className={`${styles.countdownBox} ${styles.countdownUpcoming}`}>
        <span className={styles.countdownLabel}>Etap nieaktywny</span>
        <span className={styles.countdownMeta}>
          Zadanie czeka na uruchomienie etapu przez organizatora.
        </span>
      </div>
    );
  }

  const isUrgent =
    state.remainingMs !== null && state.remainingMs <= URGENT_THRESHOLD_MS;

  return (
    <div
      className={`${styles.countdownBox} ${
        isUrgent ? styles.countdownUrgent : styles.countdownOpen
      }`}
    >
      <span className={styles.countdownLabel}>
        {state.remainingMs !== null
          ? "Pozostały czas na wysłanie"
          : "Etap aktywny"}
      </span>
      <strong className={styles.countdownClock}>
        {state.remainingMs !== null
          ? formatCountdown(state.remainingMs)
          : "Bez limitu czasu"}
      </strong>
      {endsAt && (
        <span className={styles.countdownMeta}>
          Termin końcowy: {formatStudentDateTime(endsAt)}
        </span>
      )}
    </div>
  );
}
