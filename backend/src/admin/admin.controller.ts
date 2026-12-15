import {
  Body,
  Controller,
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
import { Role } from '../generated/prisma/client.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { AuthUser } from '../auth/jwt-payload.js';
import { Roles } from '../auth/roles.decorator.js';
import {
  type AdminCategoryView,
  type AdminEditionView,
  type AdminSchoolRow,
  type AdminTeacherRow,
  type AdminTeamRow,
  type AdminUserDetails,
  type AdminUserListItem,
  AdminService,
  type Paginated,
  UserNotFoundException,
} from './admin.service.js';
import {
  DeactivateUserDto,
  ListSchoolsQueryDto,
  ListTeachersQueryDto,
  ListTeamsQueryDto,
  ListUsersQueryDto,
  UpdateUserRolesDto,
} from './dto/admin.dto.js';

/** Niepoprawne id w ścieżce traktujemy jak nieistniejące konto (404). */
const UserIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new UserNotFoundException(),
});

/**
 * Panel administratora (KOALA-15). Cały kontroler wymaga roli ADMIN –
 * nauczyciel i uczeń dostają 403, brak tokenu – 401 (KOALA-91).
 */
@Controller('admin')
@UseGuards(JwtAuthGuard)
@Roles(Role.ADMIN)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  /** GET /api/admin/categories – kategorie wiekowe do filtra. */
  @Get('categories')
  categories(): Promise<AdminCategoryView[]> {
    return this.admin.listCategories();
  }

  /** GET /api/admin/editions – edycje do filtra drużyn z liczbą drużyn. */
  @Get('editions')
  editions(): Promise<AdminEditionView[]> {
    return this.admin.listEditions();
  }

  /** GET /api/admin/schools?page&pageSize&search */
  @Get('schools')
  schools(
    @Query() query: ListSchoolsQueryDto,
  ): Promise<Paginated<AdminSchoolRow>> {
    return this.admin.listSchools(query);
  }

  /** GET /api/admin/teachers?page&pageSize&search&status&categoryId&schoolName&schoolCity&sort */
  @Get('teachers')
  teachers(
    @Query() query: ListTeachersQueryDto,
  ): Promise<Paginated<AdminTeacherRow>> {
    return this.admin.listTeachers(query);
  }

  /** GET /api/admin/teams?page&pageSize&search&categoryId&teacherId&editionId&status&sort */
  @Get('teams')
  teams(@Query() query: ListTeamsQueryDto): Promise<Paginated<AdminTeamRow>> {
    return this.admin.listTeams(query);
  }

  /** GET /api/admin/users?page&pageSize&search&role&status&sort (KOALA-148) */
  @Get('users')
  users(
    @Query() query: ListUsersQueryDto,
  ): Promise<Paginated<AdminUserListItem>> {
    return this.admin.listUsers(query);
  }

  /** GET /api/admin/users/:id – szczegóły konta (nauczyciel, uczeń, inne role). */
  @Get('users/:id')
  user(@Param('id', UserIdPipe) id: string): Promise<AdminUserDetails> {
    return this.admin.getUser(id);
  }

  /**
   * PATCH /api/admin/users/:id/roles – `{ roles: Role[] }` (KOALA-149).
   * Odebranie sobie roli ADMIN – 403 CANNOT_REMOVE_OWN_ADMIN.
   */
  @Patch('users/:id/roles')
  updateRoles(
    @CurrentUser() admin: AuthUser,
    @Param('id', UserIdPipe) id: string,
    @Body() dto: UpdateUserRolesDto,
  ): Promise<AdminUserDetails> {
    return this.admin.updateRoles(admin.sub, id, dto.roles);
  }

  /** POST /api/admin/users/:id/deactivate – `{ reason? }`, blokuje konto. */
  @Post('users/:id/deactivate')
  @HttpCode(HttpStatus.OK)
  deactivate(
    @CurrentUser() admin: AuthUser,
    @Param('id', UserIdPipe) id: string,
    @Body() dto: DeactivateUserDto,
  ): Promise<AdminUserDetails> {
    return this.admin.deactivateUser(admin.sub, id, dto.reason);
  }

  /** POST /api/admin/users/:id/reactivate – przywraca dostęp do konta. */
  @Post('users/:id/reactivate')
  @HttpCode(HttpStatus.OK)
  reactivate(@Param('id', UserIdPipe) id: string): Promise<AdminUserDetails> {
    return this.admin.reactivateUser(id);
  }
}
