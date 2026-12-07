/**
 * Zakłada (albo aktualizuje) konto administratora (KOALA-15, KOALA-91)
 * lub organizatora (KOALA-142). Publiczna rejestracja tworzy wyłącznie
 * nauczycieli, więc konta ADMIN i ORGANIZER powstają tym skryptem:
 *
 *   npm run seed:admin -- --email admin@koala.pl --password "Dlugie-Haslo-2026"
 *   npm run seed:organizer -- --email org@koala.pl --password "Dlugie-Haslo-2026"
 *
 * (`seed:organizer` to ten sam skrypt z `--role ORGANIZER`.)
 * Hasło można też podać w zmiennej ADMIN_PASSWORD (nie trafi wtedy do
 * historii powłoki). Konto jest od razu aktywne (e-mail potwierdzony).
 * Skrypt nie zmieni roli istniejącego konta (np. nauczyciela w organizatora)
 * – trzeba użyć innego adresu.
 */
import { parseArgs } from 'node:util';
import { ConfigService } from '@nestjs/config';
import { Role } from '../generated/prisma/client.js';
import { hashPassword } from '../auth/password.js';
import { PrismaService } from '../prisma/prisma.service.js';

const MIN_PASSWORD_LENGTH = 10;

/** Role, które można nadać tym skryptem, z domyślnym imieniem i opisem. */
const STAFF_ROLES = {
  [Role.ADMIN]: { firstName: 'Administrator', label: 'administratora' },
  [Role.ORGANIZER]: { firstName: 'Organizator', label: 'organizatora' },
} as const;
type StaffRole = keyof typeof STAFF_ROLES;

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    password: { type: 'string' },
    role: { type: 'string', default: Role.ADMIN },
    'first-name': { type: 'string' },
    'last-name': { type: 'string' },
  },
});

const role = values.role.trim().toUpperCase();
if (!Object.hasOwn(STAFF_ROLES, role)) {
  console.error(
    `Nieznana rola "${values.role}". Dozwolone: ${Object.keys(STAFF_ROLES).join(', ')}.`,
  );
  process.exit(1);
}
const staff = STAFF_ROLES[role as StaffRole];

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
  if (existing && existing.role !== role) {
    console.error(
      `Konto ${email} istnieje i ma rolę ${existing.role}. Użyj innego adresu.`,
    );
    process.exitCode = 1;
  } else {
    const firstName = values['first-name']?.trim();
    const lastName = values['last-name']?.trim();
    const data = {
      passwordHash: await hashPassword(password),
      role: role as StaffRole,
      // Przy aktualizacji nie nadpisujemy imienia i nazwiska domyślnymi.
      ...(firstName ? { firstName } : {}),
      ...(lastName ? { lastName } : {}),
      emailVerifiedAt: existing?.emailVerifiedAt ?? new Date(),
      mustChangePassword: false,
      deactivatedAt: null,
      deactivationReason: null,
    };
    await prisma.user.upsert({
      where: { email },
      update: data,
      create: {
        firstName: staff.firstName,
        lastName: 'KOALA',
        ...data,
        email,
      },
    });
    console.log(
      existing
        ? `Zaktualizowano konto ${staff.label} ${email} (nowe hasło).`
        : `Utworzono konto ${staff.label} ${email}. Zaloguj się na /login.`,
    );
  }
} finally {
  await prisma.$disconnect();
}
