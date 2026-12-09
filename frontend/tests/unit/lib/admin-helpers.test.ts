import { describe, expect, it } from 'vitest';
import {
  accountStatusLabel,
  editionLabel,
  editionStatusLabel,
  formatDateTime,
  formatFullName,
  formatSchool,
  roleLabel,
  teamStatusLabel,
} from '@/app/admin/admin-helpers';

describe('admin-helpers', () => {
  it('formatFullName łączy imię i nazwisko, a bez danych zwraca zastępnik', () => {
    expect(formatFullName('Anna', 'Nowak')).toBe('Anna Nowak');
    expect(formatFullName('Anna', null)).toBe('Anna');
    expect(formatFullName(null, undefined)).toBe('Brak danych');
    expect(formatFullName('', '', '—')).toBe('—');
  });

  it('formatSchool pomija puste części', () => {
    expect(formatSchool(' SP 1 ', ' Poznań ')).toBe('SP 1, Poznań');
    expect(formatSchool('SP 1', null)).toBe('SP 1');
    expect(formatSchool('  ', undefined)).toBe('Brak danych o szkole');
  });

  it('formatDateTime: brak lub zła data → myślnik', () => {
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime('to nie data')).toBe('—');
    expect(formatDateTime('2026-12-09T10:30:00.000Z')).toMatch(/2026/);
  });

  it('roleLabel tłumaczy role, nieznaną zostawia', () => {
    expect(roleLabel('TEACHER')).toBe('Nauczyciel');
    expect(roleLabel('STUDENT')).toBe('Uczeń');
    expect(roleLabel('ADMIN')).toBe('Administrator');
    expect(roleLabel('ORGANIZER')).toBe('Organizator');
    expect(roleLabel('JURY')).toBe('Jury');
    expect(roleLabel('CONTENT_EDITOR')).toBe('Redaktor treści');
    expect(roleLabel('INNA')).toBe('INNA');
  });

  it('etykiety statusów konta i drużyny', () => {
    expect(accountStatusLabel('ACTIVE')).toBe('Aktywne');
    expect(accountStatusLabel('UNVERIFIED')).toBe('Niezweryfikowane');
    expect(accountStatusLabel('DEACTIVATED')).toBe('Dezaktywowane');
    expect(teamStatusLabel('COMPLETE')).toBe('Kompletna');
    expect(teamStatusLabel('INCOMPLETE')).toBe('Niekompletna');
    expect(teamStatusLabel('DEACTIVATED')).toBe('Dezaktywowana');
  });

  it('edycje: aktywna bez dopisku, pozostałe ze statusem, brak edycji', () => {
    expect(editionStatusLabel('ACTIVE')).toBe('aktywna');
    expect(editionStatusLabel('DRAFT')).toBe('szkic');
    expect(editionStatusLabel('FINISHED')).toBe('archiwum');
    const edition = { id: '1', name: 'KOALA 2027' };
    expect(editionLabel({ ...edition, status: 'ACTIVE' })).toBe('KOALA 2027');
    expect(editionLabel({ ...edition, status: 'FINISHED' })).toBe('KOALA 2027 (archiwum)');
    expect(editionLabel(null)).toBe('Bez edycji');
  });
});
