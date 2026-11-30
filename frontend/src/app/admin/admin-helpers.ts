import type { AccountStatus, TeamStatus } from "@/lib/koala-types";

export function formatFullName(
  firstName?: string | null,
  lastName?: string | null,
  fallback = "Brak danych",
): string {
  const full = [firstName, lastName].filter(Boolean).join(" ").trim();
  return full || fallback;
}

export function formatSchool(
  schoolName?: string | null,
  schoolCity?: string | null,
): string {
  const parts = [schoolName?.trim(), schoolCity?.trim()].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "Brak danych o szkole";
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("pl-PL", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function roleLabel(role: string): string {
  switch (role) {
    case "TEACHER":
      return "Nauczyciel";
    case "STUDENT":
      return "Uczeń";
    case "ADMIN":
      return "Administrator";
    case "JURY":
      return "Jury";
    case "ORGANIZER":
      return "Organizator";
    case "CONTENT_EDITOR":
      return "Redaktor treści";
    default:
      return role;
  }
}

export function accountStatusLabel(status: AccountStatus): string {
  switch (status) {
    case "ACTIVE":
      return "Aktywne";
    case "UNVERIFIED":
      return "Niezweryfikowane";
    case "DEACTIVATED":
      return "Dezaktywowane";
  }
}

export function teamStatusLabel(status: TeamStatus): string {
  switch (status) {
    case "COMPLETE":
      return "Kompletna";
    case "INCOMPLETE":
      return "Niekompletna";
    case "DEACTIVATED":
      return "Dezaktywowana";
  }
}

export function membersCountWord(count: number): string {
  if (count === 1) return "uczeń";
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return "uczniów";
  }
  return "uczniów";
}
