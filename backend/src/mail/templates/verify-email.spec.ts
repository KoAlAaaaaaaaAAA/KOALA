import { verifyEmailMessage } from './verify-email.js';

describe('verifyEmailMessage', () => {
  const base = {
    to: 'anna@example.com',
    firstName: 'Anna',
    link: 'http://localhost:3001/weryfikacja-email?token=abc_DEF-123',
    expiresInHours: 24,
  };

  it('zawiera link aktywacyjny w HTML i w wersji tekstowej', () => {
    const mail = verifyEmailMessage(base);
    expect(mail.to).toBe(base.to);
    expect(mail.subject).toBe('Potwierdź adres e-mail – Konkurs KOALA');
    expect(mail.html).toContain(`href="${base.link}"`);
    expect(mail.text).toContain(base.link);
    expect(mail.text).toContain('24 godz.');
    expect(mail.text).toMatch(/^Dzień dobry Anna,/);
  });

  it('escapuje dane użytkownika w HTML (brak wstrzyknięcia znaczników)', () => {
    const mail = verifyEmailMessage({
      ...base,
      firstName: '<img src=x onerror="alert(1)">',
      link: 'http://localhost:3001/weryfikacja-email?token=a&b="c"',
    });
    expect(mail.html).not.toContain('<img');
    expect(mail.html).toContain(
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;',
    );
    expect(mail.html).toContain('token=a&amp;b=&quot;c&quot;');
  });
});
