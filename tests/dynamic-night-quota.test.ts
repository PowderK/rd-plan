import { describe, it, expect } from 'vitest';
import { computeDynamicNightQuota } from '../renderer/utils/calculation';
import { findReplacementsForSlot } from '../renderer/utils/replacementFinder';

describe('Dynamische Nachtdienstquote', () => {
  it('berechnet die Nachtdienstquote aus dem tatsächlichen RTW- und NEF-Jahresbedarf', () => {
    const deptShifts = Array(12).fill(10); // 120 Wachdiensttage im Jahr
    const res = computeDynamicNightQuota(
      2027,
      deptShifts,
      {
        rtw: [{ id: 1 }, { id: 2 }], // je 2 Tag + 2 Nacht = 4 Tag + 4 Nacht
        nef: [{ id: 3, occupancyMode: 'tag' }], // 1 Tag + 0 Nacht
      },
      {
        rtwActs: { 1: Array(12).fill(true), 2: Array(12).fill(true) },
        nefActs: { 3: Array(12).fill(true) },
      }
    );

    expect(res.tagPositions).toBe(600);   // 120 * 5
    expect(res.nachtPositions).toBe(480); // 120 * 4
    expect(res.totalPositions).toBe(1080);
    expect(res.nightQuota).toBeCloseTo(4 / 9, 5);
    expect(res.tagQuota).toBeCloseTo(5 / 9, 5);
  });

  it('liefert bei reinem 24h-Betrieb exakt 50 % Nachtdienstquote', () => {
    const res = computeDynamicNightQuota(
      2027,
      Array(12).fill(10),
      {
        rtw: [{ id: 1 }],
        nef: [{ id: 2, occupancyMode: '24h' }],
      },
      {
        rtwActs: { 1: Array(12).fill(true) },
        nefActs: { 2: Array(12).fill(true) },
      }
    );

    expect(res.nightQuota).toBe(0.5);
    expect(res.tagQuota).toBe(0.5);
  });

  it('berücksichtigt dynamicNightQuota im "Wer ist dran?"-Scoring', () => {
    const baseOpts = {
      slotId: 'rtw1_nacht_1',
      date: '2027-01-20',
      vehicleName: 'RTW 1',
      targetYear: 2027,
      personnel: [{ id: 1, name: 'Müller', vorname: 'Max', fahrzeugfuehrer: 1 }],
      roster: {
        p_1: {
          '2027-01-01': { value: 'V', type: 'rtw1_nacht_1' },
          '2027-01-04': { value: 'V', type: 'rtw1_tag_1' },
          '2027-01-07': { value: 'V', type: 'rtw1_tag_1' },
          '2027-01-10': { value: 'V', type: 'rtw1_tag_1' },
          '2027-01-13': { value: 'V', type: 'rtw1_tag_1' },
          '2027-01-16': { value: 'V', type: 'rtw1_tag_1' },
          '2027-01-20': { value: 'V', type: 'text' },
        },
      },
      strictPreviousNightExclusion: false,
      localRoster: {},
      holidays: new Set<string>(),
      personalBalances: { 1: { soll: 6, ist: 6, deficit: 0 } },
    };

    const res50 = findReplacementsForSlot({ ...baseOpts, dynamicNightQuota: 0.5 });
    const resLowNight = findReplacementsForSlot({ ...baseOpts, dynamicNightQuota: 0.25 });

    // 5T / 1N = 6 Schichten: Bei 50% (Soll 3N) deutlicher Nachtbedarf -> höherer Score als bei 25% (Soll 1.5N)
    expect(res50.candidates[0].breakdown.shiftTypeFit).toBeGreaterThan(
      resLowNight.candidates[0].breakdown.shiftTypeFit
    );
  });
});
