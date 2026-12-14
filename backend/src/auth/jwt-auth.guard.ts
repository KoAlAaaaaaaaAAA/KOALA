import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import type { Role } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccountDeactivatedException } from './account-deactivated.exception.js';
import type { AuthUser, JwtPayload } from './jwt-payload.js';
import {
  ALLOW_PENDING_PASSWORD_CHANGE_KEY,
  ROLES_KEY,
} from './roles.decorator.js';

export type AuthenticatedRequest = Request & { user: AuthUser };

/**
 * Wymaga nagłówka `Authorization: Bearer <token>` z ważnym tokenem JWT.
 * Sprawdza też role z `@Roles(...)`, blokuje konta, które muszą
 * najpierw zmienić hasło jednorazowe, oraz konta dezaktywowane.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) { }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    if (type !== 'Bearer' || !token) {
      throw new UnauthorizedException('Brak tokenu dostępowego.');
    }
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException('Token jest nieprawidłowy lub wygasł.');
    }

    // Token jest bezstanowy, więc stan konta sprawdzamy w bazie: usunięte
    // albo dezaktywowane przez administratora konto (lub opiekun ucznia)
    // traci dostęp od razu, a nie dopiero po wygaśnięciu tokenu (KOALA-91).
    const account = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        role: true,
        roles: true,
        deactivatedAt: true,
        mustChangePassword: true,
        team: { select: { teacher: { select: { deactivatedAt: true } } } },
      },
    });
    if (!account) {
      throw new UnauthorizedException(
        'Sesja wygasła lub konto nie istnieje. Zaloguj się ponownie.',
      );
    }
    if (account.deactivatedAt || account.team?.teacher.deactivatedAt) {
      throw new AccountDeactivatedException();
    }

    const requiresPasswordChange = Boolean(
      payload.pwdChange || account.mustChangePassword,
    );

    // Role z bazy – zmiana ról przez administratora działa natychmiast
    // (KOALA-149/150), bez ponownego logowania.
    const accountRoles = rolesOf(account);
    request.user = {
      sub: payload.sub,
      role: account.role,
      roles: accountRoles,
      email: payload.email ?? null,
      login: payload.login ?? null,
      ...(requiresPasswordChange ? { pwdChange: true } : {}),
    };

    const targets = [context.getHandler(), context.getClass()];
    if (
      requiresPasswordChange &&
      !this.reflector.getAllAndOverride<boolean>(
        ALLOW_PENDING_PASSWORD_CHANGE_KEY,
        targets,
      )
    ) {
      throw new ForbiddenException({
        message: 'Najpierw zmień hasło jednorazowe na własne.',
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
    }

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      targets,
    );
    // Wystarczy jedna z wymaganych ról, np. nauczyciel z rolą jurora
    // ma dostęp do endpointów obu ról (KOALA-150).
    if (roles?.length && !roles.some((role) => accountRoles.includes(role))) {
      throw new ForbiddenException('Brak uprawnień do tego zasobu.');
    }
    return true;
  }
}

/** Wszystkie role konta; konto bez listy ról ma tylko rolę główną. */
function rolesOf(account: { role: Role; roles?: Role[] | null }): Role[] {
  return account.roles?.length ? account.roles : [account.role];
}
