import { describe, expect, it } from 'vitest';
import { Role } from '../generated/prisma/client.js';
import { primaryRole, sortRoles } from './role-priority.js';

describe('role-priority (KOALA-149)', () => {
  it('wybiera najważniejszą rolę jako główną', () => {
    expect(primaryRole([Role.TEACHER, Role.JURY])).toBe(Role.JURY);
    expect(primaryRole([Role.TEACHER, Role.ADMIN, Role.ORGANIZER])).toBe(
      Role.ADMIN,
    );
    expect(primaryRole([])).toBeUndefined();
  });

  it('porządkuje role i usuwa powtórzenia', () => {
    expect(sortRoles([Role.TEACHER, Role.ORGANIZER, Role.TEACHER])).toEqual([
      Role.ORGANIZER,
      Role.TEACHER,
    ]);
  });
});
