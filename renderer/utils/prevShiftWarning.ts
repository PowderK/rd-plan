export interface PrevShiftWarningRules {
  enabled: boolean;
  nachtToTag: boolean;
  nachtToNacht: boolean;
  tagToTag: boolean;
  tagToNacht: boolean;
}

export const DEFAULT_PREV_SHIFT_WARNING_RULES: PrevShiftWarningRules = {
  enabled: false,
  nachtToTag: true,
  nachtToNacht: true,
  tagToTag: false,
  tagToNacht: false,
};

export interface PrevShiftWarningMatch {
  prevDate: string;
  prevSlot: string;
  prevShift: 'tag' | 'nacht';
  nextShift: 'tag' | 'nacht';
  combination: 'nacht_tag' | 'nacht_nacht' | 'tag_tag' | 'tag_nacht';
  message: string;
}

const RTW_SLOT_RE = /^rtw(\d+)_(tag|nacht)_(\d+)$/;

function addDaysIso(dateStr: string, delta: number): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function formatDateDE(iso: string): string {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}.${m}.${y}`;
}

function getCell(
  roster: Record<string, Record<string, { value?: string; type?: string }>>,
  localRoster: Record<string, Record<string, { value?: string; type?: string }>> | undefined,
  personKey: string,
  dateStr: string
): { value: string; type: string } {
  const localCell = localRoster?.[personKey]?.[dateStr];
  if (localCell !== undefined) {
    return {
      value: String(localCell?.value ?? roster?.[personKey]?.[dateStr]?.value ?? '').trim(),
      type: String(localCell?.type ?? '').trim(),
    };
  }
  const baseCell = roster?.[personKey]?.[dateStr];
  return {
    value: String(baseCell?.value ?? '').trim(),
    type: String(baseCell?.type ?? '').trim(),
  };
}

function formatRtwSlotLabel(slotId: string, rtwVehicles?: Array<{ name?: string }>): string {
  const m = slotId.match(RTW_SLOT_RE);
  if (!m) return slotId;
  const idx = Math.max(0, Number(m[1]) - 1);
  const vehName = rtwVehicles?.[idx]?.name?.trim() || `RTW ${m[1]}`;
  const shiftLabel = m[2] === 'tag' ? 'Tag' : 'Nacht';
  return `${vehName} (${shiftLabel})`;
}

export interface DeptPatternSeq {
  startDate: string;
  pattern: string[];
}

/**
 * Ermittelt den realen letzten Wachdiensttag der angegebenen Abteilung vor `date`
 * anhand des Schichtmusters (`deptPatternSeqs` bzw. Fallback `shiftPattern`).
 */
export function findPrevDepartmentDutyDate(params: {
  date: string;
  department?: number | string;
  shiftPattern?: string[];
  deptPatternSeqs?: DeptPatternSeq[];
  maxLookbackDays?: number;
}): string | null {
  const { date, department, shiftPattern, deptPatternSeqs, maxLookbackDays = 14 } = params;
  if (department === undefined || department === null || String(department) === '') return null;
  const deptStr = String(department);
  const hasSeqs = Array.isArray(deptPatternSeqs) && deptPatternSeqs.length > 0;
  const hasPat = Array.isArray(shiftPattern) && shiftPattern.length > 0;
  if (!hasSeqs && !hasPat) return null;

  const sortedSeqs = hasSeqs
    ? [...deptPatternSeqs!].sort((a, b) => a.startDate.localeCompare(b.startDate))
    : [];

  for (let offset = 1; offset <= maxLookbackDays; offset++) {
    const iso = addDaysIso(date, -offset);
    let depDay: string | undefined;
    if (hasSeqs) {
      let active = sortedSeqs[0];
      for (const s of sortedSeqs) {
        if (s.startDate <= iso) active = s;
        else break;
      }
      const start = new Date((active?.startDate || '1970-01-01') + 'T00:00:00Z');
      const cur = new Date(iso + 'T00:00:00Z');
      const diffDays = Math.floor((cur.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
      const pat = active?.pattern || [];
      depDay = pat.length ? pat[((diffDays % 21) + 21) % 21] : undefined;
    } else if (hasPat) {
      const cur = new Date(iso + 'T00:00:00Z');
      const yearStart = new Date(Date.UTC(cur.getUTCFullYear(), 0, 1));
      const idx = Math.floor((cur.getTime() - yearStart.getTime()) / (1000 * 60 * 60 * 24));
      depDay = shiftPattern![((idx % shiftPattern!.length) + shiftPattern!.length) % shiftPattern!.length];
    }
    if (depDay !== undefined && depDay === deptStr) {
      return iso;
    }
  }
  return null;
}

/**
 * Prüft beim Einteilen auf einen RTW-Slot, ob der Kollege in der realen Vorschicht
 * der Abteilung bereits auf einem RTW eingeteilt war und eine der aktivierten
 * Warn-Kombinationen zutrifft.
 * Gilt ausdrücklich NUR für RTW (nicht NEF/ITW).
 */
export function checkPrevRtwShiftWarning(params: {
  personKey: string;
  personLabel?: string;
  date: string;
  targetSlotId: string;
  roster: Record<string, Record<string, { value?: string; type?: string }>>;
  localRoster?: Record<string, Record<string, { value?: string; type?: string }>>;
  rules: PrevShiftWarningRules;
  rtwVehicles?: Array<{ name?: string }>;
  prevDepartmentDate?: string | null;
  department?: number | string;
  shiftPattern?: string[];
  deptPatternSeqs?: DeptPatternSeq[];
  maxLookbackDays?: number;
}): PrevShiftWarningMatch | null {
  const {
    personKey,
    personLabel,
    date,
    targetSlotId,
    roster,
    localRoster,
    rules,
    rtwVehicles,
    prevDepartmentDate,
    department,
    shiftPattern,
    deptPatternSeqs,
    maxLookbackDays = 14,
  } = params;

  if (!rules?.enabled) return null;

  // Nur für RTW-Slots prüfen (NEF wird im Block besetzt, ITW separat)
  const targetMatch = String(targetSlotId || '').match(RTW_SLOT_RE);
  if (!targetMatch) return null;
  const nextShift = targetMatch[2] as 'tag' | 'nacht';

  // Reale Vorschicht der Abteilung bestimmen (NICHT die individuelle letzte Schicht des Kollegen!)
  let prevDutyDate: string | null = prevDepartmentDate ?? null;
  if (!prevDutyDate && department !== undefined) {
    prevDutyDate = findPrevDepartmentDutyDate({
      date,
      department,
      shiftPattern,
      deptPatternSeqs,
      maxLookbackDays,
    });
  }
  if (!prevDutyDate) {
    // Fallback ohne übergebenes Schichtmuster: letzter Tag < date, an dem *irgendein* Kollege 'V' hat
    const personKeys = new Set<string>([
      ...Object.keys(roster || {}),
      ...Object.keys(localRoster || {}),
    ]);
    for (let offset = 1; offset <= maxLookbackDays; offset++) {
      const candidateDate = addDaysIso(date, -offset);
      let anyOnDuty = false;
      for (const pk of personKeys) {
        if (getCell(roster, localRoster, pk, candidateDate).value === 'V') {
          anyOnDuty = true;
          break;
        }
      }
      if (anyOnDuty) {
        prevDutyDate = candidateDate;
        break;
      }
    }
  }

  if (!prevDutyDate) return null;

  const prevCell = getCell(roster, localRoster, personKey, prevDutyDate);
  if (prevCell.value !== 'V' || !prevCell.type) return null;
  const prevDutyType = prevCell.type;

  const prevMatch = prevDutyType.match(RTW_SLOT_RE);
  if (!prevMatch) return null;
  const prevShift = prevMatch[2] as 'tag' | 'nacht';

  let combination: PrevShiftWarningMatch['combination'];
  let isEnabled = false;
  if (prevShift === 'nacht' && nextShift === 'tag') {
    combination = 'nacht_tag';
    isEnabled = rules.nachtToTag;
  } else if (prevShift === 'nacht' && nextShift === 'nacht') {
    combination = 'nacht_nacht';
    isEnabled = rules.nachtToNacht;
  } else if (prevShift === 'tag' && nextShift === 'tag') {
    combination = 'tag_tag';
    isEnabled = rules.tagToTag;
  } else {
    combination = 'tag_nacht';
    isEnabled = rules.tagToNacht;
  }

  if (!isEnabled) return null;

  const name = personLabel || personKey;
  const message =
    `Warnung (Vorschicht): ${name} war in der Vorschicht (${formatDateDE(prevDutyDate)}) ` +
    `bereits auf ${formatRtwSlotLabel(prevDutyType, rtwVehicles)} eingeteilt und wird jetzt auf ` +
    `${formatRtwSlotLabel(targetSlotId, rtwVehicles)} eingeteilt.\n\nTrotzdem einteilen?`;

  return {
    prevDate: prevDutyDate,
    prevSlot: prevDutyType,
    prevShift,
    nextShift,
    combination,
    message,
  };
}
