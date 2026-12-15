import { describe, expect, it } from 'vitest';
import {
  getDefaultDashboardForUser,
  getUserRoles,
  hasAnyRole,
  roleLabel,
} from '@/lib/rbac';

describe('RBAC – role i przekierowania', () => {
  it.each([
    [{ role: 'ADMIN' }, '/admin'],
    [{ role: 'ORGANIZER' }, '/organizer'],
    [{ role: 'CONTENT_EDITOR' }, '/organizer/tasks'],
    [{ role: 'JURY' }, '/jury'],
    [{ role: 'STUDENT' }, '/student/dashboard'],
    [{ role: 'TEACHER' }, '/dashboard'],
    [{ roles: ['TEACHER', 'ORGANIZER'] }, '/organizer'],
    [{ roles: ['JURY', 'ADMIN'] }, '/admin'],
  ])('kieruje użytkownika %o na %s', (user, expected) => {
    expect(getDefaultDashboardForUser(user)).toBe(expected);
  });

  it('łączy role z tablicy i pojedynczego pola bez duplikatów', () => {
    expect(getUserRoles({ role: 'TEACHER', roles: ['ORGANIZER', 'TEACHER', 'ORGANIZER'] })).toEqual([
      'ORGANIZER',
      'TEACHER',
    ]);
    expect(hasAnyRole({ roles: ['JURY'] }, ['JURY', 'ADMIN'])).toBe(true);
    expect(hasAnyRole({ role: 'TEACHER' }, ['ADMIN'])).toBe(false);
  });

  it('zwraca polskie etykiety ról', () => {
    expect(roleLabel('ORGANIZER')).toBe('Organizator');
    expect(roleLabel('JURY')).toBe('Jury');
    expect(roleLabel('ADMIN')).toBe('Administrator');
  });
});
