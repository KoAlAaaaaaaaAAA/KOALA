import { cleanupTestData, restoreEditions } from './support/db';

/** Usuwa dane założone przez testy – reszta lokalnej bazy zostaje. */
export default async function globalTeardown() {
  await cleanupTestData();
  await restoreEditions();
}
