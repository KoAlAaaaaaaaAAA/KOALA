/**
 * Zakłada (albo aktualizuje) konto administratora (KOALA-15, KOALA-91).
 * Publiczna rejestracja tworzy wyłącznie nauczycieli, więc pierwsze konto
 * ADMIN powstaje tym skryptem:
 *
 *   npm run seed:admin -- --email admin@koala.pl --password "Dlugie-Haslo-2026"
 *
 * Hasło można też podać w zmiennej ADMIN_PASSWORD (nie trafi wtedy do
 * historii powłoki). Konto jest od razu aktywne (e-mail potwierdzony).
 * Skrypt nie zamieni istniejącego konta innej roli (np. nauczyciela)
 * w administratora – trzeba użyć innego adresu.
 */
import { parseArgs } from 'node:util';
import { ConfigService } from '@nestjs/config';
import { Role } from '../generated/prisma/client.js';
import { hashPassword } from '../auth/password.js';
import { PrismaService } from '../prisma/prisma.service.js';

const MIN_PASSWORD_LENGTH = 10;

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    password: { type: 'string' },
    'first-name': { type: 'string', default: 'Administrator' },
    'last-name': { type: 'string', default: 'KOALA' },
  },
});

const email = values.email?.trim().toLowerCase();
const password = values.password ?? process.env.ADMIN_PASSWORD;

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Podaj poprawny adres: --email admin@przyklad.pl');
  process.exit(1);
}
if (!password || password.length < MIN_PASSWORD_LENGTH) {
  console.error(
    `Podaj hasło (--password albo ADMIN_PASSWORD), min. ${MIN_PASSWORD_LENGTH} znaków.`,
  );
  process.exit(1);
}

const prisma = new PrismaService(new ConfigService());
await prisma.$connect();
try {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing && existing.role !== Role.ADMIN) {
    console.error(
      `Konto ${email} istnieje i ma rolę ${existing.role}. Użyj innego adresu.`,
    );
    process.exitCode = 1;
  } else {
    const data = {
      passwordHash: await hashPassword(password),
      role: Role.ADMIN,
      firstName: values['first-name'].trim(),
      lastName: values['last-name'].trim(),
      emailVerifiedAt: existing?.emailVerifiedAt ?? new Date(),
      mustChangePassword: false,
      deactivatedAt: null,
      deactivationReason: null,
    };
    await prisma.user.upsert({
      where: { email },
      update: data,
      create: { ...data, email },
    });
    console.log(
      existing
        ? `Zaktualizowano administratora ${email} (nowe hasło).`
        : `Utworzono administratora ${email}. Zaloguj się na /login.`,
    );
  }
} finally {
  await prisma.$disconnect();
}

