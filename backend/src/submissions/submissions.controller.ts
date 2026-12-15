import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { AuthUser } from '../auth/jwt-payload.js';
import { Roles } from '../auth/roles.decorator.js';
import { Role } from '../generated/prisma/client.js';
import { CreateSubmissionDto } from './dto/submission.dto.js';
import {
  StudentTaskNotFoundException,
  type SubmissionReceipt,
  SubmissionsService,
  type SubmissionView,
} from './submissions.service.js';
import {
  MAX_SOLUTION_FILE_BYTES,
  type UploadedSolutionFile,
} from './submission-file.js';
import { UploadExceptionFilter } from './upload-exception.filter.js';

const TaskIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new StudentTaskNotFoundException(),
});

/** Rozwiązania zadań wysyłane przez uczniów (KOALA-104, KOALA-105). */
@Controller('tasks/:taskId/submissions')
@UseGuards(JwtAuthGuard)
@Roles(Role.STUDENT)
export class SubmissionsController {
  constructor(private readonly submissions: SubmissionsService) {}

  /**
   * POST /api/tasks/:taskId/submissions – multipart: `file` (PDF/JPG/PNG,
   * do 10 MB) i/lub `answerText`. Po końcu etapu – 403 SUBMISSION_CLOSED.
   * Zwraca potwierdzenie z numerem wersji i skrótem SHA-256 pliku.
   */
  @Post()
  @UseFilters(UploadExceptionFilter)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_SOLUTION_FILE_BYTES,
        files: 1,
        fields: 5,
        fieldSize: 64 * 1024,
      },
    }),
  )
  submit(
    @Param('taskId', TaskIdPipe) taskId: string,
    @Body() dto: CreateSubmissionDto,
    @UploadedFile() file: UploadedSolutionFile | undefined,
    @CurrentUser() user: AuthUser,
  ): Promise<SubmissionReceipt> {
    return this.submissions.submit(taskId, user.sub, dto, file);
  }

  /** GET /api/tasks/:taskId/submissions – historia wysyłek drużyny. */
  @Get()
  history(
    @Param('taskId', TaskIdPipe) taskId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<{ items: SubmissionView[] }> {
    return this.submissions.history(taskId, user.sub);
  }
}
