import { Role } from '../generated/prisma/client.js';

/**
 * Kolejność ról od „najważniejszej” (KOALA-149/150). Pierwsza rola konta
 * z tej listy jest jego rolą główną i wyznacza domyślny panel po zalogowaniu.
 */
export const ROLE_PRIORITY: readonly Role[] = [
  Role.ADMIN,
  Role.ORGANIZER,
  Role.CONTENT_EDITOR,
  Role.JURY,
  Role.TEACHER,
  Role.STUDENT,
];

/** Role uporządkowane według priorytetu, bez powtórzeń. */
export function sortRoles(roles: readonly Role[]): Role[] {
  return ROLE_PRIORITY.filter((role) => roles.includes(role));
}

/** Rola główna dla zestawu ról (pierwsza według priorytetu). */
export function primaryRole(roles: readonly Role[]): Role | undefined {
  return ROLE_PRIORITY.find((role) => roles.includes(role));
}
