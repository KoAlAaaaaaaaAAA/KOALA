import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EditionStatus, Prisma, Role } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { primaryRole, sortRoles } from '../auth/role-priority.js';
import type {
  ListSchoolsQueryDto,
  ListTeachersQueryDto,
  ListTeamsQueryDto,
  ListUsersQueryDto,
  PaginationQueryDto,
  TeacherStatus,
} from './dto/admin.dto.js';

/** Strona wyników – wspólny kształt wszystkich list panelu (KOALA-90). */
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Stan konta widziany przez administratora. */
export type AccountStatus = TeacherStatus;

/**
 * Status drużyny w tabeli administratora (kolumna „Status” z KOALA-15):
 * - DEACTIVATED – konto opiekuna zostało dezaktywowane,
 * - INCOMPLETE – mniej aktywnych uczniów niż minimum kategorii,
 * - COMPLETE – liczba aktywnych uczniów spełnia minimum kategorii.
 */
export type TeamStatus = 'COMPLETE' | 'INCOMPLETE' | 'DEACTIVATED';

export interface AdminSchoolRow {
  schoolName: string;
  schoolCity: string;
  teachersCount: number;
  teamsCount: number;
  studentsCount: number;
}

/** Edycja konkursu, do której zgłoszono drużynę (KOALA-17). */
export interface AdminTeamEdition {
  id: string;
  name: string;
  status: EditionStatus;
}

/** Edycja w filtrze panelu z liczbą zgłoszonych drużyn. */
export interface AdminEditionView extends AdminTeamEdition {
  teamsCount: number;
}

export interface AdminTeacherTeam {
  id: string;
  name: string;
  /** null – drużyna zgłoszona, gdy żadna edycja nie była aktywna. */
  edition: AdminTeamEdition | null;
  categoryId: string;
  categoryName: string;
  studentsCount: number;
}

export interface AdminTeacherRow {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  schoolName: string;
  schoolCity: string;
  status: AccountStatus;
  emailVerifiedAt: Date | null;
  deactivatedAt: Date | null;
  deactivationReason: string | null;
  createdAt: Date;
  teamsCount: number;
  studentsCount: number;
  teams: AdminTeacherTeam[];
}

export interface AdminTeamStudent {
  id: string;
  firstName: string;
  login: string;
  status: AccountStatus;
  mustChangePassword: boolean;
}

export interface AdminTeamRow {
  id: string;
  name: string;
  category: { id: string; name: string; minMembers: number; maxMembers: number };
  studentsCount: number;
  status: TeamStatus;
  teacher: {
    id: string;
    firstName: string;
    lastName: string;
    email: string | null;
    schoolName: string;
    schoolCity: string;
    status: AccountStatus;
  };
  students: AdminTeamStudent[];
  /** null – drużyna zgłoszona, gdy żadna edycja nie była aktywna. */
  edition: AdminTeamEdition | null;
  createdAt: Date;
}

export interface AdminUserDetails {
  id: string;
  role: Role;
  /** Wszystkie role konta (KOALA-149); `role` to rola główna. */
  roles: Role[];
  firstName: string;
  lastName: string;
  email: string | null;
  login: string | null;
  status: AccountStatus;
  mustChangePassword: boolean;
  emailVerifiedAt: Date | null;
  deactivatedAt: Date | null;
  deactivationReason: string | null;
  createdAt: Date;
  /** Szkoła nauczyciela albo szkoła opiekuna drużyny ucznia. */
  school: { name: string; city: string } | null;
  /** Drużyny prowadzone przez nauczyciela (pusta lista dla innych ról). */
  teams: AdminTeacherTeam[];
  /** Drużyna ucznia z opiekunem (null dla innych ról). */
  team: {
    id: string;
    name: string;
    categoryName: string;
    edition: AdminTeamEdition | null;
    teacher: {
      id: string;
      firstName: string;
      lastName: string;
      email: string | null;
    };
  } | null;
}

/** Wiersz tabeli „Zarządzanie użytkownikami” (KOALA-148). */
export interface AdminUserListItem {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  login: string | null;
  role: Role;
  roles: Role[];
  status: AccountStatus;
  emailVerifiedAt: Date | null;
  deactivatedAt: Date | null;
  createdAt: Date;
}

export interface AdminCategoryView {
  id: string;
  name: string;
  minMembers: number;
  maxMembers: number;
  teamsCount: number;
}

/** Najwyżej tyle słów z frazy wyszukiwania bierzemy pod uwagę. */
const MAX_SEARCH_TERMS = 5;

/** Zabezpiecza znaki specjalne wzorców LIKE/ILIKE (`%`, `_` i `\`). */
const escapeLike = (term: string): string => term.replace(/[\\%_]/g, '\\$&');

const insensitive = (value: string) => ({
  contains: escapeLike(value),
  mode: 'insensitive' as const,
});

const editionSelect = {
  select: { id: true, name: true, status: true },
} as const;

const teacherSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  emailVerifiedAt: true,
  deactivatedAt: true,
  deactivationReason: true,
  createdAt: true,
  teacherProfile: { select: { schoolName: true, schoolCity: true } },
  teamsAsTeacher: {
    select: {
      id: true,
      name: true,
      category: { select: { id: true, name: true } },
      edition: editionSelect,
      _count: { select: { students: true } },
    },
    orderBy: [{ name: 'asc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.UserSelect;

const teamSelect = {
  id: true,
  name: true,
  createdAt: true,
  edition: editionSelect,
  category: {
    select: { id: true, name: true, minMembers: true, maxMembers: true },
  },
  teacher: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      emailVerifiedAt: true,
      deactivatedAt: true,
      teacherProfile: { select: { schoolName: true, schoolCity: true } },
    },
  },
  students: {
    select: {
      id: true,
      firstName: true,
      login: true,
      mustChangePassword: true,
      emailVerifiedAt: true,
      deactivatedAt: true,
      role: true,
    },
    orderBy: [{ createdAt: 'asc' }, { firstName: 'asc' }],
  },
} satisfies Prisma.TeamSelect;

/**
 * Panel administratora (KOALA-15): centralny podgląd szkół, nauczycieli,
 * drużyn i uczniów z paginacją (KOALA-90) oraz filtrowanie, wyszukiwanie
 * i ręczna dezaktywacja kont (KOALA-91). Dostęp tylko dla roli ADMIN –
 * pilnuje tego `@Roles(Role.ADMIN)` w kontrolerze.
 */
@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) { }

  /** Kategorie wiekowe (do filtra) z liczbą drużyn. */
  async listCategories(): Promise<AdminCategoryView[]> {
    const categories = await this.prisma.teamCategory.findMany({
      select: {
        id: true,
        name: true,
        minMembers: true,
        maxMembers: true,
        _count: { select: { teams: true } },
      },
      orderBy: { name: 'asc' },
    });
    return categories.map(({ _count, ...category }) => ({
      ...category,
      teamsCount: _count.teams,
    }));
  }

  /**
   * Edycje do filtra drużyn (KOALA-17): aktywna, szkice, zakończone
   * (archiwum), z liczbą zgłoszonych drużyn.
   */
  async listEditions(): Promise<AdminEditionView[]> {
    const editions = await this.prisma.edition.findMany({
      select: {
        id: true,
        name: true,
        status: true,
        registrationStartsAt: true,
        _count: { select: { teams: true } },
      },
    });
    const order: Record<EditionStatus, number> = {
      ACTIVE: 0,
      DRAFT: 1,
      FINISHED: 2,
    };
    return editions
      .sort(
        (a, b) =>
          order[a.status] - order[b.status] ||
          b.registrationStartsAt.getTime() - a.registrationStartsAt.getTime(),
      )
      .map(({ id, name, status, _count }) => ({
        id,
        name,
        status,
        teamsCount: _count.teams,
      }));
  }

  /**
   * Szkoły zgłoszone przez nauczycieli. Szkoła nie jest osobną tabelą –
   * grupujemy profile nauczycieli po nazwie i mieście (bez wielkości liter
   * i zbędnych spacji), więc „SP nr 1” i „sp nr 1 ” to ta sama szkoła.
   */
  async listSchools(
    query: ListSchoolsQueryDto,
  ): Promise<Paginated<AdminSchoolRow>> {
    const conditions = searchTerms(query.search).map((term) => {
      const pattern = likePattern(term);
      return Prisma.sql`(tp.school_name ILIKE ${pattern} ESCAPE '\\' OR tp.school_city ILIKE ${pattern} ESCAPE '\\')`;
    });
    const where = conditions.length
      ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
      : Prisma.empty;
    const { skip, take } = pageWindow(query);

    const [countRows, rows] = await Promise.all([
      this.prisma.$queryRaw<Array<{ total: number }>>`
        SELECT COUNT(*)::int AS total FROM (
          SELECT 1 FROM teacher_profiles tp
          ${where}
          GROUP BY lower(btrim(tp.school_name)), lower(btrim(tp.school_city))
        ) AS schools`,
      this.prisma.$queryRaw<AdminSchoolRow[]>`
        SELECT
          MIN(btrim(tp.school_name)) AS "schoolName",
          MIN(btrim(tp.school_city)) AS "schoolCity",
          COUNT(DISTINCT tp.user_id)::int AS "teachersCount",
          COUNT(DISTINCT t.id)::int AS "teamsCount",
          COUNT(DISTINCT s.id)::int AS "studentsCount"
        FROM teacher_profiles tp
        LEFT JOIN teams t ON t.teacher_id = tp.user_id
        LEFT JOIN users s ON s.team_id = t.id AND s.role = 'STUDENT'
        ${where}
        GROUP BY lower(btrim(tp.school_name)), lower(btrim(tp.school_city))
        ORDER BY lower(btrim(tp.school_name)), lower(btrim(tp.school_city))
        LIMIT ${take} OFFSET ${skip}`,
    ]);
    return paginated(rows, countRows[0]?.total ?? 0, query);
  }

  /** Zarejestrowani nauczyciele z ich szkołą i drużynami. */
  async listTeachers(
    query: ListTeachersQueryDto,
  ): Promise<Paginated<AdminTeacherRow>> {
    const and: Prisma.UserWhereInput[] = [];
    if (query.status) and.push(accountStatusWhere(query.status));
    if (query.categoryId) {
      and.push({ teamsAsTeacher: { some: { categoryId: query.categoryId } } });
    }
    if (query.schoolName || query.schoolCity) {
      // Tak samo jak w listSchools normalizujemy wielkość liter i skrajne spacje.
      const schoolConditions: Prisma.Sql[] = [];
      if (query.schoolName) {
        schoolConditions.push(
          Prisma.sql`lower(btrim(tp.school_name)) = lower(btrim(${query.schoolName}))`,
        );
      }
      if (query.schoolCity) {
        schoolConditions.push(
          Prisma.sql`lower(btrim(tp.school_city)) = lower(btrim(${query.schoolCity}))`,
        );
      }
      const matched = await this.prisma.$queryRaw<Array<{ userId: string }>>`
        SELECT tp.user_id AS "userId"
        FROM teacher_profiles tp
        WHERE ${Prisma.join(schoolConditions, ' AND ')}`;
      and.push({ id: { in: matched.map((row) => row.userId) } });
    }
    for (const term of searchTerms(query.search)) {
      and.push({
        OR: [
          { firstName: insensitive(term) },
          { lastName: insensitive(term) },
          { email: insensitive(term) },
          { teacherProfile: { schoolName: insensitive(term) } },
          { teacherProfile: { schoolCity: insensitive(term) } },
          { teamsAsTeacher: { some: { name: insensitive(term) } } },
        ],
      });
    }
    const where: Prisma.UserWhereInput = { role: Role.TEACHER, AND: and };
    const orderBy: Prisma.UserOrderByWithRelationInput[] =
      query.sort === 'name'
        ? [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }]
        : [{ createdAt: 'desc' }, { id: 'asc' }];
    const { skip, take } = pageWindow(query);

    const [total, teachers] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: teacherSelect,
        orderBy,
        skip,
        take,
      }),
    ]);
    return paginated(teachers.map(toTeacherRow), total, query);
  }

  /**
   * Drużyny ze składem – główna tabela KOALA-15: nazwa, kategoria, liczba
   * członków, opiekun i status. Szukanie obejmuje nazwę drużyny, dane
   * opiekuna i szkoły oraz imiona/loginy uczniów.
   */
  async listTeams(query: ListTeamsQueryDto): Promise<Paginated<AdminTeamRow>> {
    const and: Prisma.TeamWhereInput[] = [];
    if (query.categoryId) and.push({ categoryId: query.categoryId });
    if (query.teacherId) and.push({ teacherId: query.teacherId });
    if (query.editionId) {
      and.push({
        editionId: query.editionId === 'none' ? null : query.editionId,
      });
    }
    if (query.status === 'ACTIVE') {
      and.push({ teacher: { deactivatedAt: null } });
    } else if (query.status === 'DEACTIVATED') {
      and.push({ teacher: { deactivatedAt: { not: null } } });
    }
    for (const term of searchTerms(query.search)) {
      and.push({
        OR: [
          { name: insensitive(term) },
          { teacher: { firstName: insensitive(term) } },
          { teacher: { lastName: insensitive(term) } },
          { teacher: { email: insensitive(term) } },
          { teacher: { teacherProfile: { schoolName: insensitive(term) } } },
          { teacher: { teacherProfile: { schoolCity: insensitive(term) } } },
          {
            students: {
              some: {
                OR: [
                  { firstName: insensitive(term) },
                  { login: insensitive(term) },
                ],
              },
            },
          },
        ],
      });
    }
    const where: Prisma.TeamWhereInput = { AND: and };
    const orderBy: Prisma.TeamOrderByWithRelationInput[] =
      query.sort === 'newest'
        ? [{ createdAt: 'desc' }, { id: 'asc' }]
        : [{ name: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }];
    const { skip, take } = pageWindow(query);

    const [total, teams] = await this.prisma.$transaction([
      this.prisma.team.count({ where }),
      this.prisma.team.findMany({ where, select: teamSelect, orderBy, skip, take }),
    ]);
    return paginated(teams.map(toTeamRow), total, query);
  }

  /**
   * Wszystkie konta w systemie (KOALA-148) z filtrem roli i stanu konta.
   * Szukanie obejmuje imię, nazwisko, e-mail i login ucznia.
   */
  async listUsers(
    query: ListUsersQueryDto,
  ): Promise<Paginated<AdminUserListItem>> {
    const and: Prisma.UserWhereInput[] = [];
    if (query.role) and.push({ roles: { has: query.role } });
    if (query.status) and.push(userStatusWhere(query.status));
    for (const term of searchTerms(query.search)) {
      and.push({
        OR: [
          { firstName: insensitive(term) },
          { lastName: insensitive(term) },
          { email: insensitive(term) },
          { login: insensitive(term) },
        ],
      });
    }
    const where: Prisma.UserWhereInput = { AND: and };
    const orderBy: Prisma.UserOrderByWithRelationInput[] =
      query.sort === 'name'
        ? [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }]
        : [{ createdAt: 'desc' }, { id: 'asc' }];
    const { skip, take } = pageWindow(query);

    const [total, users] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          login: true,
          role: true,
          roles: true,
          emailVerifiedAt: true,
          deactivatedAt: true,
          createdAt: true,
        },
        orderBy,
        skip,
        take,
      }),
    ]);
    return paginated(
      users.map((user) => ({
        ...user,
        roles: sortRoles(user.roles),
        status: accountStatus(user),
      })),
      total,
      query,
    );
  }

  /** Szczegóły dowolnego konta (np. po kliknięciu w wiersz tabeli). */
  async getUser(id: string): Promise<AdminUserDetails> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        role: true,
        roles: true,
        firstName: true,
        lastName: true,
        email: true,
        login: true,
        mustChangePassword: true,
        emailVerifiedAt: true,
        deactivatedAt: true,
        deactivationReason: true,
        createdAt: true,
        teacherProfile: { select: { schoolName: true, schoolCity: true } },
        teamsAsTeacher: teacherSelect.teamsAsTeacher,
        team: {
          select: {
            id: true,
            name: true,
            category: { select: { name: true } },
            edition: editionSelect,
            teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                teacherProfile: {
                  select: { schoolName: true, schoolCity: true },
                },
              },
            },
          },
        },
      },
    });
    if (!user) {
      throw new UserNotFoundException();
    }
    const profile = user.teacherProfile ?? user.team?.teacher.teacherProfile;
    return {
      id: user.id,
      role: user.role,
      roles: sortRoles(user.roles),
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      login: user.login,
      status: accountStatus(user),
      mustChangePassword: user.mustChangePassword,
      emailVerifiedAt: user.emailVerifiedAt,
      deactivatedAt: user.deactivatedAt,
      deactivationReason: user.deactivationReason,
      createdAt: user.createdAt,
      school: profile
        ? { name: profile.schoolName, city: profile.schoolCity }
        : null,
      teams: user.teamsAsTeacher.map(toTeacherTeam),
      team: user.team && {
        id: user.team.id,
        name: user.team.name,
        categoryName: user.team.category.name,
        edition: user.team.edition,
        teacher: {
          id: user.team.teacher.id,
          firstName: user.team.teacher.firstName,
          lastName: user.team.teacher.lastName,
          email: user.team.teacher.email,
        },
      },
    };
  }

  /**
   * Ręczna dezaktywacja konta naruszającego regulamin (KOALA-15/91).
   * Konto zostaje w bazie (drużyny i historia zostają), ale logowanie,
   * istniejące tokeny i reset hasła przestają działać.
   */
  async deactivateUser(
    adminId: string,
    userId: string,
    reason?: string,
  ): Promise<AdminUserDetails> {
    if (adminId === userId) {
      throw new BadRequestException('Nie możesz dezaktywować własnego konta.');
    }
    const user = await this.findManageableUser(userId);
    if (user.deactivatedAt) {
      throw new ConflictException('Konto jest już dezaktywowane.');
    }
    await this.prisma.$transaction(async (tx) => {
      // Warunek deactivatedAt: null chroni przed dwoma równoległymi żądaniami.
      const { count } = await tx.user.updateMany({
        where: { id: userId, deactivatedAt: null },
        data: {
          deactivatedAt: new Date(),
          deactivationReason: reason ? reason : null,
        },
      });
      if (count === 0) {
        throw new ConflictException('Konto jest już dezaktywowane.');
      }
      // Wysłane wcześniej linki resetu hasła (również dla uczniów tego opiekuna)
      // oraz weryfikacji e-mail przestają działać.
      await tx.passwordResetToken.deleteMany({
        where: {
          usedAt: null,
          OR: [{ userId }, { user: { team: { teacherId: userId } } }],
        },
      });
      await tx.emailVerificationToken.deleteMany({
        where: { userId, usedAt: null },
      });
    });
    return this.getUser(userId);
  }

  /** Cofnięcie dezaktywacji (np. po pomyłce albo wyjaśnieniu sprawy). */
  async reactivateUser(userId: string): Promise<AdminUserDetails> {
    const user = await this.findManageableUser(userId);
    if (!user.deactivatedAt) {
      throw new ConflictException('Konto jest aktywne.');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { deactivatedAt: null, deactivationReason: null },
    });
    return this.getUser(userId);
  }

  /**
   * Nadawanie i odbieranie ról (KOALA-149). `roles` to pełna nowa lista;
   * rolą główną zostaje najważniejsza z nich. Administrator nie może odebrać
   * sobie roli ADMIN, a rolą ucznia zarządzają tylko drużyny.
   */
  async updateRoles(
    adminId: string,
    userId: string,
    roles: Role[],
  ): Promise<AdminUserDetails> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    });
    if (!user) {
      throw new UserNotFoundException();
    }
    if (user.role === Role.STUDENT) {
      throw new BadRequestException(
        'Ról konta ucznia nie można zmieniać – konta uczniów zakłada opiekun drużyny.',
      );
    }
    if (roles.includes(Role.STUDENT)) {
      throw new BadRequestException(
        'Roli Uczeń nie można nadać – konta uczniów zakłada opiekun drużyny.',
      );
    }
    if (adminId === userId && !roles.includes(Role.ADMIN)) {
      throw new ForbiddenException({
        message: 'Nie możesz odebrać sobie własnych uprawnień administratora.',
        code: 'CANNOT_REMOVE_OWN_ADMIN',
      });
    }

    const sorted = sortRoles(roles);
    await this.prisma.user.update({
      where: { id: userId },
      data: { role: primaryRole(sorted), roles: sorted },
    });
    return this.getUser(userId);
  }

  /** Konto, którym administrator może zarządzać (nie inny administrator). */
  private async findManageableUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, roles: true, deactivatedAt: true },
    });
    if (!user) {
      throw new UserNotFoundException();
    }
    if (user.roles.includes(Role.ADMIN)) {
      throw new ForbiddenException(
        'Kont administratorów nie można dezaktywować z panelu.',
      );
    }
    return user;
  }
}

function searchTerms(search?: string): string[] {
  return (search ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_SEARCH_TERMS);
}

/** Wzorzec ILIKE z zabezpieczonymi znakami specjalnymi `%`, `_` i `\`. */
function likePattern(term: string): string {
  return `%${escapeLike(term)}%`;
}

function pageWindow(query: PaginationQueryDto) {
  return { skip: (query.page - 1) * query.pageSize, take: query.pageSize };
}

function paginated<T>(
  items: T[],
  total: number,
  query: PaginationQueryDto,
): Paginated<T> {
  return {
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.ceil(total / query.pageSize),
  };
}

function accountStatusWhere(status: AccountStatus): Prisma.UserWhereInput {
  switch (status) {
    case 'DEACTIVATED':
      return { deactivatedAt: { not: null } };
    case 'UNVERIFIED':
      return { deactivatedAt: null, emailVerifiedAt: null };
    case 'ACTIVE':
      return { deactivatedAt: null, emailVerifiedAt: { not: null } };
  }
}

/**
 * Stan konta dowolnej roli – jak `accountStatus`: uczeń bez e-maila nigdy
 * nie jest UNVERIFIED (KOALA-148).
 */
function userStatusWhere(status: AccountStatus): Prisma.UserWhereInput {
  switch (status) {
    case 'DEACTIVATED':
      return { deactivatedAt: { not: null } };
    case 'UNVERIFIED':
      return {
        deactivatedAt: null,
        emailVerifiedAt: null,
        role: { not: Role.STUDENT },
      };
    case 'ACTIVE':
      return {
        deactivatedAt: null,
        OR: [{ emailVerifiedAt: { not: null } }, { role: Role.STUDENT }],
      };
  }
}

/**
 * Uczniowie nie potwierdzają e-maila (nie mają go), więc dla nich
 * UNVERIFIED nie występuje – liczy się tylko dezaktywacja.
 */
function accountStatus(user: {
  role?: Role;
  emailVerifiedAt: Date | null;
  deactivatedAt: Date | null;
}): AccountStatus {
  if (user.deactivatedAt) return 'DEACTIVATED';
  if (user.role !== Role.STUDENT && !user.emailVerifiedAt) return 'UNVERIFIED';
  return 'ACTIVE';
}

function toTeacherTeam(team: {
  id: string;
  name: string;
  category: { id: string; name: string };
  edition: AdminTeamEdition | null;
  _count: { students: number };
}): AdminTeacherTeam {
  return {
    id: team.id,
    name: team.name,
    edition: team.edition,
    categoryId: team.category.id,
    categoryName: team.category.name,
    studentsCount: team._count.students,
  };
}

function toTeacherRow(
  teacher: Prisma.UserGetPayload<{ select: typeof teacherSelect }>,
): AdminTeacherRow {
  const teams = teacher.teamsAsTeacher.map(toTeacherTeam);
  return {
    id: teacher.id,
    firstName: teacher.firstName,
    lastName: teacher.lastName,
    email: teacher.email,
    schoolName: teacher.teacherProfile?.schoolName ?? '',
    schoolCity: teacher.teacherProfile?.schoolCity ?? '',
    status: accountStatus({ ...teacher, role: Role.TEACHER }),
    emailVerifiedAt: teacher.emailVerifiedAt,
    deactivatedAt: teacher.deactivatedAt,
    deactivationReason: teacher.deactivationReason,
    createdAt: teacher.createdAt,
    teamsCount: teams.length,
    studentsCount: teams.reduce((sum, team) => sum + team.studentsCount, 0),
    teams,
  };
}

function toTeamRow(
  team: Prisma.TeamGetPayload<{ select: typeof teamSelect }>,
): AdminTeamRow {
  const teacherStatus = accountStatus({ ...team.teacher, role: Role.TEACHER });
  const studentsCount = team.students.length;
  const activeStudentsCount = team.students.filter(
    (student) => !student.deactivatedAt,
  ).length;
  return {
    id: team.id,
    name: team.name,
    category: team.category,
    edition: team.edition,
    studentsCount,
    status:
      teacherStatus === 'DEACTIVATED'
        ? 'DEACTIVATED'
        : activeStudentsCount < team.category.minMembers
          ? 'INCOMPLETE'
          : 'COMPLETE',
    teacher: {
      id: team.teacher.id,
      firstName: team.teacher.firstName,
      lastName: team.teacher.lastName,
      email: team.teacher.email,
      schoolName: team.teacher.teacherProfile?.schoolName ?? '',
      schoolCity: team.teacher.teacherProfile?.schoolCity ?? '',
      status: teacherStatus,
    },
    students: team.students.map((student) => ({
      id: student.id,
      firstName: student.firstName,
      login: student.login ?? '',
      status: accountStatus(student),
      mustChangePassword: student.mustChangePassword,
    })),
    createdAt: team.createdAt,
  };
}

export class UserNotFoundException extends NotFoundException {
  constructor() {
    super('Użytkownik nie istnieje.');
  }
}

