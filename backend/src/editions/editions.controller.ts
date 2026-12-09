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
import { Role } from '../generated/prisma/client.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import {
  CreateEditionDto,
  ListEditionsQueryDto,
  UpdateEditionDto,
} from './dto/edition.dto.js';
import {
  EditionNotFoundException,
  EditionsService,
  type EditionView,
} from './editions.service.js';

/** Niepoprawne id w ścieżce traktujemy jak nieistniejącą edycję (404). */
const EditionIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new EditionNotFoundException(),
});

/**
 * Zarządzanie edycjami: organizator (KOALA-142) oraz administrator.
 * Brak tokenu – 401, inna rola (nauczyciel, uczeń, jury…) – 403.
 */
const ManageEditions = () =>
  applyDecorators(UseGuards(JwtAuthGuard), Roles(Role.ORGANIZER, Role.ADMIN));

/** Edycje konkursu (KOALA-17, KOALA-95). */
@Controller('editions')
export class EditionsController {
  constructor(private readonly editions: EditionsService) {}

  /**
   * GET /api/editions/active – aktywna edycja z harmonogramem. Publiczne
   * (strona główna, formularze zapisów); 404 `NO_ACTIVE_EDITION`, gdy brak.
   */
  @Get('active')
  active(): Promise<EditionView> {
    return this.editions.getActive();
  }

  /** GET /api/editions?status= – wszystkie edycje: aktywna, szkice, archiwum. */
  @Get()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ORGANIZER, Role.CONTENT_EDITOR, Role.ADMIN)
  list(@Query() query: ListEditionsQueryDto): Promise<EditionView[]> {
    return this.editions.list(query.status);
  }

  /** GET /api/editions/:id */
  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ORGANIZER, Role.CONTENT_EDITOR, Role.ADMIN)
  get(@Param('id', EditionIdPipe) id: string): Promise<EditionView> {
    return this.editions.get(id);
  }

  /** POST /api/editions – nowa edycja (szkic). */
  @Post()
  @ManageEditions()
  create(@Body() dto: CreateEditionDto): Promise<EditionView> {
    return this.editions.create(dto);
  }

  /** PATCH /api/editions/:id – zmiana nazwy, dat i etapów (nie dla zakończonej). */
  @Patch(':id')
  @ManageEditions()
  update(
    @Param('id', EditionIdPipe) id: string,
    @Body() dto: UpdateEditionDto,
  ): Promise<EditionView> {
    return this.editions.update(id, dto);
  }

  /** DELETE /api/editions/:id – tylko szkic. */
  @Delete(':id')
  @ManageEditions()
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', EditionIdPipe) id: string): Promise<void> {
    return this.editions.remove(id);
  }

  /** POST /api/editions/:id/activate – szkic → aktywna; poprzednia aktywna → zakończona. */
  @Post(':id/activate')
  @ManageEditions()
  @HttpCode(HttpStatus.OK)
  activate(@Param('id', EditionIdPipe) id: string): Promise<EditionView> {
    return this.editions.activate(id);
  }

  /** POST /api/editions/:id/finish – aktywna → zakończona (archiwum). */
  @Post(':id/finish')
  @ManageEditions()
  @HttpCode(HttpStatus.OK)
  finish(@Param('id', EditionIdPipe) id: string): Promise<EditionView> {
    return this.editions.finish(id);
  }
}
