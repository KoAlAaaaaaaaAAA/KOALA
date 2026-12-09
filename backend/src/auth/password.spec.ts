import { hashPassword, verifyPassword } from './password.js';

describe('password (Argon2id, NFR-02)', () => {
  it('tworzy skrót Argon2id bez jawnego hasła i z losową solą', async () => {
    const a = await hashPassword('Koala2026!');
    const b = await hashPassword('Koala2026!');
    expect(a).toMatch(/^\$argon2id\$/);
    expect(a).not.toContain('Koala2026!');
    expect(a).not.toBe(b);
  });

  it('weryfikuje tylko właściwe hasło (z rozróżnieniem wielkości liter)', async () => {
    const hash = await hashPassword('Koala2026!');
    await expect(verifyPassword(hash, 'Koala2026!')).resolves.toBe(true);
    await expect(verifyPassword(hash, 'koala2026!')).resolves.toBe(false);
    await expect(verifyPassword(hash, '')).resolves.toBe(false);
  });
});
