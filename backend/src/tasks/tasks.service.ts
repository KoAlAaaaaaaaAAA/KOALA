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
  Role,
  TaskType,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StudentTaskScopeService } from '../submissions/student-task-scope.service.js';
import {
  SubmissionsService,
  type SubmissionView,
} from '../submissions/submissions.service.js';
import type {
  CreateTaskDto,
  ListTasksQueryDto,
  UpdateTaskDto,
} from './dto/task.dto.js';

export interface TaskView {
  id: string;
  title: string;
  content: string;
  type: TaskType;
  maxPoints: number;
  answerKey?: string | null;
  published: boolean;
  edition: {
    id: string;
    name: string;
    status: EditionStatus;
  };
  stage: {
    id: string;
    kind: EditionStageKind;
    startsAt: Date | null;
    endsAt: Date | null;
  };
  category: {
    id: string;
    name: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Zadanie z perspektywy ucznia (KOALA-153): bez klucza odpowiedzi, z datą
 * publikacji (początek etapu) i stanem zgłoszenia jego drużyny.
 */
export interface StudentTaskView extends TaskView {
  publishedAt: Date | null;
  submissionStatus: 'NOT_SUBMITTED' | SubmissionView['status'];
  latestSubmission: SubmissionView | null;
}

export interface PaginatedTasksView<T extends TaskView = TaskView> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export class TaskNotFoundException extends NotFoundException {
  constructor() {
    super('Zadanie konkursowe nie istnieje.');
  }
}

const taskInclude = {
  edition: { select: { id: true, name: true, status: true } },
  stage: { select: { id: true, kind: true, startsAt: true, endsAt: true } },
  category: { select: { id: true, name: true } },
} satisfies Prisma.TaskInclude;

type TaskWithRelations = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

const STAFF_ROLES: ReadonlySet<Role> = new Set([
  Role.ORGANIZER,
  Role.CONTENT_EDITOR,
  Role.ADMIN,
  Role.JURY,
]);

/**
 * Zarządzanie zadaniami konkursowymi (KOALA-18, KOALA-98, KOALA-99).
 */
@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly studentScope: StudentTaskScopeService,
    private readonly submissions: SubmissionsService,
  ) {}

  async listCategories(): Promise<Array<{ id: string; name: string }>> {
    return this.prisma.teamCategory.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  async create(dto: CreateTaskDto, createdById: string): Promise<TaskView> {
    const editionId = await this.resolveEditionId(dto.editionId);
    const stageId = await this.resolveStageId(editionId, dto.stageKind);
    await this.assertCategoryExists(dto.categoryId);

    const answerKey = normalizeAnswerKey(dto.answerKey);
    assertAnswerKeyForType(dto.type, answerKey);

    const created = await this.prisma.task.create({
      data: {
        title: dto.title,
        content: dto.content,
        type: dto.type,
        maxPoints: dto.maxPoints,
        answerKey,
        editionId,
        stageId,
        categoryId: dto.categoryId,
        createdById,
      },
      include: taskInclude,
    });

    return toTaskView(created, true);
  }

  async list(
    query: ListTasksQueryDto,
    viewerRole: Role,
  ): Promise<PaginatedTasksView> {
    const isStaff = STAFF_ROLES.has(viewerRole);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const now = new Date();

    const where: Prisma.TaskWhereInput = {};
    if (query.editionId) where.editionId = query.editionId;
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.type) where.type = query.type;
    if (query.stageKind) where.stage = { kind: query.stageKind };
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { content: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (!isStaff) {
      where.edition = { status: EditionStatus.ACTIVE };
      where.stage = {
        ...(query.stageKind ? { kind: query.stageKind } : {}),
        startsAt: { lte: now },
      };
    }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        include: taskInclude,
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.task.count({ where }),
    ]);

    return {
      items: rows.map((row) => toTaskView(row, isStaff, now)),
      total,
      page,
      limit,
    };
  }

  /**
   * Opublikowane zadania dla drużyny ucznia (KOALA-153): tylko aktywna
   * edycja, kategoria drużyny i etapy, które już się rozpoczęły – od
   * najnowszych. Uczeń bez drużyny w aktywnej edycji dostaje pustą listę.
   */
  async listForStudent(
    query: ListTasksQueryDto,
    studentId: string,
  ): Promise<PaginatedTasksView<StudentTaskView>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const scope = await this.studentScope.forStudent(studentId);
    if (!scope) {
      return { items: [], total: 0, page, limit };
    }

    const now = new Date();
    const published = this.studentScope.publishedTasksWhere(scope, now);
    const where: Prisma.TaskWhereInput = {
      ...published,
      stage: {
        ...(published.stage as Prisma.EditionStageWhereInput),
        ...(query.stageKind ? { kind: query.stageKind } : {}),
      },
    };
    if (query.type) where.type = query.type;
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { content: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        include: taskInclude,
        orderBy: [{ stage: { startsAt: 'desc' } }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.task.count({ where }),
    ]);
    const latest = await this.submissions.latestForTeam(
      scope.teamId,
      rows.map((row) => row.id),
    );

    return {
      items: rows.map((row) =>
        toStudentTaskView(row, latest.get(row.id) ?? null, now),
      ),
      total,
      page,
      limit,
    };
  }

  /** Jedno zadanie dla ucznia – tylko z zakresu jego drużyny (KOALA-153). */
  async findOneForStudent(
    id: string,
    studentId: string,
  ): Promise<StudentTaskView> {
    const now = new Date();
    const scope = await this.studentScope.forStudent(studentId);
    const task =
      scope &&
      (await this.prisma.task.findFirst({
        where: { id, ...this.studentScope.publishedTasksWhere(scope, now) },
        include: taskInclude,
      }));
    if (!scope || !task) throw new TaskNotFoundException();

    const latest = await this.submissions.latestForTeam(scope.teamId, [id]);
    return toStudentTaskView(task, latest.get(id) ?? null, now);
  }

  async findOne(id: string, viewerRole: Role): Promise<TaskView> {
    const isStaff = STAFF_ROLES.has(viewerRole);
    const task = await this.prisma.task.findUnique({
      where: { id },
      include: taskInclude,
    });
    if (!task) throw new TaskNotFoundException();

    const now = new Date();
    if (!isStaff && !isTaskPublished(task, now)) {
      throw new TaskNotFoundException();
    }
    return toTaskView(task, isStaff, now);
  }

  async update(id: string, dto: UpdateTaskDto): Promise<TaskView> {
    const existing = await this.prisma.task.findUnique({
      where: { id },
      include: taskInclude,
    });
    if (!existing) throw new TaskNotFoundException();

    if (existing.edition.status === EditionStatus.FINISHED) {
      throw new ConflictException(
        'Nie można edytować zadania w zakończonej edycji – jest częścią archiwum.',
      );
    }

    const nextType = dto.type ?? existing.type;
    const nextAnswerKey =
      dto.answerKey !== undefined
        ? normalizeAnswerKey(dto.answerKey)
        : existing.answerKey;
    assertAnswerKeyForType(nextType, nextAnswerKey);

    if (
      dto.maxPoints !== undefined &&
      dto.maxPoints !== existing.maxPoints &&
      isTaskPublished(existing, new Date()) &&
      (await this.hasSubmissions(id))
    ) {
      throw new ConflictException(
        'Nie można zmienić maksymalnej liczby punktów po opublikowaniu zadania i przesłaniu odpowiedzi przez drużyny.',
      );
    }

    const nextEditionId =
      dto.editionId !== undefined && dto.editionId !== existing.editionId
        ? await this.resolveEditionId(dto.editionId)
        : existing.editionId;
    const nextStageKind = dto.stageKind ?? existing.stage.kind;
    const nextStageId =
      dto.editionId !== undefined || dto.stageKind !== undefined
        ? await this.resolveStageId(nextEditionId, nextStageKind)
        : existing.stageId;

    if (dto.categoryId !== undefined) {
      await this.assertCategoryExists(dto.categoryId);
    }

    const updated = await this.prisma.task.update({
      where: { id },
      data: {
        title: dto.title,
        content: dto.content,
        type: dto.type,
        maxPoints: dto.maxPoints,
        answerKey: dto.answerKey !== undefined ? nextAnswerKey : undefined,
        editionId: nextEditionId,
        stageId: nextStageId,
        categoryId: dto.categoryId,
      },
      include: taskInclude,
    });

    return toTaskView(updated, true);
  }

  async remove(id: string): Promise<void> {
    const existing = await this.prisma.task.findUnique({
      where: { id },
      select: { id: true, edition: { select: { status: true } } },
    });
    if (!existing) throw new TaskNotFoundException();
    if (existing.edition.status === EditionStatus.FINISHED) {
      throw new ConflictException(
        'Nie można usunąć zadania z zakończonej edycji – jest częścią archiwum.',
      );
    }
    if (await this.hasSubmissions(id)) {
      throw new ConflictException(
        'Nie można usunąć zadania, do którego drużyny przesłały już rozwiązania.',
      );
    }

    await this.prisma.task.delete({ where: { id } });
  }

  /** Czy drużyny przesłały już rozwiązania do zadania (KOALA-105). */
  protected async hasSubmissions(taskId: string): Promise<boolean> {
    const count = await this.prisma.submission.count({
      where: { taskId },
      take: 1,
    });
    return count > 0;
  }

  private async resolveEditionId(editionId?: string): Promise<string> {
    if (editionId) {
      const edition = await this.prisma.edition.findUnique({
        where: { id: editionId },
        select: { id: true, status: true },
      });
      if (!edition) {
        throw new NotFoundException('Wybrana edycja konkursu nie istnieje.');
      }
      if (edition.status === EditionStatus.FINISHED) {
        throw new ConflictException(
          'Nie można przypisać zadania do zakończonej edycji – jest częścią archiwum.',
        );
      }
      return edition.id;
    }

    const active = await this.prisma.edition.findFirst({
      where: { status: EditionStatus.ACTIVE },
      select: { id: true },
    });
    if (!active) {
      throw new BadRequestException(
        'Brak aktywnej edycji konkursu. Wskaż editionId lub aktywuj edycję.',
      );
    }
    return active.id;
  }

  private async resolveStageId(
    editionId: string,
    kind: EditionStageKind,
  ): Promise<string> {
    const stage = await this.prisma.editionStage.findUnique({
      where: { editionId_kind: { editionId, kind } },
      select: { id: true },
    });
    if (!stage) {
      throw new BadRequestException(
        'Wybrany etap nie istnieje w tej edycji konkursu.',
      );
    }
    return stage.id;
  }

  private async assertCategoryExists(categoryId: string): Promise<void> {
    const category = await this.prisma.teamCategory.findUnique({
      where: { id: categoryId },
      select: { id: true },
    });
    if (!category) {
      throw new NotFoundException('Wybrana kategoria wiekowa nie istnieje.');
    }
  }
}

function normalizeAnswerKey(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function assertAnswerKeyForType(
  type: TaskType,
  answerKey: string | null | undefined,
): void {
  if (type === TaskType.SHORT_ANSWER && !answerKey) {
    throw new BadRequestException(
      'Zadanie z krótką odpowiedzią wymaga podania klucza odpowiedzi.',
    );
  }
}

function isTaskPublished(task: TaskWithRelations, now: Date): boolean {
  return (
    task.edition.status === EditionStatus.ACTIVE &&
    task.stage.startsAt !== null &&
    task.stage.startsAt <= now
  );
}

function toStudentTaskView(
  task: TaskWithRelations,
  latestSubmission: SubmissionView | null,
  now: Date,
): StudentTaskView {
  return {
    ...toTaskView(task, false, now),
    publishedAt: task.stage.startsAt,
    submissionStatus: latestSubmission?.status ?? 'NOT_SUBMITTED',
    latestSubmission,
  };
}

function toTaskView(
  task: TaskWithRelations,
  includeAnswerKey: boolean,
  now = new Date(),
): TaskView {
  const view: TaskView = {
    id: task.id,
    title: task.title,
    content: task.content,
    type: task.type,
    maxPoints: task.maxPoints,
    published: isTaskPublished(task, now),
    edition: task.edition,
    stage: task.stage,
    category: task.category,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
  if (includeAnswerKey) {
    view.answerKey = task.answerKey;
  }
  return view;
}
