import { describe, it, expect } from 'vitest';
import { findReplacementsForSlot } from '../renderer/utils/replacementFinder';

describe('"Wer ist dran?" Nachrücker-Scoring (replacementFinder)', () => {
  const basePersonnel = [
    { id: 1, name: 'Müller', vorname: 'Max', fahrzeugfuehrer: 1 },
    { id: 2, name: 'Schmidt', vorname: 'Anna', fahrzeugfuehrer: 1 },
    { id: 3, name: 'Weber', vorname: 'Tom', fahrzeugfuehrer: 1 },
    { id: 4, name: 'Bauer', vorname: 'Peter', fahrzeugfuehrer: 0 }, // keine FzF-Qualifikation
  ];

  it('schließt Kollegen nach Nachtschicht am Vortag (ArbZG), ohne Qualifikation oder bereits Eingeteilte aus', () => {
    const result = findReplacementsForSlot({
      slotId: 'rtw1_tag_1',
      date: '2026-01-10',
      vehicleName: 'RTW 1',
      targetYear: 2026,
      personnel: basePersonnel,
      roster: {
        p_1: {
          '2026-01-10': { value: 'V', type: 'text' }, // frei verfügbar mit V
        },
        p_2: {
          '2026-01-09': { value: 'V', type: 'rtw1_nacht_1' }, // Nachtschicht am Vortag!
          '2026-01-10': { value: 'V', type: 'text' },
        },
        p_3: {
          '2026-01-10': { value: 'V', type: 'itw_row_1' }, // bereits auf ITW eingeteilt!
        },
        p_4: {
          '2026-01-10': { value: 'V', type: 'text' },
        },
      },
      localRoster: {},
      holidays: new Set<string>(),
      strictPreviousNightExclusion: true,
      personalBalances: {
        1: { soll: 4, ist: 2, deficit: 2 },
        2: { soll: 4, ist: 1, deficit: 3 },
      },
    });

    const candidateIds = result.candidates.map((c) => c.personId);
    expect(candidateIds).toContain(1);
    expect(candidateIds).not.toContain(2); // nach Nachtschicht ausgeschlossen
    expect(candidateIds).not.toContain(3); // bereits auf ITW eingeteilt
    expect(candidateIds).not.toContain(4); // fehlende FzF-Qualifikation ausgeschlossen
  });

  it('bevorzugt Kollegen mit höherem Schicht-Defizit (Nachholbedarf)', () => {
    const result = findReplacementsForSlot({
      slotId: 'rtw1_tag_1',
      date: '2026-01-15',
      vehicleName: 'RTW 1',
      targetYear: 2026,
      personnel: [
        { id: 1, name: 'Müller', vorname: 'Max', fahrzeugfuehrer: 1 },
        { id: 2, name: 'Schmidt', vorname: 'Anna', fahrzeugfuehrer: 1 },
      ],
      roster: {
        p_1: { '2026-01-15': { value: 'V', type: 'text' } },
        p_2: { '2026-01-15': { value: 'V', type: 'text' } },
      },
      localRoster: {},
      holidays: new Set<string>(),
      strictPreviousNightExclusion: true,
      personalBalances: {
        1: { soll: 5, ist: 6, deficit: -1 }, // Überschuss
        2: { soll: 5, ist: 2, deficit: 3 },  // Nachholbedarf
      },
    });

    expect(result.candidates.length).toBe(2);
    expect(result.candidates[0].personId).toBe(2);
    expect(result.candidates[0].totalScore).toBeGreaterThan(result.candidates[1].totalScore);
  });

  it('schließt Ü50, LPAL und Auto-Ü50 aus dem Nachrücker-Pool aus', () => {
    const result = findReplacementsForSlot({
      slotId: 'rtw1_tag_1',
      date: '2027-01-15',
      vehicleName: 'RTW 1',
      targetYear: 2027,
      autoUe50Enabled: true,
      personnel: [
        { id: 1, name: 'Regulär', vorname: 'A', fahrzeugfuehrer: 1 },
        { id: 2, name: 'Ue50Flag', vorname: 'B', fahrzeugfuehrer: 1, ue50: 1 },
        { id: 3, name: 'Ue50Monat', vorname: 'C', fahrzeugfuehrer: 1, ue50Monthly: Array(12).fill(true) },
        { id: 4, name: 'Lpal', vorname: 'D', fahrzeugfuehrer: 1, lpal: 1 },
        { id: 5, name: 'AutoUe50', vorname: 'E', fahrzeugfuehrer: 1, birthDate: '1970-05-01' },
      ],
      roster: {
        p_1: { '2027-01-15': { value: 'V', type: 'text' } },
        p_2: { '2027-01-15': { value: 'V', type: 'text' } },
        p_3: { '2027-01-15': { value: 'V', type: 'text' } },
        p_4: { '2027-01-15': { value: 'V', type: 'text' } },
        p_5: { '2027-01-15': { value: 'V', type: 'text' } },
      },
      localRoster: {},
      holidays: new Set<string>(),
    });

    expect(result.candidates.map((c) => c.personId)).toEqual([1]);
    expect(result.excluded.map((e) => e.personId)).toEqual([2, 3, 4, 5]);
  });

  it('sortiert Kollegen mit Wunsch in der regulären Score-Reihenfolge und behält die Kennzeichnung', () => {
    const result = findReplacementsForSlot({
      slotId: 'rtw1_tag_1',
      date: '2027-01-15',
      vehicleName: 'RTW 1',
      targetYear: 2027,
      personnel: [
        { id: 1, name: 'OhneWunsch', vorname: 'Max', fahrzeugfuehrer: 1 },
        { id: 2, name: 'MitWunsch', vorname: 'Anna', fahrzeugfuehrer: 1 },
      ],
      roster: {
        p_1: { '2027-01-15': { value: 'V', type: 'text' } },
        p_2: { '2027-01-15': { value: 'V', type: 'text' } },
      },
      localRoster: {},
      holidays: new Set<string>(),
      personalBalances: {
        1: { soll: 5, ist: 6, deficit: -1 },
        2: { soll: 5, ist: 1, deficit: 4 },
      },
      dayRestrictions: {
        2: { noTag: true },
      },
    });

    expect(result.candidates.length).toBe(2);
    expect(result.candidates[0].personId).toBe(2);
    expect(result.candidates[0].hasShiftWish).toBe(true);
    expect(result.candidates[0].totalScore).toBeGreaterThan(result.candidates[1].totalScore);
  });
});
