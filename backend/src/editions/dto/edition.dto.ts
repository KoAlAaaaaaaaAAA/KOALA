import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  EditionStageKind,
  EditionStatus,
} from '../../generated/prisma/client.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Puste `?status=` traktujemy jak brak filtra. */
const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' ? undefined : value;

const STAGE_KINDS = Object.values(EditionStageKind);
const STATUSES = Object.values(EditionStatus);

/** Data w formacie ISO 8601, np. `2027-01-15T08:00:00.000Z`. */
const isoDate = (field: string) =>
  IsISO8601(
    { strict: true, strictSeparator: true },
    { message: `${field}: podaj datę w formacie ISO 8601.` },
  );

/** Pole wymagane przy tworzeniu, a w PATCH opcjonalne, ale nie może być null. */
const presentInPatch = () => ValidateIf((_, value) => value !== undefined);

/** Termin etapu. `null` czyści datę (np. gdy termin nie jest jeszcze znany). */
export class EditionStageDto {
  @IsEnum(EditionStageKind, {
    message: `Rodzaj etapu musi być jednym z: ${STAGE_KINDS.join(', ')}.`,
  })
  kind: EditionStageKind;

  @IsOptional()
  @isoDate('Początek etapu')
  startsAt?: string | null;

  @IsOptional()
  @isoDate('Koniec etapu')
  endsAt?: string | null;
}

const stagesValidators = () => {
  const decorators = [
    IsArray({ message: 'Etapy muszą być listą.' }),
    ArrayMaxSize(STAGE_KINDS.length, {
      message: `Edycja ma najwyżej ${STAGE_KINDS.length} etapy.`,
    }),
    ValidateNested({ each: true }),
    Type(() => EditionStageDto),
  ];
  return (target: object, key: string) =>
    decorators.forEach((d) => d(target, key));
};

/** POST /api/editions – nowa edycja zawsze powstaje jako szkic (DRAFT). */
export class CreateEditionDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Nazwa edycji jest wymagana.' })
  @MaxLength(100, { message: 'Nazwa edycji może mieć najwyżej 100 znaków.' })
  name: string;

  @isoDate('Data rozpoczęcia zapisów')
  registrationStartsAt: string;

  @isoDate('Data zakończenia zapisów')
  registrationEndsAt: string;

  @isoDate('Data zakończenia konkursu')
  endsAt: string;

  @IsOptional()
  @stagesValidators()
  stages?: EditionStageDto[];
}

/**
 * PATCH /api/editions/:id – zmienia tylko podane pola. W `stages` podaje się
 * wyłącznie etapy do zmiany (pozostałe zostają bez zmian).
 */
export class UpdateEditionDto {
  @presentInPatch()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Nazwa edycji jest wymagana.' })
  @MaxLength(100, { message: 'Nazwa edycji może mieć najwyżej 100 znaków.' })
  name?: string;

  @presentInPatch()
  @isoDate('Data rozpoczęcia zapisów')
  registrationStartsAt?: string;

  @presentInPatch()
  @isoDate('Data zakończenia zapisów')
  registrationEndsAt?: string;

  @presentInPatch()
  @isoDate('Data zakończenia konkursu')
  endsAt?: string;

  @presentInPatch()
  @stagesValidators()
  stages?: EditionStageDto[];
}

/** GET /api/editions?status= */
export class ListEditionsQueryDto {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(EditionStatus, {
    message: `Status musi być jednym z: ${STATUSES.join(', ')}.`,
  })
  status?: EditionStatus;
}
