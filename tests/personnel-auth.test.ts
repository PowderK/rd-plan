import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { seedReferenceDatabase, closeAsyncDb } from './fixtures/referenceDb';
import { getPersonnel, getUniqueDepartments, getSetting, setSetting, AsyncDB } from '../main/database';
import type sqlite3 from 'sqlite3';

describe('Personal, Abteilungstrennung & Settings-Cache', () => {
  let db: AsyncDB;
  let raw: sqlite3.Database;

  beforeEach(async () => {
    const seeded = await seedReferenceDatabase();
    db = seeded.db;
    raw = seeded.raw;
  });

  afterEach(async () => {
    await closeAsyncDb(raw);
  });

  it('filtert Personal im Dienstplan nach Startdatum, im Personal-Menü (ignoreStartDate) jedoch nur nach Enddatum', async () => {
    // 2026 Dienstplan für 2. Abteilung: Zukunfts-Personal (ab 2027-01-01) erscheint NOCH NICHT, nur 'all' (Krämer id=8)
    const roster2026Dept2 = await getPersonnel(db, false, '2026', '2. Abteilung', false);
    expect(roster2026Dept2.map((p: any) => p.id)).toEqual([8]);

    // 2027 Dienstplan für 2. Abteilung: Neumann (9), Braun (10), Wechsler (11) und Krämer (8) erscheinen
    const roster2027Dept2 = await getPersonnel(db, false, '2027', '2. Abteilung', false);
    expect(roster2027Dept2.map((p: any) => p.id)).toEqual([8, 9, 10, 11]);

    // Personal-Menü im Jahr 2026 mit ignoreStartDate = true: Zukunfts-Personal der 2. Abteilung ist bereits sichtbar
    const menuDept2 = await getPersonnel(db, false, '2026-12-18', '2. Abteilung', true);
    expect(menuDept2.map((p: any) => p.id)).toEqual([8, 9, 10, 11]);

    // Beendetes Personal (Altmann id=12, bis 2025-12) bleibt bei includeInactive=false ausgeblendet
    const menuDept1 = await getPersonnel(db, false, '2026-12-18', '1. Abteilung', true);
    expect(menuDept1.some((p: any) => p.id === 12)).toBe(false);
  });

  it('gibt "all" niemals im Abteilungs-Dropdown zurück', async () => {
    const depts = await getUniqueDepartments(db);
    expect(depts).not.toContain('all');
    expect(depts).toContain('1. Abteilung');
    expect(depts).toContain('2. Abteilung');
    expect(depts).toContain('3. Abteilung');
  });

  it('trennt Feature- & Wochenend-Settings sauber pro Abteilung und aktualisiert den Cache bei setSetting sofort', async () => {
    expect(await getSetting(db, 'feature_itw_count_as_tag_1. Abteilung')).toBe('false');
    expect(await getSetting(db, 'feature_itw_count_as_tag_2. Abteilung')).toBe('true');
    expect(await getSetting(db, 'show_weekend_shifts_1. Abteilung')).toBe('true');
    expect(await getSetting(db, 'show_weekend_shifts_2. Abteilung')).toBe('false');

    // Schreiben aktualisiert den Cache sofort
    await setSetting(db, 'show_weekend_shifts_2. Abteilung', 'true');
    expect(await getSetting(db, 'show_weekend_shifts_2. Abteilung')).toBe('true');
    expect(await getSetting(db, 'show_weekend_shifts_1. Abteilung')).toBe('true');
  });
});
