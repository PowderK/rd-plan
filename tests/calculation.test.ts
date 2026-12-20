import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { seedReferenceDatabase, closeAsyncDb } from './fixtures/referenceDb';
import type { AsyncDB } from '../main/database';
import type sqlite3 from 'sqlite3';
import {
  calculateTargetsWithDetails,
  computeAssignedShiftsPerPerson,
  getOldRtwAnnualShare,
  calcOldRtwShiftProgress,
  calcMonthlyOldRtwShiftProgress,
  resolveOldRtwShareForYear,
  buildVehicleActivationMap,
} from '../renderer/utils/calculation';
import {
  indexDepartmentPeriodsByPerson,
  buildDepartmentActiveMonthly,
  qualificationAppliesInMonth,
  isMonthAfterFiftiethBirthday,
  yearMonthKey,
} from '../renderer/utils/personPeriods';

describe('Schicht- & Soll/Ist-Berechnung (Referenz-DB)', () => {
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

  it('berechnet Hamilton-Soll = Netto-Positionen je Monat inkl. HLF-B, Ü50, LPAL, Auto-Ü50 & Azubi-Abzug', async () => {
    const year = 2026;
    const dept = '1. Abteilung';
    const deptId = 1;

    const rawPers = await db.all('SELECT * FROM personnel WHERE active = 1 ORDER BY sort ASC, id ASC');
    const qualPeriods = await db.all('SELECT * FROM qualification_periods');
    const deptPeriods = await db.all('SELECT * FROM personnel_department_periods');
    const azubis = await db.all('SELECT * FROM azubis WHERE department = ?', [dept]);
    const rtw = await db.all('SELECT * FROM rtw_vehicles ORDER BY sort ASC, id ASC');
    const nef = (await db.all('SELECT * FROM nef_vehicles ORDER BY sort ASC, id ASC')).map((n: any) => ({
      ...n,
      occupancyMode: n.occupancy_mode,
    }));
    const rtwPeriodsList = await db.all('SELECT * FROM rtw_vehicle_periods');
    const nefPeriodsList = await db.all('SELECT * FROM nef_vehicle_periods');
    const deptPats = (await db.all('SELECT * FROM dept_patterns ORDER BY start_date ASC')).map((s: any) => ({
      startDate: s.start_date,
      pattern: String(s.pattern || '').split(',').map((x: string) => x.trim()),
    }));
    const roster = await db.all('SELECT * FROM duty_roster WHERE substr(date,1,4) = ? AND department = ?', [String(year), dept]);
    const shiftTypes = await db.all('SELECT * FROM shift_types');
    const auswertung: Record<string, any> = {};
    for (const st of shiftTypes) {
      const r = await db.get('SELECT value FROM settings WHERE key = ?', [`auswertung_${st.code}`]);
      auswertung[st.code] = r ? r.value : 'off';
    }

    const rtwPeriods: Record<number, any[]> = {};
    rtwPeriodsList.forEach((p: any) => (rtwPeriods[p.vehicleId] ||= []).push(p));
    const nefPeriods: Record<number, any[]> = {};
    nefPeriodsList.forEach((p: any) => (nefPeriods[p.vehicleId] ||= []).push(p));

    const qualByP: Record<number, any[]> = {};
    qualPeriods.forEach((q: any) => (qualByP[q.personId] ||= []).push(q));
    const deptByP = indexDepartmentPeriodsByPerson(deptPeriods);

    const pers = rawPers
      .filter((p: any) => {
        const dp = deptByP[p.id];
        if (dp && dp.length > 0) {
          return dp.some(
            (d: any) =>
              (d.department === 'all' || d.department === dept) &&
              d.start_date <= '2026-12-31' &&
              (!d.end_date || d.end_date >= '2026-01-01')
          );
        }
        return p.department === 'all' || p.department === dept;
      })
      .map((p: any) => {
        const qp = qualByP[p.id] || [];
        const hlfbM = Array(12).fill(false);
        const ue50M = Array(12).fill(false);
        const lpalM = Array(12).fill(false);
        const rdM = Array(12).fill(false);
        for (let m = 0; m < 12; m++) {
          const ym = yearMonthKey(year, m);
          hlfbM[m] = qp.filter((x: any) => x.qualType === 'Fahrzeugführer HLF-B').some((x: any) => qualificationAppliesInMonth(x, ym));
          ue50M[m] = qp.filter((x: any) => x.qualType === 'Ü50').some((x: any) => qualificationAppliesInMonth(x, ym));
          lpalM[m] = qp.filter((x: any) => x.qualType === 'LPAL').some((x: any) => qualificationAppliesInMonth(x, ym));
          let rd = qp.filter((x: any) => x.qualType === 'Rettungsdienst').some((x: any) => qualificationAppliesInMonth(x, ym));
          // LPAL (id=8) bleibt trotz Alter > 50 in der Übersicht; Auto-Ü50 greift nur bei Nicht-LPAL/Nicht-Ü50 (id=7 ab Juni)
          if (p.birthDate && !ue50M[m] && !lpalM[m] && isMonthAfterFiftiethBirthday(p.birthDate, ym)) {
            rd = false;
          }
          rdM[m] = rd;
        }
        return {
          ...p,
          hlfbMonthly: hlfbM,
          ue50Monthly: ue50M,
          lpalMonthly: lpalM,
          rettungsdienstMonthly: rdM,
          deptActiveMonthly: buildDepartmentActiveMonthly(p.id, year, deptByP, dept),
        };
      })
      .filter((p: any) => p.rettungsdienstMonthly.some(Boolean));

    // LPAL (id=8) muss in targetPersonnel enthalten sein (nicht durch Auto-Ü50 rausgefiltert)
    expect(pers.some((p: any) => p.id === 8)).toBe(true);

    const ue50Map: Record<number, boolean[]> = {};
    pers.forEach((p: any) => {
      ue50Map[p.id] = p.ue50Monthly.map((u: boolean, i: number) => u || p.lpalMonthly[i]);
    });

    const hlfbByP: Record<number, any[]> = {};
    qualPeriods.filter((x: any) => x.qualType === 'Fahrzeugführer HLF-B').forEach((x: any) => (hlfbByP[x.personId] ||= []).push(x));

    const details = calculateTargetsWithDetails(
      year,
      roster,
      pers,
      azubis,
      ue50Map,
      auswertung,
      { rtw, nef },
      { rtwActs: buildVehicleActivationMap([]), nefActs: buildVehicleActivationMap([]) },
      deptId,
      deptPats,
      hlfbByP,
      [],
      { rtwPeriods, nefPeriods },
      0.75,
      true
    );

    const assigned = computeAssignedShiftsPerPerson(year, roster, pers, deptId, deptPats, nef);

    // 1. In jedem Monat mit verfügbarem Personal stimmt Summe Soll === Netto-Positionen
    for (let m = 0; m < 12; m++) {
      const monthSoll = pers.reduce((sum: number, p: any) => sum + (details.targetsById[p.id]?.[m] || 0), 0);
      if (monthSoll > 0) {
        expect(monthSoll).toBe(details.positionsAdj[m]);
      }
    }

    // 2. Ü50 (id=6) und LPAL (id=8) haben Soll = 0
    expect(details.targetsById[6].reduce((a: number, b: number) => a + b, 0)).toBe(0);
    expect(details.targetsById[8].reduce((a: number, b: number) => a + b, 0)).toBe(0);

    // 3. Auto-Ü50 (id=7, geb. 1976-05-15): ab Juni 2026 Soll = 0
    expect(details.targetsById[7][5]).toBe(0);

    // 4. HLF-B (id=5) erhält 0.75 Faktor in Anwesenheit (Januar: 1 V-Schicht -> Gewicht Math.round(1*0.75)=1; id=1 hat 3 Schichten -> Gewicht 3)
    const p5Presence = details.presence.find((x: any) => x.id === 5);
    const p1Presence = details.presence.find((x: any) => x.id === 1);
    expect(p5Presence?.counts[0]).toBe(1);
    expect(p1Presence?.counts[0]).toBe(3);

    // 5. Azubi-Abzug (AzubiEins) + Ü50/LPAL-Abzug (Bauer id=6 RTW + Krämer id=8 ITW) im Januar
    expect(details.azubiShifts[0]).toBe(1);
    expect(details.ue50Shifts[0]).toBe(2);

    // 6. Ist-Zählung (id=1): 2026-01-01 rtw1_tag_1 (Abteilungstag = +1), 2026-01-02 rtw1_tag_1 (Nicht-Abteilungstag = 0), 2026-01-03 itw_row_1 (+1) -> 2
    expect(assigned[1][0]).toBe(2);
    // LPAL (id=8): 2026-01-01 itw_row_1 (+1)
    expect(assigned[8][0]).toBe(1);
  });

  it('teilt Altschichten sowohl bei Nachholbedarf (+) als auch Guthaben (-) korrekt über 3 Jahre auf', () => {
    // Nachholbedarf (+10 auf 3 Jahre -> 4, 3, 3)
    expect(getOldRtwAnnualShare(10, 3, 0)).toBe(4);
    expect(getOldRtwAnnualShare(10, 3, 1)).toBe(3);
    expect(getOldRtwAnnualShare(10, 3, 2)).toBe(3);
    expect(getOldRtwAnnualShare(10, 3, 3)).toBe(0);

    // Guthaben (-25 auf 3 Jahre -> -9, -8, -8)
    expect(getOldRtwAnnualShare(-25, 3, 0)).toBe(-9);
    expect(getOldRtwAnnualShare(-25, 3, 1)).toBe(-8);
    expect(getOldRtwAnnualShare(-25, 3, 2)).toBe(-8);
    expect(getOldRtwAnnualShare(-25, 3, 3)).toBe(0);

    // resolveOldRtwShareForYear für Neumann (-25, +29 Tag, 3 Jahre ab 2027)
    const share2027 = resolveOldRtwShareForYear(
      { old_rtw_shifts: -25, old_rtw_shifts_tag: 29, old_rtw_shifts_nacht: 0, old_rtw_years: 3, old_rtw_start_year: 2027 },
      2027,
      2027,
      3
    );
    expect(share2027.total).toBe(-9);
    expect(share2027.tag).toBe(10);
    expect(share2027.nacht).toBe(0);

    // Guthaben reduziert addedToSoll ohne Restübertrag ins Folgejahr
    const creditProg = calcOldRtwShiftProgress({ old_rtw_shifts: -9 }, 40, [], 0);
    expect(creditProg.addedToSoll).toBe(-9);
    expect(creditProg.remainingTotal).toBe(0);

    const monthlyCredit = calcMonthlyOldRtwShiftProgress(
      { old_rtw_shifts: -9 },
      Array(12).fill(4),
      Array(12).fill(3),
      [],
      0,
      11
    );
    expect(monthlyCredit.initialTotal).toBe(-9);
    expect(monthlyCredit.addedToSoll).toBe(-9);
    expect(monthlyCredit.remainingTotal).toBe(0);
  });
});
