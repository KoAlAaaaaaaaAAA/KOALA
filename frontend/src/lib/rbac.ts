export type UserRole =
  | "STUDENT"
  | "TEACHER"
  | "JURY"
  | "ORGANIZER"
  | "CONTENT_EDITOR"
  | "ADMIN";

export const ALL_USER_ROLES: ReadonlyArray<UserRole> = [
  "ADMIN",
  "ORGANIZER",
  "CONTENT_EDITOR",
  "JURY",
  "TEACHER",
  "STUDENT",
];

/** Role możliwe do nadawania/odbierania w panelu administratora. */
export const MANAGEABLE_ROLES: ReadonlyArray<UserRole> = [
  "ADMIN",
  "ORGANIZER",
  "CONTENT_EDITOR",
  "JURY",
  "TEACHER",
];

export type RoleBearingUser = {
  role?: string | null;
  roles?: ReadonlyArray<string> | null;
};

const VALID_ROLES = new Set<string>(ALL_USER_ROLES);

export function isUserRole(value: string): value is UserRole {
  return VALID_ROLES.has(value);
}

export function getUserRoles(user?: RoleBearingUser | null): UserRole[] {
  if (!user) return [];

  const fromArray = Array.isArray(user.roles)
    ? user.roles.filter((r): r is UserRole => isUserRole(r))
    : [];

  if (fromArray.length > 0) {
    return Array.from(new Set(fromArray));
  }

  if (user.role && isUserRole(user.role)) {
    return [user.role];
  }

  return [];
}

export function hasAnyRole(
  user: RoleBearingUser | null | undefined,
  allowed: ReadonlyArray<UserRole>,
): boolean {
  const userRoles = getUserRoles(user);
  return allowed.some((role) => userRoles.includes(role));
}

/**
 * Zwraca domyślną ścieżkę dashboardu dla roli użytkownika.
 * Kolejność priorytetów ma znaczenie przy kontach z wieloma rolami.
 */
export function getDefaultDashboardForUser(
  user?: RoleBearingUser | null,
): string {
  const roles = getUserRoles(user);

  if (roles.includes("ADMIN")) return "/admin";
  if (roles.includes("ORGANIZER")) return "/organizer";
  if (roles.includes("CONTENT_EDITOR")) return "/organizer/tasks";
  if (roles.includes("JURY")) return "/jury";
  if (roles.includes("STUDENT")) return "/student/dashboard";
  return "/dashboard";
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
