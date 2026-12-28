import { describe, it, expect } from 'vitest';
import { checkPrevRtwShiftWarning, PrevShiftWarningRules } from '../renderer/utils/prevShiftWarning';

const allOn: PrevShiftWarningRules = {
  enabled: true,
  nachtToTag: true,
  nachtToNacht: true,
  tagToTag: true,
  tagToNacht: true,
};

describe('Vorschicht-Warnung (RTW)', () => {
  const baseRoster = {
    p_1: {
      '2027-01-10': { value: 'V', type: 'rtw1_nacht_1' },
      '2027-01-13': { value: 'V', type: 'text' },
    },
    p_2: {
      '2027-01-10': { value: 'V', type: 'rtw2_tag_2' },
      '2027-01-13': { value: 'V', type: 'text' },
    },
  };

  it('warnt bei allen 4 aktivierten RTW-Kombinationen', () => {
    const match = checkPrevRtwShiftWarning({
      personKey: 'p_1', personLabel: 'Müller', date: '2027-01-13',
      targetSlotId: 'rtw1_tag_1', roster: baseRoster, rules: allOn,
      rtwVehicles: [{ name: 'RTW 4' }, { name: 'RTW 7' }],
    });
    expect(match?.combination).toBe('nacht_tag');
    expect(match?.message).toContain('RTW 4 (Nacht)');
    expect(match?.message).toContain('RTW 4 (Tag)');

    expect(checkPrevRtwShiftWarning({
      personKey: 'p_1', personLabel: 'Müller', date: '2027-01-13',
      targetSlotId: 'rtw2_nacht_1', roster: baseRoster, rules: allOn,
    })?.combination).toBe('nacht_nacht');

    expect(checkPrevRtwShiftWarning({
      personKey: 'p_2', personLabel: 'Schmidt', date: '2027-01-13',
      targetSlotId: 'rtw1_tag_2', roster: baseRoster, rules: allOn,
    })?.combination).toBe('tag_tag');

    expect(checkPrevRtwShiftWarning({
      personKey: 'p_2', personLabel: 'Schmidt', date: '2027-01-13',
      targetSlotId: 'rtw1_nacht_2', roster: baseRoster, rules: allOn,
    })?.combination).toBe('tag_nacht');
  });

  it('respektiert deaktivierte Kombinationen und ignoriert NEF/ITW', () => {
    const onlyNachtToTag: PrevShiftWarningRules = {
      enabled: true,
      nachtToTag: true,
      nachtToNacht: false,
      tagToTag: false,
      tagToNacht: false,
    };

    expect(checkPrevRtwShiftWarning({
      personKey: 'p_1', date: '2027-01-13', targetSlotId: 'rtw1_nacht_1',
      roster: baseRoster, rules: onlyNachtToTag,
    })).toBeNull();

    // NEF wird im Block besetzt -> niemals warnen
    expect(checkPrevRtwShiftWarning({
      personKey: 'p_1', date: '2027-01-13', targetSlotId: 'nef1_assist',
      roster: baseRoster, rules: allOn,
    })).toBeNull();

    // ITW separat -> niemals warnen
    expect(checkPrevRtwShiftWarning({
      personKey: 'p_1', date: '2027-01-13', targetSlotId: 'itw_row_1',
      roster: baseRoster, rules: allOn,
    })).toBeNull();

    // Vorherige Schicht war NEF -> keine RTW-Vorschicht-Warnung
    expect(checkPrevRtwShiftWarning({
      personKey: 'p_1', date: '2027-01-13', targetSlotId: 'rtw1_tag_1',
      roster: {
        p_1: {
          '2027-01-10': { value: 'V', type: 'nef1_assist' },
          '2027-01-13': { value: 'V', type: 'text' },
        },
      },
      rules: allOn,
    })).toBeNull();
  });

  it('prüft nur die reale Vorschicht der Abteilung (nicht ältere individuelle Schichten)', () => {
    const roster = {
      // Kreg war am 29.11 auf RTW Nacht, am 05.12 jedoch frei
      p_kreg: {
        '2026-11-29': { value: 'V', type: 'rtw1_nacht_1' },
        '2026-12-07': { value: 'V', type: 'text' },
      },
      // Anderer Kollege hatte am 05.12 realen Abteilungsdienst
      p_other: {
        '2026-12-05': { value: 'V', type: 'rtw1_nacht_1' },
      },
    };

    // Per expliziter realer Vorschicht (05.12)
    expect(checkPrevRtwShiftWarning({
      personKey: 'p_kreg', personLabel: 'Kreg', date: '2026-12-07',
      targetSlotId: 'rtw1_tag_1', roster, rules: allOn,
      prevDepartmentDate: '2026-12-05',
    })).toBeNull();

    // Per Fallback (anderer Kollege am 05.12 im Dienst)
    expect(checkPrevRtwShiftWarning({
      personKey: 'p_kreg', personLabel: 'Kreg', date: '2026-12-07',
      targetSlotId: 'rtw1_tag_1', roster, rules: allOn,
    })).toBeNull();

    // Für den tatsächlich am 05.12 eingeteilten Kollegen wird weiterhin gewarnt
    const match = checkPrevRtwShiftWarning({
      personKey: 'p_other', personLabel: 'Other', date: '2026-12-07',
      targetSlotId: 'rtw1_tag_1', roster, rules: allOn,
      prevDepartmentDate: '2026-12-05',
    });
    expect(match?.prevDate).toBe('2026-12-05');
  });
});
