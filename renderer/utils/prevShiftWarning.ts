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

/**
 * Prüft beim Einteilen auf einen RTW-Slot, ob der Kollege in seiner Vorschicht
 * (letzter vorangegangener 'V'-Wachdiensttag) bereits auf einem RTW eingeteilt war
 * und eine der aktivierten Warn-Kombinationen zutrifft.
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
    maxLookbackDays = 14,
  } = params;

  if (!rules?.enabled) return null;

  // Nur für RTW-Slots prüfen (NEF wird im Block besetzt, ITW separat)
  const targetMatch = String(targetSlotId || '').match(RTW_SLOT_RE);
  if (!targetMatch) return null;
  const nextShift = targetMatch[2] as 'tag' | 'nacht';

  // Rückwärts die letzte Vorschicht ('V') suchen
  let prevDutyDate: string | null = null;
  let prevDutyType = '';
  for (let offset = 1; offset <= maxLookbackDays; offset++) {
    const candidateDate = addDaysIso(date, -offset);
    const cell = getCell(roster, localRoster, personKey, candidateDate);
    if (cell.value === 'V') {
      prevDutyDate = candidateDate;
      prevDutyType = cell.type;
      break;
    }
  }

  if (!prevDutyDate || !prevDutyType) return null;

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
