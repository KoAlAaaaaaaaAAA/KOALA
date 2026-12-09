import { cleanupTestData } from './support/db';

/** Usuwa konta założone przez testy – reszta lokalnej bazy zostaje. */
export default async function globalTeardown() {
  await cleanupTestData();
}
