import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Role } from '../../generated/prisma/client.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Puste `?search=` traktujemy jak brak filtra. */
const emptyToUndefined = ({ value }: { value: unknown }) => {
  const trimmed = typeof value === 'string' ? value.trim() : value;
  return trimmed === '' ? undefined : trimmed;
};

export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 20;

export const TEAM_ACCOUNT_STATUSES = ['ACTIVE', 'DEACTIVATED'] as const;
export const TEACHER_STATUSES = ['ACTIVE', 'UNVERIFIED', 'DEACTIVATED'] as const;
export const SORT_OPTIONS = ['newest', 'name'] as const;

export type TeamAccountStatus = (typeof TEAM_ACCOUNT_STATUSES)[number];
export type TeacherStatus = (typeof TEACHER_STATUSES)[number];
export type SortOption = (typeof SORT_OPTIONS)[number];

/** Paginacja wspólna dla list w panelu administratora (KOALA-90). */
export class PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Numer strony musi być liczbą całkowitą.' })
  @Min(1, { message: 'Numer strony zaczyna się od 1.' })
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Rozmiar strony musi być liczbą całkowitą.' })
  @Min(1, { message: 'Rozmiar strony musi wynosić co najmniej 1.' })
  @Max(MAX_PAGE_SIZE, {
    message: `Rozmiar strony może wynosić najwyżej ${MAX_PAGE_SIZE}.`,
  })
  pageSize: number = DEFAULT_PAGE_SIZE;

  /** Fraza szukana bez rozróżniania wielkości liter (KOALA-91). */
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(100, { message: 'Fraza wyszukiwania może mieć najwyżej 100 znaków.' })
  search?: string;
}

/** GET /api/admin/schools */
export class ListSchoolsQueryDto extends PaginationQueryDto { }

/** GET /api/admin/teachers */
export class ListTeachersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(TEACHER_STATUSES, {
    message: `Status musi być jednym z: ${TEACHER_STATUSES.join(', ')}.`,
  })
  status?: TeacherStatus;

  /** Nauczyciele, którzy mają co najmniej jedną drużynę w tej kategorii. */
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('all', { message: 'Nieprawidłowa kategoria.' })
  categoryId?: string;

  /** Dokładna nazwa szkoły (bez wielkości liter) – np. z listy szkół. */
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(200)
  schoolName?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(100)
  schoolCity?: string;

  @IsOptional()
  @IsIn(SORT_OPTIONS, {
    message: `Sortowanie musi być jednym z: ${SORT_OPTIONS.join(', ')}.`,
  })
  sort: SortOption = 'newest';
}

/** GET /api/admin/teams */
export class ListTeamsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('all', { message: 'Nieprawidłowa kategoria.' })
  categoryId?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('all', { message: 'Nieprawidłowy nauczyciel.' })
  teacherId?: string;

  /**
   * Edycja konkursu (KOALA-17): id edycji albo `none` – drużyny zgłoszone,
   * gdy żadna edycja nie była aktywna. Brak – drużyny wszystkich edycji.
   */
  @IsOptional()
  @Transform(emptyToUndefined)
  @ValidateIf((_, value) => value !== 'none')
  @IsUUID('all', { message: 'Nieprawidłowa edycja.' })
  editionId?: string;

  /** Stan konta opiekuna drużyny. */
  @IsOptional()
  @IsIn(TEAM_ACCOUNT_STATUSES, {
    message: `Status musi być jednym z: ${TEAM_ACCOUNT_STATUSES.join(', ')}.`,
  })
  status?: TeamAccountStatus;

  @IsOptional()
  @IsIn(SORT_OPTIONS, {
    message: `Sortowanie musi być jednym z: ${SORT_OPTIONS.join(', ')}.`,
  })
  sort: SortOption = 'name';
}

/** GET /api/admin/users – wszystkie konta w systemie (KOALA-148). */
export class ListUsersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(Role, {
    message: `Rola musi być jedną z: ${Object.values(Role).join(', ')}.`,
  })
  role?: Role;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(TEACHER_STATUSES, {
    message: `Status musi być jednym z: ${TEACHER_STATUSES.join(', ')}.`,
  })
  status?: TeacherStatus;

  @IsOptional()
  @IsIn(SORT_OPTIONS, {
    message: `Sortowanie musi być jednym z: ${SORT_OPTIONS.join(', ')}.`,
  })
  sort: SortOption = 'name';
}

/** POST /api/admin/users/:id/deactivate */
export class DeactivateUserDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500, { message: 'Powód może mieć najwyżej 500 znaków.' })
  reason?: string;
}


/** PATCH /api/admin/users/:id/roles – pełna lista ról konta (KOALA-149). */
export class UpdateUserRolesDto {
  @IsArray({ message: 'Role muszą być listą.' })
  @ArrayNotEmpty({
    message: 'Użytkownik musi mieć przypisaną co najmniej jedną rolę.',
  })
  @ArrayUnique({ message: 'Role nie mogą się powtarzać.' })
  @ArrayMaxSize(Object.values(Role).length)
  @IsEnum(Role, {
    each: true,
    message: `Każda rola musi być jedną z: ${Object.values(Role).join(', ')}.`,
  })
  roles: Role[];
}
