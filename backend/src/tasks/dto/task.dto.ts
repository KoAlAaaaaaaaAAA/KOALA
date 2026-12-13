import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  EditionStageKind,
  TaskType,
} from '../../generated/prisma/client.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' ? undefined : value;

const TASK_TYPES = Object.values(TaskType);
const STAGE_KINDS = Object.values(EditionStageKind);

const presentInPatch = () => ValidateIf((_, value) => value !== undefined);

/** POST /api/tasks – utworzenie nowego zadania konkursowego (KOALA-99). */
export class CreateTaskDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Tytuł zadania jest wymagany.' })
  @MaxLength(200, { message: 'Tytuł zadania może mieć najwyżej 200 znaków.' })
  title: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Treść polecenia jest wymagana.' })
  @MaxLength(20000, {
    message: 'Treść polecenia może mieć najwyżej 20000 znaków.',
  })
  content: string;

  @IsEnum(TaskType, {
    message: `Typ zadania musi być jednym z: ${TASK_TYPES.join(', ')}.`,
  })
  type: TaskType;

  @Type(() => Number)
  @IsInt({ message: 'Maksymalna liczba punktów musi być liczbą całkowitą.' })
  @Min(1, { message: 'Maksymalna liczba punktów musi wynosić co najmniej 1.' })
  @Max(1000, {
    message: 'Maksymalna liczba punktów nie może przekraczać 1000.',
  })
  maxPoints: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000, {
    message: 'Klucz odpowiedzi może mieć najwyżej 1000 znaków.',
  })
  answerKey?: string | null;

  /** Opcjonalne ID edycji; gdy brak – zadanie trafia do aktywnej edycji. */
  @IsOptional()
  @IsUUID('4', { message: 'Nieprawidłowy identyfikator edycji.' })
  editionId?: string;

  @IsEnum(EditionStageKind, {
    message: `Etap musi być jednym z: ${STAGE_KINDS.join(', ')}.`,
  })
  stageKind: EditionStageKind;

  @IsUUID('4', { message: 'Nieprawidłowy identyfikator kategorii wiekowej.' })
  categoryId: string;
}

/** PATCH /api/tasks/:id – częściowa edycja zadania konkursowego. */
export class UpdateTaskDto {
  @presentInPatch()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Tytuł zadania jest wymagany.' })
  @MaxLength(200, { message: 'Tytuł zadania może mieć najwyżej 200 znaków.' })
  title?: string;

  @presentInPatch()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Treść polecenia jest wymagana.' })
  @MaxLength(20000, {
    message: 'Treść polecenia może mieć najwyżej 20000 znaków.',
  })
  content?: string;

  @presentInPatch()
  @IsEnum(TaskType, {
    message: `Typ zadania musi być jednym z: ${TASK_TYPES.join(', ')}.`,
  })
  type?: TaskType;

  @presentInPatch()
  @Type(() => Number)
  @IsInt({ message: 'Maksymalna liczba punktów musi być liczbą całkowitą.' })
  @Min(1, { message: 'Maksymalna liczba punktów musi wynosić co najmniej 1.' })
  @Max(1000, {
    message: 'Maksymalna liczba punktów nie może przekraczać 1000.',
  })
  maxPoints?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000, {
    message: 'Klucz odpowiedzi może mieć najwyżej 1000 znaków.',
  })
  answerKey?: string | null;

  @presentInPatch()
  @IsUUID('4', { message: 'Nieprawidłowy identyfikator edycji.' })
  editionId?: string;

  @presentInPatch()
  @IsEnum(EditionStageKind, {
    message: `Etap musi być jednym z: ${STAGE_KINDS.join(', ')}.`,
  })
  stageKind?: EditionStageKind;

  @presentInPatch()
  @IsUUID('4', { message: 'Nieprawidłowy identyfikator kategorii wiekowej.' })
  categoryId?: string;
}

/** Filtry i paginacja dla GET /api/tasks. */
export class ListTasksQueryDto {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4', { message: 'Nieprawidłowy identyfikator edycji.' })
  editionId?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(EditionStageKind, {
    message: `Etap musi być jednym z: ${STAGE_KINDS.join(', ')}.`,
  })
  stageKind?: EditionStageKind;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4', { message: 'Nieprawidłowy identyfikator kategorii wiekowej.' })
  categoryId?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(TaskType, {
    message: `Typ zadania musi być jednym z: ${TASK_TYPES.join(', ')}.`,
  })
  type?: TaskType;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  })
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
