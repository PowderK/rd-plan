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
});
