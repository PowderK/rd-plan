import { describe, it, expect } from 'vitest';
import {
  normalizeDeptCode,
  deptCodeToLabel,
  getDefault3WeekRotation,
  parseItwPatternString,
  serializeItwDaySlots,
} from '../renderer/utils/itwPatternUtils';
import { buildItwMonthAutoAssignments } from '../renderer/utils/itwAutoAssign';

describe('ITW-Rotation & ITW-Automatik', () => {
  it('verarbeitet die 21-Tage-ITW-Rotation und Abteilungs-Codes korrekt', () => {
    expect(normalizeDeptCode('1. Abteilung')).toBe('1');
    expect(normalizeDeptCode('2. Abteilung')).toBe('2');
    expect(deptCodeToLabel('2')).toBe('2. Abteilung');

    const def = getDefault3WeekRotation();
    expect(def).toHaveLength(21);
    const serialized = serializeItwDaySlots(def);
    const parsed = parseItwPatternString(serialized);
    expect(parsed).toHaveLength(21);
    expect(parsed[0]).toEqual(def[0]);
  });

  it('ordnet IW-Dienste der eigenen Abteilung automatisch der freien ITW-Position zu', () => {
    const rotation = serializeItwDaySlots(getDefault3WeekRotation());
    const plans = buildItwMonthAutoAssignments({
      year: 2027,
      month: 0, // Januar 2027
      departmentId: 2,
      departmentName: '2. Abteilung',
      personnel: [
        { id: 9, name: 'Neumann', vorname: 'Sven', department: '2. Abteilung', fahrzeugfuehrer: 1 },
      ],
      crossDeptPersonnel: [
        { id: 9, name: 'Neumann', vorname: 'Sven', department: '2. Abteilung', fahrzeugfuehrer: 1 },
      ],
      itwPatternSeqs: [{ startDate: '2027-01-01', pattern: rotation }],
      itwRotationPhases: [
        { fzf1: '1. Abteilung', fzf2: '2. Abteilung', maschinist: '3. Abteilung' },
      ],
      phaseOverrides: {},
      assignments: [
        { start_date: '2027-01-01', role: 'Fahrzeugführer 2', person_id: 9 },
      ],
      holidays: new Set<string>(),
      localRoster: {},
      roster: {
        p_9: {
          '2027-01-08': { value: 'IW', type: 'text' },
        },
      },
      itwDoctors: [],
      itwDutyRoster: [],
      auswertungByType: { IW: 'itw', V: '24h' },
      getAssignedValueFor: () => '',
    });

    const jan8 = plans.find((p) => p.date === '2027-01-08');
    expect(jan8).toBeDefined();
    // Woche 2 (Tag 8): slot.fzf = 2. Abteilung -> Neumann mit IW wird auf FzF vorgeschlagen
    expect(jan8!.proposedFzf.value).toBe('p:9');
    expect(jan8!.conflictType).toBe('none');
  });
});
