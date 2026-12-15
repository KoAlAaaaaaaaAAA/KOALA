import type { TaskSubmissionStatus } from "@/lib/koala-types";

export const MAX_SOLUTION_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_SOLUTION_EXTENSIONS = [
  ".pdf",
  ".jpg",
  ".jpeg",
  ".png",
] as const;

export const ALLOWED_SOLUTION_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

export const SOLUTION_ACCEPT_ATTRIBUTE =
  ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

export type FileLike = {
  name: string;
  size: number;
  type?: string;
};

/**
 * Waliduje plik rozwiązania przed wysłaniem (typ oraz limit 10 MB).
 * Zwraca komunikat błędu po polsku albo null, jeśli plik jest poprawny.
 */
export function validateSolutionFile(file: FileLike): string | null {
  const lowerName = file.name.trim().toLowerCase();
  const hasAllowedExtension = ALLOWED_SOLUTION_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext),
  );
  const mime = (file.type ?? "").trim().toLowerCase();
  const hasAllowedMime =
    !mime ||
    (ALLOWED_SOLUTION_MIME_TYPES as ReadonlyArray<string>).includes(mime);

  if (!hasAllowedExtension || !hasAllowedMime) {
    return "Nieobsługiwany format pliku. Dozwolone są pliki PDF, JPG oraz PNG.";
  }

  if (file.size <= 0) {
    return "Wybrany plik jest pusty.";
  }

  if (file.size > MAX_SOLUTION_FILE_BYTES) {
    return "Plik jest za duży. Maksymalny dopuszczalny rozmiar to 10 MB.";
  }

  return null;
}

export function formatFileSize(bytes?: number | null): string {
  if (bytes === null || bytes === undefined || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export type StageTimePhase = "upcoming" | "open" | "closed" | "unscheduled";

export type StageTimeState = {
  phase: StageTimePhase;
  canSubmit: boolean;
  targetTimestampMs: number | null;
  remainingMs: number | null;
};

export function getStageTimeState(
  stage: { startsAt: string | null; endsAt: string | null },
  nowMs: number,
  published = true,
): StageTimeState {
  const startsMs = stage.startsAt ? Date.parse(stage.startsAt) : Number.NaN;
  const endsMs = stage.endsAt ? Date.parse(stage.endsAt) : Number.NaN;
  const hasStart = !Number.isNaN(startsMs);
  const hasEnd = !Number.isNaN(endsMs);

  if (hasStart && nowMs < startsMs) {
    return {
      phase: "upcoming",
      canSubmit: false,
      targetTimestampMs: startsMs,
      remainingMs: startsMs - nowMs,
    };
  }

  if (hasEnd && nowMs >= endsMs) {
    return {
      phase: "closed",
      canSubmit: false,
      targetTimestampMs: endsMs,
      remainingMs: 0,
    };
  }

  if (!hasStart && !hasEnd) {
    return {
      phase: published ? "open" : "unscheduled",
      canSubmit: published,
      targetTimestampMs: null,
      remainingMs: null,
    };
  }

  return {
    phase: "open",
    canSubmit: published,
    targetTimestampMs: hasEnd ? endsMs : null,
    remainingMs: hasEnd ? Math.max(0, endsMs - nowMs) : null,
  };
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  if (days > 0) {
    const dayWord = days === 1 ? "dzień" : "dni";
    return `${days} ${dayWord} ${hh}:${mm}:${ss}`;
  }

  return `${hh}:${mm}:${ss}`;
}

export function submissionStatusLabel(status?: TaskSubmissionStatus): string {
  switch (status) {
    case "SUBMITTED":
      return "Rozwiązanie wysłane";
    case "GRADED":
      return "Ocenione";
    case "SUPERSEDED":
      return "Zastąpione nowszą wersją";
    case "NOT_SUBMITTED":
    default:
      return "Nie wysłano";
  }
}

export function formatStudentDateTime(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("pl-PL", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
