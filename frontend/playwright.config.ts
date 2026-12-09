import { defineConfig, devices } from '@playwright/test';

/**
 * Testy E2E frontendu (KOALA-146). Wymagają działającego systemu:
 *
 *   docker compose up -d --build     (w katalogu głównym repozytorium)
 *   cd frontend && npm run test:e2e
 *
 * E2E_BASE_URL – adres frontendu (domyślnie http://localhost:3001),
 * E2E_DATABASE_URL – baza, w której testy zakładają konta (domyślnie
 * baza z docker-compose na porcie 5433). Szczegóły: e2e/README.md.
 */
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3001',
    locale: 'pl-PL',
    actionTimeout: 10_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /edycje\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    // Testy edycji (KOALA-145) zmieniają aktywną edycję, która dotyczy
    // wszystkich drużyn – uruchamiamy je osobno, po pozostałych testach.
    {
      name: 'edycje',
      testMatch: /edycje\.spec\.ts/,
      dependencies: ['chromium'],
      fullyParallel: false,
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
