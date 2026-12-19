import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { seedReferenceDatabase, closeAsyncDb } from './fixtures/referenceDb';
import { setDutyRosterEntry, getPersonnel, AsyncDB } from '../main/database';
import type sqlite3 from 'sqlite3';

describe('Dienstplan Schreibschutz (Undo) & Vorplanung-Sync', () => {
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

  it('setzt manual_edit=1 bei normaler Eingabe und stellt manual_edit=0 beim Undo vollständig wieder her', async () => {
    // Ausgangszustand: 2026-01-01 für Max Müller (id=1) hat manual_edit = 0
    const before = await db.get(
      'SELECT value, manual_edit FROM duty_roster WHERE personId = 1 AND date = ? AND department = ?',
      ['2026-01-01', '1. Abteilung']
    );
    expect(before.manual_edit).toBe(0);

    // Manuelle Änderung (default manualEdit = true -> manual_edit = 1)
    await setDutyRosterEntry(db, {
      personId: 1,
      personType: 'person',
      date: '2026-01-01',
      value: 'U',
      type: 'dropdown',
      department: '1. Abteilung',
    });
    const afterEdit = await db.get(
      'SELECT value, manual_edit FROM duty_roster WHERE personId = 1 AND date = ? AND department = ?',
      ['2026-01-01', '1. Abteilung']
    );
    expect(afterEdit.value).toBe('U');
    expect(afterEdit.manual_edit).toBe(1);

    // Undo auf ursprünglichen nicht-geschützten Zustand (manualEdit: false -> manual_edit = 0)
    await setDutyRosterEntry(db, {
      personId: 1,
      personType: 'person',
      date: '2026-01-01',
      value: 'V',
      type: 'rtw1_tag_1',
      department: '1. Abteilung',
      manualEdit: false,
    });
    const afterUndo = await db.get(
      'SELECT value, manual_edit FROM duty_roster WHERE personId = 1 AND date = ? AND department = ?',
      ['2026-01-01', '1. Abteilung']
    );
    expect(afterUndo.value).toBe('V');
    expect(afterUndo.manual_edit).toBe(0);
  });

  it('findet beim 2027-Sync Personal der 2. Abteilung auch wenn das aktuelle Datum noch in 2026 liegt', async () => {
    const personnelFor2027 = await getPersonnel(db, false, '2027', '2. Abteilung');
    const names = personnelFor2027.map((p: any) => p.name);
    expect(names).toContain('Neumann');
    expect(names).toContain('Braun');
    expect(names).toContain('Wechsler');
    expect(names).toContain('Krämer');
  });
});
