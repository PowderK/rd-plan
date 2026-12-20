import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { seedReferenceDatabase, closeAsyncDb } from './fixtures/referenceDb';
import { DatabaseManager } from '../main/database-manager';

describe('Backup-Konzept, Rotation & Admin-Spiegel', () => {
  let tmpDir: string;
  let dbPath: string;
  let mgr: DatabaseManager;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdplan-backup-test-'));
    dbPath = path.join(tmpDir, 'rd-plan.db');
    const seeded = await seedReferenceDatabase(dbPath);
    await closeAsyncDb(seeded.raw);

    mgr = new DatabaseManager({ mode: 'sqlite', sqlitePath: dbPath });
    (mgr as any).currentDbPath = dbPath;
  });

  afterEach(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch { }
  });

  it('erstellt höchstens 1x pro Kalendertag ein auto-daily Backup', async () => {
    const first = await mgr.ensureDailyBackup();
    const second = await mgr.ensureDailyBackup();
    expect(first).not.toBeNull();
    expect(second).toBeNull();
  });

  it('legt vor restoreBackup automatisch ein prerestore-Backup an', async () => {
    const bDir = await mgr.createBackup({ label: 'manual-initial' });
    await mgr.restoreBackup(bDir);
    const list = await mgr.listBackups(50);
    expect(list.some(b => b.label.startsWith('prerestore'))).toBe(true);
    expect(list.some(b => b.label === 'manual-initial')).toBe(true);
  });

  it('rotiert alte auto-daily (>14 Tage: nur 1/Monat) und preimport (>10 Stück), schützt aber manual/preupdate', async () => {
    const backupRoot = path.join(tmpDir, 'backups');
    const makeOldBackup = (y: string, ym: string, ts: string, label: string) => {
      const dir = path.join(backupRoot, y, ym, `${ts}-${label}`);
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(dbPath, path.join(dir, 'rd-plan.db'));
      fs.writeFileSync(path.join(dir, 'label.txt'), label, 'utf-8');
      return dir;
    };

    // 2 alte auto-daily im selben Monat (>14 Tage alt, <365 Tage) -> nur der neueste bleibt
    const oldDaily1 = makeOldBackup('2026', '2026-02', '20260201100000', 'auto-daily');
    const oldDaily2 = makeOldBackup('2026', '2026-02', '20260215100000', 'auto-daily');
    // 1 sehr altes auto-daily (>365 Tage) -> wird gelöscht
    const ancientDaily = makeOldBackup('2024', '2024-01', '20240110100000', 'auto-daily');
    // Manuelles Backup (>365 Tage) -> bleibt geschützt!
    const manualOld = makeOldBackup('2024', '2024-01', '20240105100000', 'manual-safe');

    // 12 alte preimport Backups (>7 Tage alt) -> nur die neuesten 10 bleiben
    const preimports: string[] = [];
    for (let i = 1; i <= 12; i++) {
      const day = String(i).padStart(2, '0');
      preimports.push(makeOldBackup('2026', '2026-03', `202603${day}100000`, 'preimport-2026-03'));
    }

    await mgr.cleanupBackups();

    expect(fs.existsSync(oldDaily1)).toBe(false);
    expect(fs.existsSync(oldDaily2)).toBe(true);
    expect(fs.existsSync(ancientDaily)).toBe(false);
    expect(fs.existsSync(manualOld)).toBe(true);

    // Älteste 2 preimports (01, 02) gelöscht, neueste 10 (03..12) behalten
    expect(fs.existsSync(preimports[0])).toBe(false);
    expect(fs.existsSync(preimports[1])).toBe(false);
    expect(fs.existsSync(preimports[2])).toBe(true);
    expect(fs.existsSync(preimports[11])).toBe(true);
  });
});
