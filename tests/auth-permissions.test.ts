import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { seedReferenceDatabase, closeAsyncDb } from './fixtures/referenceDb';
import { getPersonnel, AsyncDB } from '../main/database';
import { AuthService } from '../main/auth-service';
import type sqlite3 from 'sqlite3';

function createTestAdapter(db: AsyncDB): any {
  return {
    getPersonnel: (inc?: boolean, date?: string, dept?: string, ignoreStart?: boolean) =>
      getPersonnel(db, !!inc, date, dept, !!ignoreStart),
    getRoles: () => db.all('SELECT * FROM roles ORDER BY sort ASC, id ASC'),
    getSetting: async (key: string) => {
      const r = await db.get('SELECT value FROM settings WHERE key = ?', [key]);
      return r ? r.value : null;
    },
    getCurrentDepartmentForPerson: async (personId: number, date?: string) => {
      const targetDate = date || new Date().toISOString().split('T')[0];
      const period = await db.get(
        'SELECT department FROM personnel_department_periods WHERE person_id = ? AND start_date <= ? AND (end_date IS NULL OR end_date >= ?) ORDER BY start_date DESC LIMIT 1',
        [personId, targetDate, targetDate]
      );
      if (period?.department) return period.department;
      const p = await db.get('SELECT department FROM personnel WHERE id = ?', [personId]);
      if (p?.department) return p.department;
      const upcoming = await db.get(
        'SELECT department FROM personnel_department_periods WHERE person_id = ? AND (end_date IS NULL OR end_date >= ?) ORDER BY start_date ASC LIMIT 1',
        [personId, targetDate]
      );
      return upcoming?.department || '1. Abteilung';
    },
  };
}

describe('Login, Abteilungsermittlung & Rechteprüfung (AuthService)', () => {
  let db: AsyncDB;
  let raw: sqlite3.Database;
  let auth: AuthService;

  beforeEach(async () => {
    const seeded = await seedReferenceDatabase();
    db = seeded.db;
    raw = seeded.raw;
    auth = new AuthService(createTestAdapter(db));
  });

  afterEach(async () => {
    await closeAsyncDb(raw);
  });

  it('ermittelt beim Login die richtige Abteilung trotz zukünftigem Zeitraumstart (2. Abteilung ab 2027)', async () => {
    const res = await auth.login('H200001'); // Neumann (2. Abteilung ab 2027-01-01)
    expect(res.success).toBe(true);
    expect(res.session?.assignedDepartment).toBe('2. Abteilung');
    expect(res.session?.roleName).toBe('Planer');
    expect(auth.checkPermission('einteilung', 'write')).toBe(true);
    expect(auth.checkPermission('einstellungen', 'write')).toBe(false);
  });

  it('ermittelt bei Abteilungswechslern (3. -> 2. Abteilung) vor Wechseldatum die aktuelle Stamm-Abteilung', async () => {
    const res = await auth.login('H300001'); // Wechsler (3. Abteilung, Wechsel 2027-01-01 -> 2. Abteilung)
    expect(res.success).toBe(true);
    expect(res.session?.assignedDepartment).toBe('3. Abteilung');
    expect(auth.checkPermission('einteilung', 'write')).toBe(false);
  });

  it('gibt "all"-Usern (z.B. LPAL) Abteilungsauswahl ohne Admin-Rechte zu verleihen', async () => {
    const res = await auth.login('H100008'); // Krämer (all, ITW Planer)
    expect(res.success).toBe(true);
    expect(res.session?.assignedDepartment).toBe('all');
    expect(res.session?.roleName).toBe('ITW Planer');
    expect(auth.checkPermission('einteilung', 'write')).toBe(false);
    expect(auth.checkPermission('einstellungen', 'write')).toBe(false);
  });
});
