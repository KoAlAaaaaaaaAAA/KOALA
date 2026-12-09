import { vi } from 'vitest';

/** Wspólny mock `next/navigation` dla testów komponentów. */
export const router = {
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  prefetch: vi.fn(),
};

export let searchParams = new URLSearchParams();
export function setSearchParams(query: string) {
  searchParams = new URLSearchParams(query);
}

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => searchParams,
  useParams: () => ({}),
  usePathname: () => '/',
}));
