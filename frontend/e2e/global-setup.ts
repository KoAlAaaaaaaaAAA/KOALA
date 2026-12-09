import { cleanupTestData, seedBaseData } from './support/db';

/** Czyści pozostałości po poprzednim uruchomieniu i zakłada dane bazowe. */
export default async function globalSetup() {
  await cleanupTestData();
  await seedBaseData();
}
