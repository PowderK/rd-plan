import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { seedReferenceDatabase, closeAsyncDb } from './fixtures/referenceDb';
import { getPersonnel, getSetting, AsyncDB } from '../main/database';
import { calculateYearEndCarryovers } from '../renderer/utils/carryoverCalculator';
import type sqlite3 from 'sqlite3';

describe('Jahreswechsel & Übertrags-Berechnung (carryoverCalculator)', () => {
  let db: AsyncDB;
  let raw: sqlite3.Database;

  beforeEach(async () => {
    const seeded = await seedReferenceDatabase();
    db = seeded.db;
    raw = seeded.raw;

    (globalThis as any).window = {
      api: {
        getPersonnelList: (inc: boolean, date?: string, dept?: string, ignoreStart?: boolean) =>
          getPersonnel(db, inc, date, dept, ignoreStart),
        getAllQualificationPeriods: () => db.all('SELECT * FROM qualification_periods'),
        getAllPersonnelDepartmentPeriods: () => db.all('SELECT * FROM personnel_department_periods'),
        getSetting: (key: string) => getSetting(db, key),
        getDutyRoster: (year: number, dept?: string) =>
          dept
            ? db.all('SELECT * FROM duty_roster WHERE substr(date,1,4) = ? AND department = ?', [String(year), dept])
            : db.all('SELECT * FROM duty_roster WHERE substr(date,1,4) = ?', [String(year)]),
        getAzubiList: (_inc?: boolean, dept?: string) =>
          dept ? db.all('SELECT * FROM azubis WHERE department = ?', [dept]) : db.all('SELECT * FROM azubis'),
        getShiftTypes: () => db.all('SELECT * FROM shift_types'),
        getRtwVehicles: () => db.all('SELECT * FROM rtw_vehicles ORDER BY sort ASC, id ASC'),
        getNefVehicles: () => db.all('SELECT * FROM nef_vehicles ORDER BY sort ASC, id ASC'),
        getRtwVehicleActivations: () => Promise.resolve([]),
        getNefVehicleActivations: () => Promise.resolve([]),
        getAllRtwVehiclePeriods: () => db.all('SELECT * FROM rtw_vehicle_periods'),
        getAllNefVehiclePeriods: () => db.all('SELECT * FROM nef_vehicle_periods'),
        getDeptPatterns: async () => {
          const rows = await db.all('SELECT * FROM dept_patterns ORDER BY start_date ASC');
          return rows.map((r: any) => ({ startDate: r.start_date, pattern: r.pattern }));
        },
        getShiftTransfers: () => db.all('SELECT * FROM shift_transfers'),
        getHolidaysForYear: () => Promise.resolve([]),
        getYearCarryovers: (year: number) => db.all('SELECT * FROM year_carryovers WHERE year = ?', [year]),
      },
    };
  });

  afterEach(async () => {
    delete (globalThis as any).window;
    await closeAsyncDb(raw);
  });

  it('schließt Ü50 (Bauer), Auto-Ü50 (Richter) und LPAL (Krämer) von Jahresüberträgen aus', async () => {
    const candidates = await calculateYearEndCarryovers(2026, '1. Abteilung', 2027);
    const ids = candidates.map((c) => c.personId);

    // Aktive Standard/HLF-B Kollegen sind enthalten
    expect(ids).toContain(1);
    expect(ids).toContain(5);

    // Ü50 (6), Auto-Ü50 (7) und LPAL (8) dürfen keinen Übertrag erhalten
    expect(ids).not.toContain(6);
    expect(ids).not.toContain(7);
    expect(ids).not.toContain(8);
  });

  it('berechnet Tag-/Nacht-Überhang und Altschichten-Fortführung (Guthaben & Nachholbedarf) für 2. Abteilung', async () => {
    // 2027 -> 2028 für 2. Abteilung (Neumann id=9 hat -25 / +29 Tag über 3 Jahre; Braun id=10 hat +10 / +6 Nacht über 3 Jahre)
    const candidates2027 = await calculateYearEndCarryovers(2027, '2. Abteilung', 2028);
    const neumann = candidates2027.find((c) => c.personId === 9);
    const braun = candidates2027.find((c) => c.personId === 10);

    expect(neumann).toBeDefined();
    expect(braun).toBeDefined();

    // Jahr 1 (2027) von Neumann (-9 von -25) wird direkt auf 2027-Soll angerechnet; Jahr 2 (2028) bringt nächste Rate (-8)
    expect(neumann!.remainingOldTotal).toBe(-8);
    // Jahr 1 (2027) von Braun (+4 von +10, ohne geleistete Extraschichten bleiben 4 offen) + Jahr 2 (+3) = 7
    expect(braun!.remainingOldTotal).toBe(7);
  });
});
