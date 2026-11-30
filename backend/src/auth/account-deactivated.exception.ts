import { ForbiddenException } from '@nestjs/common';

/**
 * Konto wyłączone przez administratora (KOALA-91). Kod `ACCOUNT_DEACTIVATED`
 * pozwala frontendowi pokazać właściwy komunikat zamiast „potwierdź e-mail”.
 */
export class AccountDeactivatedException extends ForbiddenException {
  constructor() {
    super({
      message:
        'Konto zostało dezaktywowane przez administratora. Skontaktuj się z organizatorem konkursu.',
      code: 'ACCOUNT_DEACTIVATED',
    });
  }
}

