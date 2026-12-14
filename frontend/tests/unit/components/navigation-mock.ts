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

export let routeParams: Record<string, string> = {};
export function setRouteParams(params: Record<string, string>) {
  routeParams = params;
}

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => searchParams,
  useParams: () => routeParams,
  usePathname: () => '/',
}));
