import {
  applyDecorators,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../auth/jwt-payload.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { Role } from '../generated/prisma/client.js';
import {
  CreateTaskDto,
  ListTasksQueryDto,
  UpdateTaskDto,
} from './dto/task.dto.js';
import {
  type PaginatedTasksView,
  type StudentTaskView,
  TaskNotFoundException,
  TasksService,
  type TaskView,
} from './tasks.service.js';

const TaskIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new TaskNotFoundException(),
});

/** Zarządzanie bazą zadań: organizator, edytor treści oraz administrator. */
const ManageTasks = () =>
  applyDecorators(
    UseGuards(JwtAuthGuard),
    Roles(Role.ORGANIZER, Role.CONTENT_EDITOR, Role.ADMIN),
  );

/** Zadania konkursowe (KOALA-18, KOALA-99). */
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Post()
  @ManageTasks()
  create(
    @Body() dto: CreateTaskDto,
    @CurrentUser() user: AuthUser,
  ): Promise<TaskView> {
    return this.tasks.create(dto, user.sub);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  list(
    @Query() query: ListTasksQueryDto,
    @CurrentUser() user: AuthUser,
  ): Promise<PaginatedTasksView | PaginatedTasksView<StudentTaskView>> {
    // Uczeń widzi tylko opublikowane zadania swojej drużyny (KOALA-153).
    if (user.role === Role.STUDENT) {
      return this.tasks.listForStudent(query, user.sub);
    }
    return this.tasks.list(query, user.role);
  }

  @Get('categories')
  @UseGuards(JwtAuthGuard)
  categories(): Promise<Array<{ id: string; name: string }>> {
    return this.tasks.listCategories();
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  findOne(
    @Param('id', TaskIdPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<TaskView | StudentTaskView> {
    if (user.role === Role.STUDENT) {
      return this.tasks.findOneForStudent(id, user.sub);
    }
    return this.tasks.findOne(id, user.role);
  }

  @Patch(':id')
  @ManageTasks()
  update(
    @Param('id', TaskIdPipe) id: string,
    @Body() dto: UpdateTaskDto,
  ): Promise<TaskView> {
    return this.tasks.update(id, dto);
  }

  @Delete(':id')
  @ManageTasks()
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', TaskIdPipe) id: string): Promise<void> {
    return this.tasks.remove(id);
  }
}
