import {
  type ArgumentsHost,
  BadRequestException,
  Catch,
  type ExceptionFilter,
  HttpException,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { Response } from 'express';
import { FILE_TOO_LARGE_MESSAGE } from './submission-file.js';

/**
 * Błędy multera (np. „File too large”, „Unexpected field”) przychodzą po
 * angielsku – zamieniamy je na komunikaty dla ucznia. Pozostałe wyjątki
 * przechodzą bez zmian.
 */
@Catch(HttpException)
export class UploadExceptionFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    let mapped = exception;
    if (exception instanceof PayloadTooLargeException) {
      mapped = new PayloadTooLargeException(FILE_TOO_LARGE_MESSAGE);
    } else if (
      exception instanceof BadRequestException &&
      /^(Unexpected field|Too many|Field name|Multipart|Unexpected end)/i.test(
        exception.message,
      )
    ) {
      mapped = new BadRequestException(
        'Nieprawidłowy formularz. Wyślij jeden plik w polu „file” i opcjonalnie odpowiedź w polu „answerText”.',
      );
    }
    response.status(mapped.getStatus()).json(mapped.getResponse());
  }
}
