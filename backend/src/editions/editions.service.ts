import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EditionStageKind,
  EditionStatus,
  Prisma,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateEditionDto,
  EditionStageDto,
  UpdateEditionDto,
} from './dto/edition.dto.js';

/** Etapy w kolejności chronologicznej (kolejność z enuma). */
export const STAGE_ORDER: readonly EditionStageKind[] =
  Object.values(EditionStageKind);

const STAGE_NAMES: Record<EditionStageKind, string> = {
  STAGE_I_SERIES_1: 'Etap I – seria 1',
  STAGE_I_SERIES_2: 'Etap I – seria 2',
  STAGE_II: 'Etap II',
  STAGE_III: 'Etap III (finał)',
};

/** Kolejność na liście: aktywna, szkice, zakończone (archiwum). */
const STATUS_ORDER: Record<EditionStatus, number> = {
  ACTIVE: 0,
  DRAFT: 1,
  FINISHED: 2,
};

export interface EditionStageView {
  kind: EditionStageKind;
  name: string;
  startsAt: Date | null;
  endsAt: Date | null;
}

export interface EditionView {
  id: string;
  name: string;
  status: EditionStatus;
  registrationStartsAt: Date;
  registrationEndsAt: Date;
  endsAt: Date;
  activatedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  stages: EditionStageView[];
}

interface StageDates {
  kind: EditionStageKind;
  startsAt: Date | null;
  endsAt: Date | null;
}

interface EditionDates {
  registrationStartsAt: Date;
  registrationEndsAt: Date;
  endsAt: Date;
}

const withStages = { stages: true } as const;
type EditionWithStages = Prisma.EditionGetPayload<{
  include: typeof withStages;
}>;

/**
 * Edycje konkursu (KOALA-17, KOALA-95). Edycja powstaje jako szkic,
 * aktywacja kończy (archiwizuje) poprzednią aktywną edycję – w danej chwili
 * aktywna jest najwyżej jedna. Danych zakończonych edycji nie usuwamy.
 */
@Injectable()
export class EditionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(status?: EditionStatus): Promise<EditionView[]> {
    const editions = await this.prisma.edition.findMany({
      where: status ? { status } : undefined,
      include: withStages,
    });
    return editions
      .sort(
        (a, b) =>
          STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
          b.registrationStartsAt.getTime() - a.registrationStartsAt.getTime() ||
          b.createdAt.getTime() - a.createdAt.getTime(),
      )
      .map(toView);
  }

  async get(id: string): Promise<EditionView> {
    return toView(await this.findOrThrow(this.prisma, id));
  }

  /** Aktywna edycja (publicznie – np. harmonogram na stronie). */
  async getActive(): Promise<EditionView> {
    const edition = await this.prisma.edition.findFirst({
      where: { status: EditionStatus.ACTIVE },
      include: withStages,
    });
    if (!edition) {
      throw new NoActiveEditionException();
    }
    return toView(edition);
  }

  /**
   * Warunek „drużyna bieżącej edycji” dla zapytań o drużyny (KOALA-17):
   * drużyny aktywnej edycji oraz te zgłoszone bez edycji (dołączą do
   * najbliższej aktywowanej). Drużyny zakończonych edycji są pomijane –
   * zostają w bazie jako archiwum. Zwraca też id aktywnej edycji.
   */
  async currentTeamScope(
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<{ editionId: string | null; where: Prisma.TeamWhereInput }> {
    const active = await db.edition.findFirst({
      where: { status: EditionStatus.ACTIVE },
      select: { id: true },
    });
    const editionId = active?.id ?? null;
    return {
      editionId,
      where: editionId
        ? { OR: [{ editionId }, { editionId: null }] }
        : { editionId: null },
    };
  }

  async create(dto: CreateEditionDto): Promise<EditionView> {
    const dates: EditionDates = {
      registrationStartsAt: new Date(dto.registrationStartsAt),
      registrationEndsAt: new Date(dto.registrationEndsAt),
      endsAt: new Date(dto.endsAt),
    };
    const stages = mergeStages([], dto.stages);
    validateDates(dates, stages);

    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.assertNameFree(tx, dto.name);
        const edition = await tx.edition.create({
          data: {
            name: dto.name,
            ...dates,
            // Zawsze komplet etapów – frontend dostaje stałą strukturę.
            stages: { create: stages },
          },
          include: withStages,
        });
        return toView(edition);
      });
    } catch (error) {
      throw mapUniqueViolation(error);
    }
  }

  async update(id: string, dto: UpdateEditionDto): Promise<EditionView> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const edition = await this.findOrThrow(tx, id);
        if (edition.status === EditionStatus.FINISHED) {
          throw new ConflictException(
            'Zakończonej edycji nie można edytować – jest częścią archiwum.',
          );
        }
        if (dto.name !== undefined && dto.name !== edition.name) {
          await this.assertNameFree(tx, dto.name, id);
        }

        const dates: EditionDates = {
          registrationStartsAt: dto.registrationStartsAt
            ? new Date(dto.registrationStartsAt)
            : edition.registrationStartsAt,
          registrationEndsAt: dto.registrationEndsAt
            ? new Date(dto.registrationEndsAt)
            : edition.registrationEndsAt,
          endsAt: dto.endsAt ? new Date(dto.endsAt) : edition.endsAt,
        };
        const stages = mergeStages(edition.stages, dto.stages);
        validateDates(dates, stages);

        for (const stage of stages) {
          await tx.editionStage.upsert({
            where: { editionId_kind: { editionId: id, kind: stage.kind } },
            update: { startsAt: stage.startsAt, endsAt: stage.endsAt },
            create: { ...stage, editionId: id },
          });
        }
        const updated = await tx.edition.update({
          where: { id },
          data: {
            ...(dto.name !== undefined ? { name: dto.name } : {}),
            ...dates,
          },
          include: withStages,
        });
        return toView(updated);
      });
    } catch (error) {
      throw mapUniqueViolation(error);
    }
  }

  /** Usunąć można tylko szkic – aktywna i zakończona edycja mają dane. */
  async remove(id: string): Promise<void> {
    const taskCount = await this.prisma.task.count({ where: { editionId: id } });
    if (taskCount > 0) {
      throw new ConflictException(
        'Nie można usunąć edycji, która ma przypisane zadania. Usuń najpierw zadania.',
      );
    }

    const { count } = await this.prisma.edition.deleteMany({
      where: { id, status: EditionStatus.DRAFT },
    });
    if (count === 0) {
      await this.findOrThrow(this.prisma, id);
      throw new ConflictException(
        'Usunąć można tylko szkic edycji. Aktywną edycję trzeba zakończyć – trafi do archiwum.',
      );
    }
  }

  /**
   * Aktywuje szkic. Dotychczas aktywna edycja zostaje zakończona
   * (zarchiwizowana) w tej samej transakcji, więc nigdy nie ma dwóch
   * aktywnych edycji ani chwili bez aktywnej.
   */
  async activate(id: string): Promise<EditionView> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const edition = await this.findOrThrow(tx, id);
        if (edition.status !== EditionStatus.DRAFT) {
          throw new ConflictException(
            edition.status === EditionStatus.ACTIVE
              ? 'Ta edycja jest już aktywna.'
              : 'Zakończonej edycji nie można ponownie aktywować.',
          );
        }
        const now = new Date();
        await tx.edition.updateMany({
          where: { status: EditionStatus.ACTIVE },
          data: { status: EditionStatus.FINISHED, finishedAt: now },
        });
        // Warunek na status chroni przed równoległym usunięciem/aktywacją.
        const { count } = await tx.edition.updateMany({
          where: { id, status: EditionStatus.DRAFT },
          data: { status: EditionStatus.ACTIVE, activatedAt: now },
        });
        if (count === 0) {
          throw new EditionChangedConcurrentlyException();
        }
        // Drużyny zgłoszone, gdy żadna edycja nie była aktywna, należą do
        // nowej edycji (drużyny poprzedniej zostają przy niej – archiwum).
        await tx.team.updateMany({
          where: { editionId: null },
          data: { editionId: id },
        });
        return toView(await this.findOrThrow(tx, id));
      });
    } catch (error) {
      // Indeks `editions_single_active`: inna edycja została aktywowana
      // równolegle w tym samym momencie.
      if (isUniqueViolation(error)) {
        throw new EditionChangedConcurrentlyException();
      }
      throw error;
    }
  }

  /** Kończy aktywną edycję – jej dane zostają w archiwum. */
  async finish(id: string): Promise<EditionView> {
    return this.prisma.$transaction(async (tx) => {
      const edition = await this.findOrThrow(tx, id);
      if (edition.status !== EditionStatus.ACTIVE) {
        throw new ConflictException(
          edition.status === EditionStatus.DRAFT
            ? 'Szkic nie jest aktywny – nie ma czego kończyć.'
            : 'Ta edycja jest już zakończona.',
        );
      }
      const { count } = await tx.edition.updateMany({
        where: { id, status: EditionStatus.ACTIVE },
        data: { status: EditionStatus.FINISHED, finishedAt: new Date() },
      });
      if (count === 0) {
        throw new EditionChangedConcurrentlyException();
      }
      return toView(await this.findOrThrow(tx, id));
    });
  }

  private async findOrThrow(
    db: Prisma.TransactionClient,
    id: string,
  ): Promise<EditionWithStages> {
    const edition = await db.edition.findUnique({
      where: { id },
      include: withStages,
    });
    if (!edition) {
      throw new EditionNotFoundException();
    }
    return edition;
  }

  /** Nazwa unikalna bez rozróżniania wielkości liter. */
  private async assertNameFree(
    db: Prisma.TransactionClient,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const taken = await db.edition.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (taken) {
      throw new EditionNameTakenException();
    }
  }
}

/**
 * Łączy zapisane etapy ze zmianami z żądania. Zwraca komplet etapów
 * w kolejności chronologicznej; brakujące mają puste daty.
 */
function mergeStages(
  current: ReadonlyArray<StageDates>,
  changes: EditionStageDto[] | undefined,
): StageDates[] {
  const seen = new Set<EditionStageKind>();
  for (const change of changes ?? []) {
    if (seen.has(change.kind)) {
      throw new BadRequestException(
        `Etap ${change.kind} podano więcej niż raz.`,
      );
    }
    seen.add(change.kind);
  }
  return STAGE_ORDER.map((kind) => {
    const saved = current.find((s) => s.kind === kind);
    const change = changes?.find((s) => s.kind === kind);
    const pick = (
      value: string | null | undefined,
      fallback: Date | null | undefined,
    ): Date | null =>
      value === undefined
        ? (fallback ?? null)
        : value === null
          ? null
          : new Date(value);
    return {
      kind,
      startsAt: pick(change?.startsAt, saved?.startsAt),
      endsAt: pick(change?.endsAt, saved?.endsAt),
    };
  });
}

/** Spójność harmonogramu – te same reguły pilnują ograniczenia CHECK w bazie. */
function validateDates(edition: EditionDates, stages: StageDates[]): void {
  const errors: string[] = [];
  if (edition.registrationStartsAt >= edition.registrationEndsAt) {
    errors.push('Zapisy muszą kończyć się później, niż się zaczynają.');
  }
  if (edition.registrationEndsAt > edition.endsAt) {
    errors.push(
      'Zapisy muszą zakończyć się najpóźniej w dniu zakończenia konkursu.',
    );
  }

  let previous: { name: string; last: Date } | undefined;
  for (const stage of stages) {
    const name = STAGE_NAMES[stage.kind];
    if (stage.startsAt && stage.endsAt && stage.startsAt >= stage.endsAt) {
      errors.push(`${name}: koniec musi być później niż początek.`);
    }
    const known = [stage.startsAt, stage.endsAt].filter(
      (d): d is Date => d !== null,
    );
    if (known.length === 0) continue;
    const first = known[0];
    const last = known[known.length - 1];
    if (first < edition.registrationStartsAt) {
      errors.push(`${name}: nie może zaczynać się przed otwarciem zapisów.`);
    }
    if (last > edition.endsAt) {
      errors.push(`${name}: musi zakończyć się przed końcem konkursu.`);
    }
    if (previous && first < previous.last) {
      errors.push(`${name}: musi zaczynać się po etapie „${previous.name}”.`);
    }
    previous = { name, last };
  }
  if (errors.length > 0) {
    throw new BadRequestException(errors);
  }
}

function toView(edition: EditionWithStages): EditionView {
  const { stages, ...rest } = edition;
  return {
    id: rest.id,
    name: rest.name,
    status: rest.status,
    registrationStartsAt: rest.registrationStartsAt,
    registrationEndsAt: rest.registrationEndsAt,
    endsAt: rest.endsAt,
    activatedAt: rest.activatedAt,
    finishedAt: rest.finishedAt,
    createdAt: rest.createdAt,
    updatedAt: rest.updatedAt,
    stages: STAGE_ORDER.flatMap((kind) => {
      const stage = stages.find((s) => s.kind === kind);
      return stage
        ? [
            {
              kind,
              name: STAGE_NAMES[kind],
              startsAt: stage.startsAt,
              endsAt: stage.endsAt,
            },
          ]
        : [];
    }),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

/** Wyścig przy unikalnej nazwie (dwa równoległe żądania) → 409, nie 500. */
function mapUniqueViolation(error: unknown): unknown {
  return isUniqueViolation(error) ? new EditionNameTakenException() : error;
}

export class EditionNotFoundException extends NotFoundException {
  constructor() {
    super('Edycja nie istnieje.');
  }
}

export class NoActiveEditionException extends NotFoundException {
  constructor() {
    super({
      message: 'Brak aktywnej edycji konkursu.',
      code: 'NO_ACTIVE_EDITION',
    });
  }
}

export class EditionNameTakenException extends ConflictException {
  constructor() {
    super('Edycja o tej nazwie już istnieje.');
  }
}

export class EditionChangedConcurrentlyException extends ConflictException {
  constructor() {
    super(
      'Edycja została w międzyczasie zmieniona. Odśwież listę i spróbuj ponownie.',
    );
  }
}
