import sqlite3 from 'sqlite3';
import type { AsyncDB, AsyncStatement } from '../../main/database';

/**
 * Wraps a sqlite3.Database instance in the AsyncDB interface used by main/database.ts.
 */
export function createAsyncDb(dbFile: string = ':memory:'): { db: AsyncDB; raw: sqlite3.Database } {
  const raw = new sqlite3.Database(dbFile);

  const db: AsyncDB = {
    exec: (sql: string) =>
      new Promise<void>((resolve, reject) => {
        raw.exec(sql, (err) => (err ? reject(err) : resolve()));
      }),
    run: (sql: string, params: any[] = []) =>
      new Promise<any>((resolve, reject) => {
        raw.run(sql, params, function (this: sqlite3.RunResult, err) {
          if (err) reject(err);
          else resolve({ lastID: this.lastID, changes: this.changes });
        });
      }),
    get: <T = any>(sql: string, params: any[] = []) =>
      new Promise<T | undefined>((resolve, reject) => {
        raw.get(sql, params, (err, row) => (err ? reject(err) : resolve(row as T | undefined)));
      }),
    all: <T = any>(sql: string, params: any[] = []) =>
      new Promise<T[]>((resolve, reject) => {
        raw.all(sql, params, (err, rows) => (err ? reject(err) : resolve((rows || []) as T[])));
      }),
    prepare: async (sql: string): Promise<AsyncStatement> => {
      const stmt = raw.prepare(sql);
      return {
        run: (...params: any[]) =>
          new Promise<any>((resolve, reject) => {
            stmt.run(params, function (this: sqlite3.RunResult, err) {
              if (err) reject(err);
              else resolve({ lastID: this.lastID, changes: this.changes });
            });
          }),
        get: <T = any>(...params: any[]) =>
          new Promise<T | undefined>((resolve, reject) => {
            stmt.get(params, (err, row) => (err ? reject(err) : resolve(row as T | undefined)));
          }),
        all: <T = any>(...params: any[]) =>
          new Promise<T[]>((resolve, reject) => {
            stmt.all(params, (err, rows) => (err ? reject(err) : resolve((rows || []) as T[])));
          }),
        finalize: () =>
          new Promise<void>((resolve, reject) => {
            stmt.finalize((err) => (err ? reject(err) : resolve()));
          }),
      };
    },
  };

  return { db, raw };
}

export function closeAsyncDb(raw: sqlite3.Database): Promise<void> {
  return new Promise((resolve, reject) => raw.close((err) => (err ? reject(err) : resolve())));
}

/**
 * Seeds a deterministic, anonymized reference database covering:
 * - 1. Abteilung (2026): Standard, HLF-B (0.75), manual Ü50, Auto-Ü50 mid-year, cross-dept LPAL ('all'), Azubi, active+archived RTW, 24h NEF
 * - 2. Abteilung (start 2027-01-01): Future-dated staff, department switcher (3. -> 2.), old_rtw_shifts (credit & debt over 3 years)
 * - Department-scoped settings, 21-day dept_patterns, and reference duty_roster entries
 */
export async function seedReferenceDatabase(dbFile: string = ':memory:'): Promise<{ db: AsyncDB; raw: sqlite3.Database }> {
  const { db, raw } = createAsyncDb(dbFile);

  await db.exec(`
    CREATE TABLE roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      description TEXT,
      canEditPersonnel INTEGER DEFAULT 0,
      canEditVehicles INTEGER DEFAULT 0,
      canEditSettings INTEGER DEFAULT 0,
      canEditRoster INTEGER DEFAULT 0,
      canEditDienstplan INTEGER DEFAULT 0,
      canViewReports INTEGER DEFAULT 1,
      canExportData INTEGER DEFAULT 0,
      canManageUsers INTEGER DEFAULT 0,
      sort INTEGER DEFAULT 0
    );

    CREATE TABLE personnel (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      vorname TEXT NOT NULL,
      teilzeit INTEGER NOT NULL DEFAULT 100,
      fahrzeugfuehrer INTEGER NOT NULL DEFAULT 1,
      fahrzeugfuehrerHLFB INTEGER NOT NULL DEFAULT 0,
      nef INTEGER NOT NULL DEFAULT 0,
      itwMaschinist INTEGER NOT NULL DEFAULT 0,
      itwFahrzeugfuehrer INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      sort INTEGER NOT NULL DEFAULT 0,
      personnelNumber TEXT,
      roleId INTEGER DEFAULT 4,
      department TEXT DEFAULT '1. Abteilung',
      birthDate TEXT,
      old_rtw_shifts INTEGER DEFAULT 0,
      old_rtw_shifts_tag INTEGER DEFAULT 0,
      old_rtw_shifts_nacht INTEGER DEFAULT 0,
      old_rtw_years INTEGER DEFAULT 1,
      old_rtw_start_year INTEGER
    );

    CREATE TABLE personnel_active_periods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      personId INTEGER NOT NULL,
      startYM TEXT NOT NULL,
      endYM TEXT,
      note TEXT,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE personnel_department_periods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      person_id INTEGER NOT NULL,
      department TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT
    );

    CREATE TABLE qualification_periods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      personId INTEGER NOT NULL,
      qualType TEXT NOT NULL,
      startYM TEXT NOT NULL,
      endYM TEXT,
      active INTEGER DEFAULT 1
    );

    CREATE TABLE azubis (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      vorname TEXT NOT NULL,
      lehrjahr INTEGER NOT NULL DEFAULT 1,
      sort INTEGER NOT NULL DEFAULT 0,
      department TEXT DEFAULT '1. Abteilung',
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE rtw_vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT DEFAULT 'regel',
      active INTEGER DEFAULT 1,
      sort INTEGER DEFAULT 0
    );

    CREATE TABLE rtw_vehicle_periods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicleId INTEGER NOT NULL,
      startYM TEXT NOT NULL,
      endYM TEXT,
      active INTEGER DEFAULT 1
    );

    CREATE TABLE nef_vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      occupancy_mode TEXT DEFAULT '24h',
      active INTEGER DEFAULT 1,
      sort INTEGER DEFAULT 0
    );

    CREATE TABLE nef_vehicle_periods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicleId INTEGER NOT NULL,
      startYM TEXT NOT NULL,
      endYM TEXT,
      active INTEGER DEFAULT 1
    );

    CREATE TABLE dept_patterns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      start_date TEXT NOT NULL,
      pattern TEXT NOT NULL,
      department TEXT DEFAULT 'global'
    );

    CREATE TABLE shift_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      description TEXT
    );

    CREATE TABLE settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE duty_roster (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      personId INTEGER NOT NULL,
      personType TEXT NOT NULL DEFAULT 'person',
      date TEXT NOT NULL,
      value TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL DEFAULT 'text',
      manual_edit INTEGER DEFAULT 0,
      department TEXT NOT NULL DEFAULT '1. Abteilung',
      UNIQUE(personId, personType, date, department)
    );

    CREATE TABLE shift_transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_person_id INTEGER NOT NULL,
      to_person_id INTEGER NOT NULL,
      month TEXT NOT NULL,
      amount REAL NOT NULL,
      reason TEXT
    );

    CREATE TABLE year_carryovers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      person_id INTEGER NOT NULL,
      year INTEGER NOT NULL,
      carryover_shifts INTEGER DEFAULT 0,
      carryover_tag INTEGER DEFAULT 0,
      carryover_nacht INTEGER DEFAULT 0,
      carryover_weekend INTEGER DEFAULT 0,
      carryover_old_shifts INTEGER,
      carryover_old_tag INTEGER DEFAULT 0,
      carryover_old_nacht INTEGER DEFAULT 0,
      note TEXT,
      updated_at TEXT,
      UNIQUE(person_id, year)
    );

    CREATE TABLE year_plannings (
      year INTEGER NOT NULL,
      filePath TEXT,
      department TEXT NOT NULL DEFAULT '1. Abteilung',
      PRIMARY KEY (year, department)
    );

    CREATE TABLE audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
      user_id INTEGER,
      user_name TEXT,
      action_type TEXT,
      entity_type TEXT,
      entity_ref TEXT,
      old_value TEXT,
      new_value TEXT,
      details TEXT
    );
  `);

  // Roles
  await db.exec(`
    INSERT INTO roles (id, name, canEditPersonnel, canEditVehicles, canEditSettings, canEditRoster, canEditDienstplan) VALUES
      (1, 'Administrator', 1, 1, 1, 1, 1),
      (2, 'Planer', 1, 1, 0, 1, 1),
      (4, 'User', 0, 0, 0, 0, 0),
      (7, 'ITW Planer', 0, 0, 0, 0, 0);
  `);

  // Personnel (Dummy data)
  await db.exec(`
    INSERT INTO personnel (id, name, vorname, teilzeit, fahrzeugfuehrerHLFB, active, sort, personnelNumber, roleId, department, birthDate, old_rtw_shifts, old_rtw_shifts_tag, old_rtw_shifts_nacht, old_rtw_years, old_rtw_start_year) VALUES
      (1,  'Müller',   'Max',    100, 0, 1, 1,  'H100001', 2, '1. Abteilung', '1990-03-10', 0, 0, 0, 1, NULL),
      (2,  'Schmidt',  'Anna',   100, 0, 1, 2,  'H100002', 4, '1. Abteilung', '1991-07-22', 0, 0, 0, 1, NULL),
      (3,  'Weber',    'Tom',    100, 0, 1, 3,  'H100003', 4, '1. Abteilung', '1988-11-05', 0, 0, 0, 1, NULL),
      (4,  'Becker',   'Lisa',   100, 0, 1, 4,  'H100004', 4, '1. Abteilung', '1992-01-19', 0, 0, 0, 1, NULL),
      (5,  'Klein',    'Jan',    100, 1, 1, 5,  'H100005', 4, '1. Abteilung', '1987-04-12', 0, 0, 0, 1, NULL),
      (6,  'Bauer',    'Peter',  100, 0, 1, 6,  'H100006', 4, '1. Abteilung', '1970-02-01', 0, 0, 0, 1, NULL),
      (7,  'Richter',  'Paul',   100, 0, 1, 7,  'H100007', 4, '1. Abteilung', '1976-05-15', 0, 0, 0, 1, NULL),
      (8,  'Krämer',   'Alex',   100, 0, 1, 8,  'H100008', 7, 'all',          '1974-08-03', 0, 0, 0, 1, NULL),
      (9,  'Neumann',  'Sven',   100, 0, 1, 9,  'H200001', 2, '2. Abteilung', '1989-09-09', -25, 29, 0, 3, 2027),
      (10, 'Braun',    'Chris',  100, 0, 1, 10, 'H200002', 4, '2. Abteilung', '1993-06-14', 10, 0, 6, 3, 2027),
      (11, 'Wechsler', 'Marko',  100, 0, 1, 11, 'H300001', 4, '3. Abteilung', '1985-09-09', 0, 0, 0, 1, NULL),
      (12, 'Altmann',  'Klaus',  100, 0, 0, 12, 'H100099', 4, '1. Abteilung', '1980-01-01', 0, 0, 0, 1, NULL);
  `);

  await db.exec(`
    INSERT INTO personnel_active_periods (personId, startYM, endYM, active) VALUES
      (1, '2025-01', NULL, 1),
      (2, '2025-01', NULL, 1),
      (3, '2025-01', NULL, 1),
      (4, '2025-01', NULL, 1),
      (5, '2025-01', NULL, 1),
      (6, '2025-01', NULL, 1),
      (7, '2025-01', NULL, 1),
      (8, '2025-01', NULL, 1),
      (9, '2026-10', NULL, 1),
      (10, '2026-10', NULL, 1),
      (11, '2025-01', NULL, 1),
      (12, '2025-01', '2025-12', 1);

    INSERT INTO personnel_department_periods (person_id, department, start_date, end_date) VALUES
      (1,  '1. Abteilung', '2025-01-01', NULL),
      (2,  '1. Abteilung', '2025-01-01', NULL),
      (3,  '1. Abteilung', '2025-01-01', NULL),
      (4,  '1. Abteilung', '2025-01-01', NULL),
      (5,  '1. Abteilung', '2025-01-01', NULL),
      (6,  '1. Abteilung', '2025-01-01', NULL),
      (7,  '1. Abteilung', '2025-01-01', NULL),
      (8,  'all',          '2025-01-01', NULL),
      (9,  '2. Abteilung', '2027-01-01', NULL),
      (10, '2. Abteilung', '2027-01-01', NULL),
      (11, '2. Abteilung', '2027-01-01', NULL),
      (12, '1. Abteilung', '2025-01-01', '2025-12-31');

    INSERT INTO qualification_periods (personId, qualType, startYM, endYM, active) VALUES
      (1, 'Rettungsdienst', '2025-01', NULL, 1),
      (2, 'Rettungsdienst', '2025-01', NULL, 1),
      (3, 'Rettungsdienst', '2025-01', NULL, 1),
      (4, 'Rettungsdienst', '2025-01', NULL, 1),
      (5, 'Rettungsdienst', '2025-01', NULL, 1),
      (5, 'Fahrzeugführer HLF-B', '2025-01', NULL, 1),
      (6, 'Rettungsdienst', '2025-01', NULL, 1),
      (6, 'Ü50', '2025-01', NULL, 1),
      (7, 'Rettungsdienst', '2025-01', NULL, 1),
      (8, 'Rettungsdienst', '2025-01', NULL, 1),
      (8, 'LPAL', '2025-01', NULL, 1),
      (9, 'Rettungsdienst', '2027-01', NULL, 1),
      (10, 'Rettungsdienst', '2027-01', NULL, 1),
      (11, 'Rettungsdienst', '2025-01', NULL, 1);
  `);

  // Azubis, Vehicles, Patterns, ShiftTypes, Settings, YearPlannings
  await db.exec(`
    INSERT INTO azubis (id, name, vorname, lehrjahr, department, active) VALUES
      (1, 'AzubiEins', 'Tim', 2, '1. Abteilung', 1),
      (2, 'AzubiZwei', 'Lea', 1, '2. Abteilung', 1);

    INSERT INTO rtw_vehicles (id, name, category, active, sort) VALUES
      (1, 'RTW 1', 'regel', 1, 1),
      (2, 'RTW Alt', 'regel', 0, 2);

    INSERT INTO rtw_vehicle_periods (vehicleId, startYM, endYM, active) VALUES
      (1, '2025-01', NULL, 1),
      (2, '2025-01', '2025-12', 1);

    INSERT INTO nef_vehicles (id, name, occupancy_mode, active, sort) VALUES
      (1, 'NEF 1', '24h', 1, 1);

    INSERT INTO nef_vehicle_periods (vehicleId, startYM, endYM, active) VALUES
      (1, '2025-01', NULL, 1);

    INSERT INTO dept_patterns (start_date, pattern, department) VALUES
      ('2026-01-01', '1,2,3,1,2,3,1,2,3,1,2,3,1,2,3,1,2,3,1,2,3', 'global');

    INSERT INTO shift_types (code, description) VALUES
      ('V', 'Verfügbar'),
      ('IW', 'ITW-Dienst'),
      ('RT!', 'Azubi RTW'),
      ('U', 'Urlaub');

    INSERT INTO settings (key, value) VALUES
      ('auswertung_V', '24h'),
      ('auswertung_IW', 'itw'),
      ('auswertung_RT!', '24h'),
      ('auswertung_U', 'off'),
      ('hlfb_percentage', '75'),
      ('feature_auto_ue50_1. Abteilung', 'true'),
      ('feature_auto_ue50_2. Abteilung', 'true'),
      ('feature_old_rtw_shifts_1. Abteilung', 'false'),
      ('feature_old_rtw_shifts_2. Abteilung', 'true'),
      ('feature_old_rtw_calc_2. Abteilung', 'true'),
      ('feature_year_carryover_2. Abteilung', 'true'),
      ('old_rtw_default_years_2. Abteilung', '3'),
      ('feature_itw_count_as_tag_1. Abteilung', 'false'),
      ('feature_itw_count_as_tag_2. Abteilung', 'true'),
      ('show_weekend_shifts_1. Abteilung', 'true'),
      ('show_weekend_shifts_2. Abteilung', 'false'),
      ('weekend_friday_day_1. Abteilung', 'false'),
      ('weekend_friday_day_2. Abteilung', 'true');

    INSERT INTO year_plannings (year, filePath, department) VALUES
      (2025, 'ref_2025.xlsm', '1. Abteilung'),
      (2026, 'ref_2026.xlsm', '1. Abteilung'),
      (2027, 'ref_2027.xlsm', '2. Abteilung');
  `);

  // Reference duty_roster entries for 2026 (1. Abteilung)
  // 2026-01-01 is dept 1, 2026-01-02 is dept 2, 2026-01-04 is dept 1
  await db.exec(`
    INSERT INTO duty_roster (personId, personType, date, value, type, manual_edit, department) VALUES
      (1, 'person', '2026-01-01', 'V', 'rtw1_tag_1', 0, '1. Abteilung'),
      (2, 'person', '2026-01-01', 'V', 'rtw1_tag_2', 0, '1. Abteilung'),
      (3, 'person', '2026-01-01', 'V', 'rtw1_nacht_1', 0, '1. Abteilung'),
      (4, 'person', '2026-01-01', 'V', 'nef1_assist', 0, '1. Abteilung'),
      (5, 'person', '2026-01-01', 'V', '', 0, '1. Abteilung'),
      (6, 'person', '2026-01-01', 'V', 'rtw1_nacht_2', 0, '1. Abteilung'),
      (7, 'person', '2026-01-01', 'V', '', 0, '1. Abteilung'),
      (8, 'person', '2026-01-01', 'IW', 'itw_row_1', 0, '1. Abteilung'),
      (1, 'azubi',  '2026-01-04', 'RT!', 'rtw1_tag_2', 0, '1. Abteilung'),
      -- Non-dept day (2026-01-02 = dept 2): RTW should NOT count toward 1. Abteilung Ist, ITW DOES count
      (1, 'person', '2026-01-02', 'V', 'rtw1_tag_1', 0, '1. Abteilung'),
      (1, 'person', '2026-01-03', 'IW', 'itw_row_1', 0, '1. Abteilung'),
      -- Reference availability for Feb, Mar, Jun (for presence weights)
      (1, 'person', '2026-02-03', 'V', '', 0, '1. Abteilung'),
      (2, 'person', '2026-02-03', 'V', '', 0, '1. Abteilung'),
      (5, 'person', '2026-02-03', 'V', '', 0, '1. Abteilung'),
      (7, 'person', '2026-02-03', 'V', '', 0, '1. Abteilung'),
      (1, 'person', '2026-06-03', 'V', '', 0, '1. Abteilung'),
      (7, 'person', '2026-06-03', 'V', '', 0, '1. Abteilung');
  `);

  return { db, raw };
}
