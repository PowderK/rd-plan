/** Hilfsfunktionen für Qualifikations- und Abteilungszeiträume in Monatslogik. */

export function yearMonthKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

export function normalizeDepartmentName(dept?: string): string {
  const d = String(dept || '').trim();
  if (!d || d === 'all') return '1. Abteilung';
  if (/^\d+$/.test(d)) return `${d}. Abteilung`;
  return d;
}

/** Abteilungsnummer aus Anzeigenamen (z. B. „2. Abteilung“ → 2). */
export function departmentNameToId(departmentName?: string): number {
  const d = String(departmentName || '');
  if (d.includes('3')) return 3;
  if (d.includes('2')) return 2;
  return 1;
}

/** Qualifikation gilt im Monat YYYY-MM (Endmonat inklusive). */
export function qualificationAppliesInMonth(
  period: { startYM?: string; endYM?: string | null; active?: boolean | number },
  ym: string
): boolean {
  if (period.active === false || (period.active as any) === 0 || (period.active as any) === '0') return false;
  const start = String(period.startYM || '').trim();
  if (!start) return false;
  const end = period.endYM != null ? String(period.endYM).trim() : '';
  return start <= ym && (!end || end >= ym);
}

export type DepartmentPeriodRow = {
  person_id?: number;
  personId?: number;
  department?: string;
  startDate?: string;
  start_date?: string;
  endDate?: string | null;
  end_date?: string | null;
};

/** Abteilungszugehörigkeit im Kalendermonat (Enddatum = letzter aktiver Tag). */
export function departmentAppliesInMonth(
  period: DepartmentPeriodRow,
  departmentName: string | undefined,
  year: number,
  monthIndex: number
): boolean {
  const rawDept = String(period.department || '').trim().toLowerCase();
  const targetDept = normalizeDepartmentName(departmentName);
  if (rawDept !== 'all' && normalizeDepartmentName(period.department) !== targetDept) return false;

  const start = String(period.startDate || period.start_date || '').slice(0, 10);
  if (!start) return false;

  const m = monthIndex + 1;
  const monthStart = `${year}-${String(m).padStart(2, '0')}-01`;
  const lastDay = new Date(year, m, 0).getDate();
  const monthEnd = `${year}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  const endRaw = period.endDate != null ? period.endDate : period.end_date;
  const end = endRaw ? String(endRaw).slice(0, 10) : '';

  return start <= monthEnd && (!end || end >= monthStart);
}

export function indexDepartmentPeriodsByPerson(
  rows: DepartmentPeriodRow[]
): Record<number, DepartmentPeriodRow[]> {
  const map: Record<number, DepartmentPeriodRow[]> = {};
  for (const row of rows || []) {
    const id = Number(row.person_id ?? row.personId);
    if (!id) continue;
    if (!map[id]) map[id] = [];
    map[id].push(row);
  }
  return map;
}

/** Pro Monat: in Abteilung laut Zeiträumen (ohne Zeiträume: überall true). */
export function buildDepartmentActiveMonthly(
  personId: number,
  year: number,
  periodsByPerson: Record<number, DepartmentPeriodRow[]>,
  departmentName?: string
): boolean[] {
  const periods = periodsByPerson[personId] || [];
  if (periods.length === 0) {
    return Array(12).fill(true);
  }
  return Array.from({ length: 12 }, (_, monthIndex) =>
    periods.some(p => departmentAppliesInMonth(p, departmentName, year, monthIndex))
  );
}

/** Berechnet das Datum des 50. Geburtstags taggenau aus dem Geburtsdatum (YYYY-MM-DD). */
export function getFiftiethBirthday(birthDate?: string | null): Date | null {
  if (!birthDate) return null;
  const parts = String(birthDate).trim().slice(0, 10).split('-');
  if (parts.length !== 3) return null;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  const d = parseInt(parts[2], 10);
  if (isNaN(y) || isNaN(m) || isNaN(d)) return null;
  return new Date(Date.UTC(y + 50, m - 1, d));
}

export function getFiftiethBirthdayISO(birthDate?: string | null): string | null {
  const bday = getFiftiethBirthday(birthDate);
  if (!bday) return null;
  return bday.toISOString().slice(0, 10);
}

export function getFiftiethBirthdayYM(birthDate?: string | null): string | null {
  const iso = getFiftiethBirthdayISO(birthDate);
  if (!iso) return null;
  return iso.slice(0, 7);
}

/** Prüft, ob die Person an einem bestimmten Tag (YYYY-MM-DD) bereits 50 Jahre alt ist. */
export function isTurnedFiftyOnDate(birthDate: string | undefined | null, dateStr: string): boolean {
  const bdayISO = getFiftiethBirthdayISO(birthDate);
  if (!bdayISO) return false;
  return String(dateStr).slice(0, 10) >= bdayISO;
}

/** Prüft, ob der Monat (YYYY-MM) NACH dem Monat des 50. Geburtstags liegt. */
export function isMonthAfterFiftiethBirthday(birthDate: string | undefined | null, ym: string): boolean {
  const bdayYM = getFiftiethBirthdayYM(birthDate);
  if (!bdayYM) return false;
  return ym > bdayYM;
}

/**
 * Prüft, ob der 50. Geburtstag ca. 1 Monat vorher bevorsteht (oder vor kurzem stattgefunden hat,
 * um Planer bei anstehendem oder frischem 50. Geburtstag zu informieren).
 */
export function isApproachingFiftiethBirthday(
  birthDate: string | undefined | null,
  referenceDate: Date = new Date()
): { isApproaching: boolean; birthdayISO: string; birthdayDate: Date; daysRemaining: number } | null {
  const bday = getFiftiethBirthday(birthDate);
  if (!bday) return null;
  const birthdayISO = bday.toISOString().slice(0, 10);

  const refUTC = Date.UTC(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const bdayUTC = bday.getTime();
  const diffMs = bdayUTC - refUTC;
  const daysRemaining = Math.round(diffMs / (1000 * 60 * 60 * 24));

  // 1 Monat vorher (bis zu 35 Tage im Voraus, bis zu 90 Tage nach Geburtstag falls unentschieden)
  const isApproaching = daysRemaining <= 35 && daysRemaining >= -90;

  return {
    isApproaching,
    birthdayISO,
    birthdayDate: bday,
    daysRemaining
  };
}

export type AzubiPeriodRow = {
  start_date?: string;
  startDate?: string;
  end_date?: string | null;
  endDate?: string | null;
  lehrjahr?: number | string | null;
};

/**
 * Ermittelt das Lehrjahr eines Azubis für ein konkretes Planungsdatum (YYYY-MM-DD).
 * Fällt auf azubi.lehrjahr zurück, wenn keine Perioden vorhanden sind oder kein Zeitraum das Datum abdeckt.
 */
export function getAzubiLehrjahrForDate(
  azubi: { lehrjahr?: number; periods?: AzubiPeriodRow[] },
  dateStr: string
): number {
  const periods = Array.isArray(azubi?.periods) ? azubi.periods : [];
  if (periods.length === 0 || !dateStr) {
    return Number(azubi?.lehrjahr) || 1;
  }
  const iso = String(dateStr).slice(0, 10);
  const matching = periods.find((p) => {
    const start = String(p.start_date || p.startDate || '').slice(0, 10);
    const end = String(p.end_date || p.endDate || '').slice(0, 10);
    if (!start) return false;
    return iso >= start && (!end || iso <= end);
  });
  if (matching && matching.lehrjahr != null && Number(matching.lehrjahr) > 0) {
    return Number(matching.lehrjahr);
  }
  return Number(azubi?.lehrjahr) || 1;
}

/**
 * Ermittelt das Lehrjahr eines Azubis für einen Planungsmonat (0-basierter monthIndex).
 * Verwendet den ersten Tag des Monats (z. B. 2026-08-01 für August 2026).
 */
export function getAzubiLehrjahrForMonth(
  azubi: { lehrjahr?: number; periods?: AzubiPeriodRow[] },
  year: number,
  monthIndex: number
): number {
  const periods = Array.isArray(azubi?.periods) ? azubi.periods : [];
  if (periods.length === 0) {
    return Number(azubi?.lehrjahr) || 1;
  }
  const firstDay = `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`;
  const lastDayDate = new Date(Date.UTC(year, monthIndex + 1, 0));
  const lastDay = lastDayDate.toISOString().slice(0, 10);

  // Zuerst exakten Treffer am Monatsanfang prüfen
  const atStart = periods.find((p) => {
    const start = String(p.start_date || p.startDate || '').slice(0, 10);
    const end = String(p.end_date || p.endDate || '').slice(0, 10);
    return !!start && firstDay >= start && (!end || firstDay <= end);
  });
  if (atStart && atStart.lehrjahr != null && Number(atStart.lehrjahr) > 0) {
    return Number(atStart.lehrjahr);
  }

  // Fallback: falls der Zeitraum erst innerhalb des Monats beginnt (z. B. Mitte August)
  const inMonth = periods.find((p) => {
    const start = String(p.start_date || p.startDate || '').slice(0, 10);
    const end = String(p.end_date || p.endDate || '').slice(0, 10);
    return !!start && start <= lastDay && (!end || end >= firstDay);
  });
  if (inMonth && inMonth.lehrjahr != null && Number(inMonth.lehrjahr) > 0) {
    return Number(inMonth.lehrjahr);
  }

  return Number(azubi?.lehrjahr) || 1;
}

