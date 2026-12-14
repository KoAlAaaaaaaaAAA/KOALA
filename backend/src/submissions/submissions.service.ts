import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Prisma, SubmissionStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateSubmissionDto } from './dto/submission.dto.js';
import { StudentTaskScopeService } from './student-task-scope.service.js';
import {
  type CheckedSolutionFile,
  checkSolutionFile,
  FILE_TOO_LARGE_MESSAGE,
  type UploadedSolutionFile,
} from './submission-file.js';

/** Wersja zgłoszenia drużyny (bez zawartości pliku). */
export interface SubmissionView {
  id: string;
  taskId: string;
  teamId: string;
  version: number;
  status: SubmissionStatus;
  answerText: string | null;
  fileName: string | null;
  fileType: string | null;
  fileSize: number | null;
  fileSha256: string | null;
  submittedAt: Date;
  submittedBy: { id: string; firstName: string; login: string | null } | null;
}

export const submissionSelect = {
  id: true,
  taskId: true,
  teamId: true,
  version: true,
  status: true,
  answerText: true,
  fileName: true,
  fileType: true,
  fileSize: true,
  fileSha256: true,
  submittedAt: true,
  submittedBy: { select: { id: true, firstName: true, login: true } },
} satisfies Prisma.SubmissionSelect;

/** Potwierdzenie przyjęcia rozwiązania (KOALA-105). */
export interface SubmissionReceipt {
  message: string;
  submission: SubmissionView;
}

/** To samo co w module zadań – uczeń nie odróżni braku zadania od braku dostępu. */
export class StudentTaskNotFoundException extends NotFoundException {
  constructor() {
    super('Zadanie konkursowe nie istnieje.');
  }
}

/**
 * Przesyłanie rozwiązań przez uczniów (KOALA-104). Uczeń wysyła odpowiedź
 * w imieniu swojej drużyny; plik trafia do PostgreSQL (tabela
 * `submission_files`). Każda wysyłka to nowa wersja – poprzednia dostaje
 * status SUPERSEDED, a historia zostaje w bazie (KOALA-105).
 */
@Injectable()
export class SubmissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: StudentTaskScopeService,
  ) {}

  async submit(
    taskId: string,
    studentId: string,
    dto: CreateSubmissionDto,
    upload?: UploadedSolutionFile,
  ): Promise<SubmissionReceipt> {
    const now = new Date();
    const { teamId } = await this.findOpenTask(taskId, studentId, now);

    const file = upload ? validateUpload(upload) : undefined;
    const answerText = dto.answerText ?? null;
    if (!file && !answerText) {
      throw new BadRequestException(
        'Załącz plik z rozwiązaniem (PDF, JPG lub PNG) albo wpisz odpowiedź.',
      );
    }

    try {
      const submission = await this.prisma.$transaction(async (tx) => {
        const last = await tx.submission.findFirst({
          where: { taskId, teamId },
          orderBy: { version: 'desc' },
          select: { version: true },
        });
        await tx.submission.updateMany({
          where: { taskId, teamId, status: SubmissionStatus.SUBMITTED },
          data: { status: SubmissionStatus.SUPERSEDED },
        });
        return tx.submission.create({
          data: {
            taskId,
            teamId,
            submittedById: studentId,
            version: (last?.version ?? 0) + 1,
            answerText,
            ...(file && {
              fileName: file.fileName,
              fileType: file.fileType,
              fileSize: file.fileSize,
              fileSha256: file.fileSha256,
              file: { create: { data: new Uint8Array(file.data) } },
            }),
          },
          select: submissionSelect,
        });
      });
      return { message: 'Rozwiązanie zostało zapisane.', submission };
    } catch (error) {
      // Dwie równoległe wysyłki tej samej drużyny dostały ten sam numer wersji.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ktoś z drużyny właśnie wysłał rozwiązanie. Odśwież stronę i spróbuj ponownie.',
        );
      }
      throw error;
    }
  }

  /**
   * Historia wysyłek drużyny do zadania (od najnowszej). Dostępna także po
   * końcu etapu – uczeń widzi, co drużyna przesłała.
   */
  async history(
    taskId: string,
    studentId: string,
  ): Promise<{ items: SubmissionView[] }> {
    const now = new Date();
    const scope = await this.scope.forStudent(studentId);
    const task =
      scope &&
      (await this.prisma.task.findFirst({
        where: { id: taskId, ...this.scope.publishedTasksWhere(scope, now) },
        select: { id: true },
      }));
    if (!scope || !task) {
      throw new StudentTaskNotFoundException();
    }
    const items = await this.prisma.submission.findMany({
      where: { taskId, teamId: scope.teamId },
      orderBy: { version: 'desc' },
      select: submissionSelect,
    });
    return { items };
  }

  /** Najnowsze wersje zgłoszeń drużyny do podanych zadań (KOALA-153). */
  async latestForTeam(
    teamId: string,
    taskIds: string[],
  ): Promise<Map<string, SubmissionView>> {
    if (taskIds.length === 0) return new Map();
    const rows = await this.prisma.submission.findMany({
      where: { teamId, taskId: { in: taskIds } },
      orderBy: [{ taskId: 'asc' }, { version: 'desc' }],
      distinct: ['taskId'],
      select: submissionSelect,
    });
    return new Map(rows.map((row) => [row.taskId, row]));
  }

  /**
   * Zadanie, do którego drużyna ucznia może teraz wysłać rozwiązanie:
   * opublikowane, z jej kategorii i aktywnej edycji, przed końcem etapu.
   */
  private async findOpenTask(
    taskId: string,
    studentId: string,
    now: Date,
  ): Promise<{ teamId: string }> {
    const scope = await this.scope.forStudent(studentId);
    if (!scope) {
      throw new ForbiddenException({
        message: 'Nie należysz do drużyny w aktywnej edycji konkursu.',
        code: 'NO_ACTIVE_TEAM',
      });
    }
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, ...this.scope.publishedTasksWhere(scope, now) },
      select: { stage: { select: { endsAt: true } } },
    });
    if (!task) {
      throw new StudentTaskNotFoundException();
    }
    if (task.stage.endsAt && task.stage.endsAt <= now) {
      throw new ForbiddenException({
        message: 'Czas na przesłanie rozwiązania etapu upłynął.',
        code: 'SUBMISSION_CLOSED',
      });
    }
    return { teamId: scope.teamId };
  }
}

function validateUpload(upload: UploadedSolutionFile): CheckedSolutionFile {
  const result = checkSolutionFile(upload);
  if (result.ok) return result.file;
  if (result.message === FILE_TOO_LARGE_MESSAGE) {
    throw new PayloadTooLargeException(result.message);
  }
  throw new BadRequestException(result.message);
}
