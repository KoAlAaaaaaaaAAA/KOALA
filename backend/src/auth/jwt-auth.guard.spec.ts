import {
  type ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { JwtService } from '@nestjs/jwt';
import { vi } from 'vitest';
import { Role } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AccountDeactivatedException } from './account-deactivated.exception.js';
import { type AuthenticatedRequest, JwtAuthGuard } from './jwt-auth.guard.js';
import type { JwtPayload } from './jwt-payload.js';
import {
  ALLOW_PENDING_PASSWORD_CHANGE_KEY,
  ROLES_KEY,
} from './roles.decorator.js';

/**
 * JwtAuthGuard: token, stan konta w bazie, hasło jednorazowe i role
 * (m.in. edycje konkursu tylko dla organizatora i administratora – KOALA-95).
 */
describe('JwtAuthGuard', () => {
  const payload: JwtPayload = {
    sub: 'user-1',
    role: Role.TEACHER,
    email: 'anna@example.com',
    login: null,
  };
  const activeAccount = {
    role: Role.TEACHER,
    deactivatedAt: null,
    mustChangePassword: false,
    team: null,
  };

  function setup(opts: {
    authorization?: string;
    verify?: () => Promise<JwtPayload>;
    account?: unknown;
    metadata?: Record<string, unknown>;
  }) {
    const request = {
      headers: { authorization: opts.authorization },
    } as unknown as AuthenticatedRequest;
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => 'handler',
      getClass: () => 'class',
    } as unknown as ExecutionContext;
    const jwt = {
      verifyAsync: vi.fn(opts.verify ?? (() => Promise.resolve(payload))),
    } as unknown as JwtService;
    const findUnique = vi
      .fn()
      .mockResolvedValue('account' in opts ? opts.account : activeAccount);
    const prisma = { user: { findUnique } } as unknown as PrismaService;
    const reflector = {
      getAllAndOverride: vi.fn((key: string) => opts.metadata?.[key]),
    } as unknown as Reflector;
    const guard = new JwtAuthGuard(jwt, reflector, prisma);
    return { guard, context, request, findUnique };
  }

  it.each([undefined, 'Basic abc', 'Bearer', 'Bearer '])(
    'bez poprawnego nagłówka Bearer (%s) → 401',
    async (authorization) => {
      const { guard, context } = setup({ authorization });
      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
    },
  );

  it('nieważny lub wygasły token → 401', async () => {
    const { guard, context } = setup({
      authorization: 'Bearer zly',
      verify: () => Promise.reject(new Error('jwt expired')),
    });
    await expect(guard.canActivate(context)).rejects.toThrow(
      'Token jest nieprawidłowy lub wygasł.',
    );
  });

  it('usunięte konto → 401', async () => {
    const { guard, context } = setup({
      authorization: 'Bearer ok',
      account: null,
    });
    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('dezaktywowane konto → ACCOUNT_DEACTIVATED', async () => {
    const { guard, context } = setup({
      authorization: 'Bearer ok',
      account: { ...activeAccount, deactivatedAt: new Date() },
    });
    await expect(guard.canActivate(context)).rejects.toThrow(
      AccountDeactivatedException,
    );
  });

  it('poprawny token dołącza użytkownika z rolą z bazy (nie z tokenu)', async () => {
    const { guard, context, request, findUnique } = setup({
      authorization: 'Bearer ok',
      account: { ...activeAccount, role: Role.ORGANIZER },
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'user-1' } }),
    );
    expect(request.user).toEqual({
      sub: 'user-1',
      role: Role.ORGANIZER,
      roles: [Role.ORGANIZER],
      email: 'anna@example.com',
      login: null,
    });
  });

  it('konto z kilkoma rolami ma dostęp do endpointów każdej z nich (KOALA-150)', async () => {
    const { guard, context, request } = setup({
      authorization: 'Bearer ok',
      account: {
        ...activeAccount,
        role: Role.JURY,
        roles: [Role.JURY, Role.TEACHER],
      },
      metadata: { [ROLES_KEY]: [Role.TEACHER] },
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user.roles).toEqual([Role.JURY, Role.TEACHER]);
  });

  it('brak żadnej z wymaganych ról → 403', async () => {
    const { guard, context } = setup({
      authorization: 'Bearer ok',
      account: {
        ...activeAccount,
        role: Role.JURY,
        roles: [Role.JURY, Role.TEACHER],
      },
      metadata: { [ROLES_KEY]: [Role.ADMIN, Role.ORGANIZER] },
    });
    await expect(guard.canActivate(context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('hasło jednorazowe blokuje endpointy bez @AllowPendingPasswordChange', async () => {
    const { guard, context } = setup({
      authorization: 'Bearer ok',
      verify: () => Promise.resolve({ ...payload, pwdChange: true }),
    });
    const error = await guard.canActivate(context).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as ForbiddenException).getResponse()).toMatchObject({
      code: 'PASSWORD_CHANGE_REQUIRED',
    });
  });

  it('hasło jednorazowe przepuszcza endpoint zmiany hasła i oznacza użytkownika', async () => {
    const { guard, context, request } = setup({
      authorization: 'Bearer ok',
      verify: () => Promise.resolve({ ...payload, pwdChange: true }),
      metadata: { [ALLOW_PENDING_PASSWORD_CHANGE_KEY]: true },
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user.pwdChange).toBe(true);
  });

  it.each([
    [Role.ORGANIZER, true],
    [Role.ADMIN, true],
    [Role.TEACHER, false],
    [Role.STUDENT, false],
  ])(
    'endpoint edycji (ORGANIZER, ADMIN): rola %s → dostęp %s',
    async (role, allowed) => {
      const { guard, context } = setup({
        authorization: 'Bearer ok',
        account: { ...activeAccount, role },
        metadata: { [ROLES_KEY]: [Role.ORGANIZER, Role.ADMIN] },
      });
      const result = guard.canActivate(context);
      if (allowed) await expect(result).resolves.toBe(true);
      else
        await expect(result).rejects.toThrow('Brak uprawnień do tego zasobu.');
    },
  );
});
