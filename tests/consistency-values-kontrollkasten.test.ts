import { describe, it, expect } from 'vitest';
import {
  calculateTargets,
  calculateTargetsWithDetails,
  flattenRosterForCalculation,
} from '../renderer/utils/calculation';

describe('Konsistenzprüfung: Wertetabelle vs. Kontrollkasten', () => {
  const auswertungByType: Record<string, 'off' | 'tag' | 'nacht' | '24h' | 'itw'> = {
    V: '24h',
    T: 'tag',
    N: 'nacht',
    IW: 'itw',
    U: 'off',
  };

  const deptPatternSeqs = [
    {
      startDate: '2025-01-01',
      pattern: '3,2,1,3,1,3,2,1,3,2,1,2,1,3,2,1,3,2,3,2,1'.split(','),
    },
  ];

  const vehicles = {
    rtw: [{ id: 1, name: 'RTW 1' }],
    nef: [{ id: 2, name: 'NEF 1', occupancyMode: '24h' as const }],
  };

  const acts = {
    rtwActs: { 1: Array(12).fill(true) },
    nefActs: { 2: Array(12).fill(true) },
  };

  it('mappt p_, a_, g_ und d_ korrekt und zählt Gäste niemals als Azubis', () => {
    const nested = {
      p_1: { '2027-01-05': { value: 'V', type: 'rtw1_tag_1' } },
      a_10: { '2027-01-05': { value: 'RT!', type: 'rtw1_tag_2' } },
      g_2: { '2027-01-06': { value: '', type: 'rtw1_tag_2' } },
      d_5: { '2027-01-06': { value: 'NA', type: 'nef1_assist' } },
    };

    const flat = flattenRosterForCalculation(nested, {});
    expect(flat.find((r) => r.personId === 1)?.personType).toBe('person');
    expect(flat.find((r) => r.personId === 10)?.personType).toBe('azubi');
    expect(flat.find((r) => r.personId === 2)?.personType).toBe('guest');
    expect(flat.find((r) => r.personId === 5)?.personType).toBe('doctor');
  });

  it('liefert identische Monats-Soll-Werte zwischen Wertetabelle und Kontrollkasten (inkl. Gäste, Azubis, HLF-B & LPAL)', () => {
    // Flache DB-Zeilen wie in ValuesPage.tsx
    const rawRosterRows = [
      // Reguläre Kollegen (mit HLF-B nur als Zeitraum, statisches Flag = 0)
      { date: '2027-01-03', personId: 1, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-06', personId: 1, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-09', personId: 1, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-12', personId: 1, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-15', personId: 1, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-18', personId: 1, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-21', personId: 1, personType: 'person', value: 'V', type: 'text' },

      { date: '2027-01-03', personId: 2, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-06', personId: 2, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-09', personId: 2, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-12', personId: 2, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-15', personId: 2, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-18', personId: 2, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-21', personId: 2, personType: 'person', value: 'V', type: 'text' },

      { date: '2027-01-03', personId: 3, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-06', personId: 3, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-09', personId: 3, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-12', personId: 3, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-15', personId: 3, personType: 'person', value: 'V', type: 'text' },

      // LPAL-Kollege (aus Soll ausgeschlossen)
      { date: '2027-01-03', personId: 4, personType: 'person', value: 'V', type: 'text' },
      { date: '2027-01-06', personId: 4, personType: 'person', value: 'V', type: 'text' },

      // Azubi auf Maschinisten-Position (wird vom Bedarf abgezogen)
      { date: '2027-01-03', personId: 10, personType: 'azubi', value: 'RT!', type: 'rtw1_tag_2' },
      { date: '2027-01-06', personId: 10, personType: 'azubi', value: 'RN!', type: 'rtw1_nacht_2' },

      // Gast auf Maschinisten-Position (darf NICHT als Azubi gezählt werden!)
      { date: '2027-01-09', personId: 99, personType: 'guest', value: '', type: 'rtw1_tag_2' },
      { date: '2027-01-12', personId: 99, personType: 'guest', value: '', type: 'rtw1_nacht_2' },
      { date: '2027-01-15', personId: 99, personType: 'guest', value: '', type: 'rtw1_tag_2' },
    ];

    // Verschachtelte Map wie in EinteilungPage.tsx -> MonthTabs.tsx
    const nestedRoster: Record<string, Record<string, { value?: string; type?: string }>> = {};
    for (const row of rawRosterRows) {
      const prefix = row.personType === 'person' ? 'p_' : row.personType === 'azubi' ? 'a_' : row.personType === 'guest' ? 'g_' : 'd_';
      const key = `${prefix}${row.personId}`;
      (nestedRoster[key] ||= {})[row.date] = { value: row.value, type: row.type };
    }

    const personnel = [
      {
        id: 1,
        fahrzeugfuehrerHLFB: 0,
        hlfbMonthly: Array(12).fill(true),
        ue50Monthly: Array(12).fill(false),
        lpalMonthly: Array(12).fill(false),
        rettungsdienstMonthly: Array(12).fill(true),
      },
      {
        id: 2,
        fahrzeugfuehrerHLFB: 0,
        hlfbMonthly: Array(12).fill(true),
        ue50Monthly: Array(12).fill(false),
        lpalMonthly: Array(12).fill(false),
        rettungsdienstMonthly: Array(12).fill(true),
      },
      {
        id: 3,
        fahrzeugfuehrerHLFB: 0,
        hlfbMonthly: Array(12).fill(false),
        ue50Monthly: Array(12).fill(false),
        lpalMonthly: Array(12).fill(false),
        rettungsdienstMonthly: Array(12).fill(true),
      },
      {
        id: 4,
        fahrzeugfuehrerHLFB: 0,
        hlfbMonthly: Array(12).fill(false),
        ue50Monthly: Array(12).fill(false),
        lpalMonthly: Array(12).fill(true),
        rettungsdienstMonthly: Array(12).fill(true),
      },
    ];

    const azubis = [{ id: 10, name: 'Azubi Test' }];
    const ue50MonthlyMap: Record<number, boolean[]> = {
      1: Array(12).fill(false),
      2: Array(12).fill(false),
      3: Array(12).fill(false),
      4: Array(12).fill(true), // LPAL wie in ValuesPage & MonthTabs kombiniert
    };
    const hlfbPeriodsByPerson: Record<number, Array<{ startYM: string; endYM?: string }>> = {
      1: [{ startYM: '2025-01' }],
      2: [{ startYM: '2025-01' }],
    };

    // 1. Wertetabelle-Pfad (ValuesPage.tsx)
    const valuesPageResult = calculateTargetsWithDetails(
      2027,
      rawRosterRows,
      personnel,
      azubis,
      ue50MonthlyMap,
      auswertungByType,
      vehicles,
      acts,
      1,
      deptPatternSeqs,
      undefined,
      [],
      undefined,
      0.75,
      true
    );

    // 2. Kontrollkasten-Pfad (MonthTabs.tsx)
    const flattenedForKontrollkasten = flattenRosterForCalculation(nestedRoster, {});
    const kontrollkastenTargets = calculateTargets(
      2027,
      flattenedForKontrollkasten,
      personnel,
      azubis,
      ue50MonthlyMap,
      auswertungByType,
      vehicles,
      acts,
      1,
      deptPatternSeqs,
      hlfbPeriodsByPerson,
      [],
      undefined,
      0.75,
      true
    );

    // Prüfe exakt für jede Person und jeden Monat
    for (const p of personnel) {
      const vp = valuesPageResult.targetsById[p.id] || Array(12).fill(0);
      const kk = kontrollkastenTargets[p.id] || Array(12).fill(0);
      expect(kk, `Abweichung bei Person ${p.id}`).toEqual(vp);
    }

    // Zusätzlich: Azubi-Schichten dürfen nur die 2 echten Azubi-Schichten sein (nicht +3 Gast-Schichten = 5!)
    expect(valuesPageResult.azubiShifts[0]).toBe(2);
    // Und HLF-B-Person (7x V * 0.75 = 5.25 -> 5) muss korrekt gewichtet sein
    expect(valuesPageResult.detailsById[1][0].personWeight).toBe(5);
    expect(valuesPageResult.detailsById[2][0].personWeight).toBe(5);
  });
});
