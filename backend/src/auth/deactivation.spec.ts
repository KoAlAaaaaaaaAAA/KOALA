import { BadRequestException, type ExecutionContext, ForbiddenException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Reflector } from '@nestjs/core';
import type { JwtService } from '@nestjs/jwt';
import { vi } from 'vitest';
import { AdminService } from '../admin/admin.service.js';
import { Role } from '../generated/prisma/client.js';
import type { MailService } from '../mail/mail.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { EditionsService } from '../editions/editions.service.js';
import { StudentsService } from '../students/students.service.js';
import type { UsersService } from '../users/users.service.js';
import { AccountDeactivatedException } from './account-deactivated.exception.js';
import { AuthService } from './auth.service.js';
import { EmailVerificationService } from './email-verification.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { hashPassword } from './password.js';
import {
  InvalidResetLinkException,
  PasswordResetService,
} from './password-reset.service.js';

describe('Dezaktywacja opiekuna, reset hasła i logika panelu admina', () => {
  describe('AuthService.loginStudent', () => {
    it('blokuje logowanie ucznia, gdy jego opiekun jest dezaktywowany', async () => {
      const passwordHash = await hashPassword('Start2026!');
      const users = {
        findByLoginWithTeacher: vi.fn().mockResolvedValue({
          id: 'student-1',
          login: 'ola.a1',
          firstName: 'Ola',
          role: Role.STUDENT,
          passwordHash,
          mustChangePassword: false,
          deactivatedAt: null,
          team: { teacher: { deactivatedAt: new Date() } },
        }),
      } as unknown as UsersService;
      const signAsync = vi.fn();
      const jwt = { signAsync } as unknown as JwtService;
      const emailVerification = {} as unknown as EmailVerificationService;

      const auth = new AuthService(users, jwt, emailVerification);
      await expect(
        auth.loginStudent({ login: 'ola.a1', password: 'Start2026!' }),
      ).rejects.toThrow(AccountDeactivatedException);
      expect(signAsync).not.toHaveBeenCalled();
    });
  });

  describe('JwtAuthGuard', () => {
    it('odrzuca aktywny token ucznia, gdy opiekun jest dezaktywowany', async () => {
      const jwt = {
        verifyAsync: vi
          .fn()
          .mockResolvedValue({ sub: 'student-1', role: Role.STUDENT }),
      } as unknown as JwtService;
      const reflector = {
        getAllAndOverride: vi.fn().mockReturnValue(undefined),
      } as unknown as Reflector;
      const prisma = {
        user: {
          findUnique: vi.fn().mockResolvedValue({
            role: Role.STUDENT,
            deactivatedAt: null,
            team: { teacher: { deactivatedAt: new Date() } },
          }),
        },
      } as unknown as PrismaService;

      const guard = new JwtAuthGuard(jwt, reflector, prisma);
      const context = {
        switchToHttp: () => ({
          getRequest: () => ({
            headers: { authorization: 'Bearer valid-token' },
          }),
        }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as unknown as ExecutionContext;

      await expect(guard.canActivate(context)).rejects.toThrow(
        AccountDeactivatedException,
      );
    });
  });

  describe('PasswordResetService', () => {
    const config = {
      get: (_key: string, fallback: unknown) => fallback,
    } as unknown as ConfigService;

    it('nie wysyła maila resetu ucznia do dezaktywowanego opiekuna', async () => {
      const users = {
        findByLogin: vi.fn().mockResolvedValue({
          id: 'student-1',
          role: Role.STUDENT,
          firstName: 'Ola',
          login: 'ola.a1',
          teamId: 'team-1',
          deactivatedAt: null,
        }),
      } as unknown as UsersService;
      const findFirst = vi.fn();
      const prisma = {
        team: {
          findUnique: vi.fn().mockResolvedValue({
            name: 'Alfa',
            teacher: {
              email: 'anna@sp1.pl',
              firstName: 'Anna',
              deactivatedAt: new Date(),
            },
          }),
        },
        passwordResetToken: {
          findFirst,
        },
      } as unknown as PrismaService;
      const send = vi.fn();
      const mail = { send } as unknown as MailService;

      const service = new PasswordResetService(prisma, users, mail, config);
      await service.request('ola.a1');

      expect(send).not.toHaveBeenCalled();
      expect(findFirst).not.toHaveBeenCalled();
    });

    it('odrzuca weryfikację i potwierdzenie tokenu ucznia, gdy opiekun jest dezaktywowany', async () => {
      const prisma = {
        passwordResetToken: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'tok-1',
            usedAt: null,
            expiresAt: new Date(Date.now() + 60_000),
            user: {
              id: 'student-1',
              role: Role.STUDENT,
              firstName: 'Ola',
              login: 'ola.a1',
              deactivatedAt: null,
              team: { teacher: { deactivatedAt: new Date() } },
            },
          }),
        },
      } as unknown as PrismaService;
      const service = new PasswordResetService(
        prisma,
        {} as UsersService,
        {} as MailService,
        config,
      );

      await expect(service.inspect('raw-token')).rejects.toThrow(
        InvalidResetLinkException,
      );
      await expect(
        service.confirm('raw-token', 'NoweHaslo2026!'),
      ).rejects.toThrow(InvalidResetLinkException);
    });
  });

  describe('AdminService', () => {
    it('nie liczy zdezaktywowanego ucznia do statusu COMPLETE drużyny', async () => {
      const prisma = {
        $transaction: vi.fn().mockResolvedValue([
          1,
          [
            {
              id: 'team-1',
              name: 'Alfa',
              createdAt: new Date(),
              category: { id: 'cat-1', name: 'SP', minMembers: 3, maxMembers: 4 },
              teacher: {
                id: 't-1',
                firstName: 'Anna',
                lastName: 'Nowak',
                email: 'anna@sp1.pl',
                emailVerifiedAt: new Date(),
                deactivatedAt: null,
                teacherProfile: { schoolName: 'SP 1', schoolCity: 'Poznań' },
              },
              students: [
                {
                  id: 's-1',
                  firstName: 'Ola',
                  login: 'ola.a1',
                  mustChangePassword: false,
                  emailVerifiedAt: null,
                  deactivatedAt: null,
                  role: Role.STUDENT,
                },
                {
                  id: 's-2',
                  firstName: 'Bartek',
                  login: 'bartek.a2',
                  mustChangePassword: false,
                  emailVerifiedAt: null,
                  deactivatedAt: new Date(),
                  role: Role.STUDENT,
                },
                {
                  id: 's-3',
                  firstName: 'Kuba',
                  login: 'kuba.a3',
                  mustChangePassword: false,
                  emailVerifiedAt: null,
                  deactivatedAt: null,
                  role: Role.STUDENT,
                },
              ],
            },
          ],
        ]),
        team: {
          count: vi.fn(),
          findMany: vi.fn(),
        },
      } as unknown as PrismaService;

      const admin = new AdminService(prisma);
      const result = await admin.listTeams({ page: 1, pageSize: 20, sort: 'name' });

      expect(result.items[0].studentsCount).toBe(3);
      expect(result.items[0].status).toBe('INCOMPLETE');
    });

    it('escape-uje znaki % i _ w filtrach listTeams i listTeachers', async () => {
      const findMany = vi.fn();
      const count = vi.fn();
      const prisma = {
        $transaction: vi.fn().mockResolvedValue([0, []]),
        team: { count, findMany },
        user: { count, findMany },
      } as unknown as PrismaService;

      const admin = new AdminService(prisma);
      await admin.listTeams({ page: 1, pageSize: 20, sort: 'name', search: '%_\\' });

      const whereArg = count.mock.calls[0][0].where;
      expect(whereArg.AND[0].OR[0]).toEqual({
        name: { contains: '\\%\\_\\\\', mode: 'insensitive' },
      });
    });

    it('filtruje nauczycieli po szkole z normalizacją spacji (btrim)', async () => {
      const $queryRaw = vi.fn().mockResolvedValue([{ userId: 'teacher-1' }]);
      const count = vi.fn();
      const findMany = vi.fn();
      const prisma = {
        $queryRaw,
        $transaction: vi.fn().mockResolvedValue([0, []]),
        user: { count, findMany },
      } as unknown as PrismaService;

      const admin = new AdminService(prisma);
      await admin.listTeachers({
        page: 1,
        pageSize: 20,
        sort: 'newest',
        schoolName: 'SP nr 1',
        schoolCity: 'Poznań',
      });

      expect($queryRaw).toHaveBeenCalledTimes(1);
      expect(count.mock.calls[0][0].where.AND).toContainEqual({
        id: { in: ['teacher-1'] },
      });
    });
  });

  describe('EmailVerificationService i AuthService.resendVerification', () => {
    const config = {
      get: (_key: string, fallback: unknown) => fallback,
    } as unknown as ConfigService;

    it('nie wysyła linku weryfikacyjnego dla dezaktywowanego konta', async () => {
      const sendVerificationEmail = vi.fn();
      const users = {
        findByEmail: vi.fn().mockResolvedValue({
          id: 't-1',
          email: 'anna@sp1.pl',
          emailVerifiedAt: null,
          deactivatedAt: new Date(),
        }),
      } as unknown as UsersService;

      const auth = new AuthService(
        users,
        {} as JwtService,
        { sendVerificationEmail } as unknown as EmailVerificationService,
      );
      await auth.resendVerification('anna@sp1.pl');

      expect(sendVerificationEmail).not.toHaveBeenCalled();
    });

    it('odrzuca weryfikację e-mail dla dezaktywowanego konta', async () => {
      const prisma = {
        emailVerificationToken: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'ev-1',
            userId: 't-1',
            usedAt: null,
            expiresAt: new Date(Date.now() + 60_000),
            user: { deactivatedAt: new Date() },
          }),
        },
      } as unknown as PrismaService;

      const service = new EmailVerificationService(
        prisma,
        {} as MailService,
        config,
      );
      await expect(service.verify('raw-token')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('respektuje cooldown przy ponownym wysyłaniu linku weryfikacyjnego', async () => {
      const send = vi.fn();
      const prisma = {
        emailVerificationToken: {
          findFirst: vi.fn().mockResolvedValue({ id: 'recent-token' }),
        },
      } as unknown as PrismaService;

      const service = new EmailVerificationService(
        prisma,
        { send } as unknown as MailService,
        config,
      );
      await service.sendVerificationEmail(
        {
          id: 't-1',
          email: 'anna@sp1.pl',
          firstName: 'Anna',
          deactivatedAt: null,
        } as never,
        { enforceCooldown: true },
      );

      expect(send).not.toHaveBeenCalled();
    });
  });

  describe('JwtAuthGuard.mustChangePassword i StudentsService', () => {
    it('wymusza zmianę hasła z bazy nawet gdy stary JWT nie ma flagi pwdChange', async () => {
      const jwt = {
        verifyAsync: vi
          .fn()
          .mockResolvedValue({ sub: 'student-1', role: Role.STUDENT }),
      } as unknown as JwtService;
      const reflector = {
        getAllAndOverride: vi.fn().mockReturnValue(false),
      } as unknown as Reflector;
      const prisma = {
        user: {
          findUnique: vi.fn().mockResolvedValue({
            role: Role.STUDENT,
            deactivatedAt: null,
            mustChangePassword: true,
            team: { teacher: { deactivatedAt: null } },
          }),
        },
      } as unknown as PrismaService;

      const guard = new JwtAuthGuard(jwt, reflector, prisma);
      const context = {
        switchToHttp: () => ({
          getRequest: () => ({
            headers: { authorization: 'Bearer old-token-without-pwdChange' },
          }),
        }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as unknown as ExecutionContext;

      await expect(guard.canActivate(context)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('StudentsService.getProfile filtruje zdezaktywowanych członków drużyny', async () => {
      const findFirst = vi.fn().mockResolvedValue({
        id: 's-1',
        firstName: 'Ola',
        login: 'ola.a1',
        team: {
          id: 'team-1',
          name: 'Alfa',
          category: { name: 'SP' },
          teacher: { teacherProfile: { schoolName: 'SP 1' } },
          students: [{ id: 's-1', firstName: 'Ola' }],
        },
      });
      const prisma = { user: { findFirst } } as unknown as PrismaService;

      const editions = {
        currentTeamScope: vi
          .fn()
          .mockResolvedValue({ editionId: null, where: { editionId: null } }),
      } as unknown as EditionsService;

      const service = new StudentsService(prisma, editions);
      await service.getProfile('s-1');

      expect(findFirst.mock.calls[0][0].select.team.select.students.where).toEqual({
        deactivatedAt: null,
      });
    });
  });
});
