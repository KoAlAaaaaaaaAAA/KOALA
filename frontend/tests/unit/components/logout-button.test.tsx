// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LogoutButton } from '@/components/logout-button';
import { jsonResponse, mockFetch } from '../helpers';

describe('LogoutButton', () => {
  const assign = vi.fn();
  beforeEach(() => {
    assign.mockReset();
    vi.stubGlobal('location', { ...window.location, assign });
  });

  it.each([
    ['teacher', '/api/auth/logout', '/login'],
    ['student', '/api/student/logout', '/student/login'],
  ] as const)('%s: wylogowuje i przechodzi na %s', async (kind, endpoint, target) => {
    const fetch = mockFetch(jsonResponse({ success: true }));
    render(<LogoutButton kind={kind} />);
    await userEvent.click(screen.getByRole('button', { name: 'Wyloguj' }));
    expect(fetch.mock.calls[0][0]).toBe(endpoint);
    expect(assign).toHaveBeenCalledWith(target);
  });

  it('błąd wylogowania zgłasza przez onError i odblokowuje przycisk', async () => {
    mockFetch(jsonResponse({ message: 'x' }, 500));
    const onError = vi.fn();
    render(<LogoutButton onError={onError} />);
    await userEvent.click(screen.getByRole('button', { name: 'Wyloguj' }));
    await vi.waitFor(() => expect(onError).toHaveBeenLastCalledWith('Nie udało się wylogować.'));
    expect(screen.getByRole('button', { name: 'Wyloguj' })).toBeEnabled();
    expect(assign).not.toHaveBeenCalled();
  });
});
