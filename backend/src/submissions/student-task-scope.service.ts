import { Injectable } from '@nestjs/common';
import { EditionStatus, Prisma, Role } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Drużyna ucznia w aktywnej edycji – zakres zadań, które uczeń widzi. */
export interface StudentTaskScope {
  teamId: string;
  categoryId: string;
  editionId: string;
}

/**
 * Które zadania widzi uczeń (KOALA-104, KOALA-153): tylko z aktywnej edycji,
 * z kategorii wiekowej jego drużyny i z etapu, który już się rozpoczął
 * (data rozpoczęcia etapu = data publikacji zadania).
 */
@Injectable()
export class StudentTaskScopeService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Drużyna ucznia w aktywnej edycji albo null (brak aktywnej edycji, brak
   * drużyny lub drużyna z zakończonej edycji). Drużyna zgłoszona bez edycji
   * należy do bieżącej – tak jak w profilu ucznia (KOALA-17).
   */
  async forStudent(userId: string): Promise<StudentTaskScope | null> {
    const [active, student] = await Promise.all([
      this.prisma.edition.findFirst({
        where: { status: EditionStatus.ACTIVE },
        select: { id: true },
      }),
      this.prisma.user.findFirst({
        where: { id: userId, role: Role.STUDENT },
        select: {
          team: { select: { id: true, categoryId: true, editionId: true } },
        },
      }),
    ]);
    const team = student?.team;
    if (!active || !team) return null;
    if (team.editionId !== null && team.editionId !== active.id) return null;
    return {
      teamId: team.id,
      categoryId: team.categoryId,
      editionId: active.id,
    };
  }

  /** Warunek na opublikowane zadania z zakresu drużyny. */
  publishedTasksWhere(
    scope: StudentTaskScope,
    now: Date,
  ): Prisma.TaskWhereInput {
    return {
      editionId: scope.editionId,
      categoryId: scope.categoryId,
      edition: { status: EditionStatus.ACTIVE },
      stage: { startsAt: { lte: now } },
    };
  }
}
