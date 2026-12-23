import { isTurnedFiftyOnDate } from './personPeriods';

/** Baut Monats-Aktivierungs-Map aus API-Zeilen (vehicleId, month, enabled). */
export function buildVehicleActivationMap(rows: unknown): Record<number, boolean[]> {
    const map: Record<number, boolean[]> = {};
    (Array.isArray(rows) ? rows : []).forEach((row: any) => {
        const vid = Number(row?.vehicleId);
        const m = Number(row?.month);
        if (!Number.isFinite(vid) || !Number.isFinite(m) || m < 1 || m > 12) return;
        const arr = Array.isArray(map[vid]) ? map[vid].slice() : Array(12).fill(false);
        arr[m - 1] = !!row.enabled;
        map[vid] = arr;
    });
    return map;
}

export function computeDeptShiftsPerMonth(year: number, department: number, seqs: { startDate: string; pattern: string[] }[]) {
    const counts: number[] = Array(12).fill(0);
    for (let m = 0; m < 12; m++) {
        const daysInMonth = new Date(year, m + 1, 0).getDate();
        let cnt = 0;
        for (let d = 1; d <= daysInMonth; d++) {
            const dateObj = new Date(Date.UTC(year, m, d));
            const iso = dateObj.toISOString().slice(0, 10);

            // Find active pattern
            const sortedSeqs = [...(seqs || [])].sort((a, b) => a.startDate.localeCompare(b.startDate));
            let active = sortedSeqs[0];
            for (const s of sortedSeqs) {
                if (s.startDate <= iso) active = s;
                else break;
            }

            const start = new Date((active?.startDate || '1970-01-01') + 'T00:00:00Z');
            const cur = new Date(iso + 'T00:00:00Z');
            const diffDays = Math.floor((cur.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
            const pat = active?.pattern || [];
            const depDay = pat.length ? pat[((diffDays % 21) + 21) % 21] : '';

            if (depDay && String(department) === depDay) cnt++;
        }
        counts[m] = cnt;
    }
    return counts;
}

export function computeItwShiftsPerMonth(roster: any[], auswertungByType: Record<string, string>, personnel?: { id: number }[]) {
    const sums = Array(12).fill(0);
    const activeIds = personnel ? new Set(personnel.map(p => p.id)) : null;

    for (const row of (roster || [])) {
        try {
            // Filter: Only 'person' type (no doctors, no azubis)
            if (String(row.personType) !== 'person') continue;

            // Filter: Only active personnel if list provided
            const pid = Number(row.personId);
            if (activeIds && !activeIds.has(pid)) continue;

            const iso = String(row.date);
            if (!iso) continue;
            const m = new Date(iso + 'T00:00:00Z').getUTCMonth();
            const t = String(row.type || '');
            const code = String(row.value || '').trim();
            if (t.startsWith('itw_') || (code && auswertungByType[code] === 'itw')) {
                sums[m] += 1;
            }
        } catch { }
    }
    return sums;
}

function checkVehicleActive(vid: number, mIdx: number, year: number, periods?: Record<number, any[]>, legacyActs?: Record<number, boolean[]>) {
    const yearMonth = `${year}-${String(mIdx + 1).padStart(2, '0')}`;
    const p = periods?.[vid] || [];
    if (p.length > 0) {
        return p.some(x => {
            const isAct = x.active === 1 || x.active === true || x.active === '1';
            if (!isAct) return false;
            const sYM = (x.startYM || x.startDate || '').trim().slice(0, 7);
            const eYM = (x.endYM || x.endDate || '').trim().slice(0, 7);
            if (!sYM) return true;
            return sYM <= yearMonth && (!eYM || eYM >= yearMonth);
        });
    }
    if (periods) {
        return false;
    }
    return (legacyActs?.[vid] ?? Array(12).fill(false))[mIdx] === true;
}

export function computePositionsPerMonth(
    year: number,
    deptShifts: number[],
    itwShifts: number[],
    vehicles: { rtw: { id: number }[]; nef: { id: number; occupancyMode?: '24h' | 'tag' }[] },
    acts: { rtwActs: Record<number, boolean[]>; nefActs: Record<number, boolean[]> },
    periods?: { rtwPeriods: Record<number, any[]>; nefPeriods: Record<number, any[]> }
) {
    const positions: number[] = Array(12).fill(0);
    for (let m = 0; m < 12; m++) {
        const rtwCount = (vehicles.rtw || []).filter(v => checkVehicleActive(v.id, m, year, periods?.rtwPeriods, acts.rtwActs)).length;

        // Calculate NEF shifts based on occupancy mode
        let nefShifts = 0;
        (vehicles.nef || []).forEach(v => {
            if (checkVehicleActive(v.id, m, year, periods?.nefPeriods, acts.nefActs)) {
                nefShifts += (v.occupancyMode === 'tag' ? 1 : 2);
            }
        });

        const base = deptShifts[m] * (rtwCount * 4 + nefShifts);
        positions[m] = base + (itwShifts[m] || 0);
    }
    return positions;
}

export interface DynamicNightQuotaResult {
    tagPositions: number;
    nachtPositions: number;
    totalPositions: number;
    nightQuota: number; // 0..1 (Anteil Nacht an RTW+NEF ohne ITW)
    tagQuota: number;   // 0..1
}

/**
 * Berechnet die dynamische Nachtdienstquote aus dem tatsächlichen Jahresbedarf
 * der Abteilung (RTW + NEF). ITW-Dienste fließen bewusst NICHT ein, damit sie
 * als Tag-Dienste weiterhin nicht das Nachtdienst-Soll reduzieren.
 */
export function computeDynamicNightQuota(
    year: number,
    deptShifts: number[],
    vehicles: { rtw: { id: number }[]; nef: { id: number; occupancyMode?: '24h' | 'tag' }[] },
    acts: { rtwActs: Record<number, boolean[]>; nefActs: Record<number, boolean[]> },
    periods?: { rtwPeriods: Record<number, any[]>; nefPeriods: Record<number, any[]> }
): DynamicNightQuotaResult {
    let tagPositions = 0;
    let nachtPositions = 0;

    for (let m = 0; m < 12; m++) {
        const dCount = Number(deptShifts[m]) || 0;
        if (dCount <= 0) continue;

        const rtwCount = (vehicles.rtw || []).filter(v => checkVehicleActive(v.id, m, year, periods?.rtwPeriods, acts.rtwActs)).length;
        let nefTag = 0;
        let nefNacht = 0;
        (vehicles.nef || []).forEach(v => {
            if (checkVehicleActive(v.id, m, year, periods?.nefPeriods, acts.nefActs)) {
                if (v.occupancyMode === 'tag') {
                    nefTag += 1;
                } else {
                    nefTag += 1;
                    nefNacht += 1;
                }
            }
        });

        tagPositions += dCount * (rtwCount * 2 + nefTag);
        nachtPositions += dCount * (rtwCount * 2 + nefNacht);
    }

    const totalPositions = tagPositions + nachtPositions;
    const nightQuota = totalPositions > 0 ? nachtPositions / totalPositions : 0.5;
    return {
        tagPositions,
        nachtPositions,
        totalPositions,
        nightQuota,
        tagQuota: 1 - nightQuota
    };
}

export function computeAzubiMaschinistShifts(roster: any[], azubis: { id: number }[]) {
    const countsByMonth = Array(12).fill(0);
    const reMasch = /^rtw\d+_(tag|nacht)_2$/;
    for (const row of (roster || [])) {
        try {
            if (String(row.personType) !== 'azubi') continue;
            const t = String(row.type || '');
            if (!reMasch.test(t)) continue;
            const iso = String(row.date);
            const m = new Date(iso + 'T00:00:00Z').getUTCMonth();
            countsByMonth[m] += 1;
        } catch { }
    }
    return countsByMonth;
}

function checkUe50InMonth(
    pid: number,
    mIdx: number,
    ue50Input?: Set<number> | ((personId: number, monthIndex: number) => boolean) | Record<number, boolean[]>,
    personnel?: any[]
): boolean {
    if (!ue50Input) {
        const p = personnel?.find(x => x.id === pid);
        return !!(p?.ue50Monthly?.[mIdx] || p?.lpalMonthly?.[mIdx]);
    }
    if (typeof ue50Input === 'function') {
        return ue50Input(pid, mIdx);
    }
    if (ue50Input instanceof Set) {
        const p = personnel?.find(x => x.id === pid);
        if (p?.ue50Monthly || p?.lpalMonthly) {
            return !!(p.ue50Monthly?.[mIdx] || p.lpalMonthly?.[mIdx]);
        }
        return ue50Input.has(pid);
    }
    if (typeof ue50Input === 'object') {
        const monthly = (ue50Input as Record<number, boolean[]>)[pid];
        if (Array.isArray(monthly)) return !!monthly[mIdx];
    }
    const p = personnel?.find(x => x.id === pid);
    return !!(p?.ue50Monthly?.[mIdx] || p?.lpalMonthly?.[mIdx]);
}

export function computeUe50Shifts(
    roster: any[],
    ue50Input: Set<number> | ((personId: number, monthIndex: number) => boolean) | Record<number, boolean[]>,
    nefVehicles?: { id: number; occupancyMode?: '24h' | 'tag' }[],
    personnel?: any[]
) {
    const sums = Array(12).fill(0);
    const reSlot = /^(rtw\d+_(tag|nacht)_[12]|nef(\d+)?_(arzt|assist|azubi)|itw_row_[123])$/;

    const getNefMode = (idStr?: string) => {
        if (!idStr) {
            if (nefVehicles && nefVehicles.length > 0) return nefVehicles[0].occupancyMode || '24h';
            return '24h';
        }
        const vid = Number(idStr);
        const v = nefVehicles?.find(n => n.id === vid);
        return v?.occupancyMode || '24h';
    };

    for (const row of (roster || [])) {
        try {
            if (String(row.personType) !== 'person') continue;
            const pid = Number(row.personId);
            const iso = String(row.date);
            if (!iso) continue;
            const m = new Date(iso + 'T00:00:00Z').getUTCMonth();

            if (!checkUe50InMonth(pid, m, ue50Input, personnel)) continue;

            const t = String(row.type || '');
            if (!reSlot.test(t)) continue;

            // NEF Assistenz zählt doppelt bei 24h-Besetzung
            const nefMatch = t.match(/^nef(\d+)?_assist$/);
            if (nefMatch) {
                const mode = getNefMode(nefMatch[1]);
                if (mode === 'tag') sums[m] += 1;
                else sums[m] += 2; // 24h
            } else {
                sums[m] += 1;
            }
        } catch { }
    }
    return sums;
}

export function computeWeightedPresence(
    year: number,
    roster: any[],
    personnel: { id: number; fahrzeugfuehrerHLFB?: boolean | number; ue50Monthly?: boolean[]; lpalMonthly?: boolean[]; taucherMonthly?: boolean[]; rettungsdienstMonthly?: boolean[]; deptActiveMonthly?: boolean[]; birthDate?: string | null }[],
    ue50Input: Set<number> | ((personId: number, monthIndex: number) => boolean) | Record<number, boolean[]>,
    auswertungByType: Record<string, string>,
    hlfbPeriodsByPerson?: Record<number, Array<{ startYM: string; endYM?: string }>>,
    hlfbFactor: number = 0.75,
    autoUe50Enabled: boolean = true
) {
    const countsByPerson: Record<number, number[]> = {};
    const ensure = (pid: number) => (countsByPerson[pid] ||= Array(12).fill(0));
    const personnelById: Record<number, any> = {};
    (personnel || []).forEach(p => { personnelById[p.id] = p; });

    for (const row of (roster || [])) {
        try {
            if (String(row.personType) !== 'person') continue;
            const pid = Number(row.personId);
            const iso = String(row.date);
            if (!iso) continue;
            const month = new Date(iso + 'T00:00:00Z').getUTCMonth();

            const code = String(row.value || '').trim();
            if (checkUe50InMonth(pid, month, ue50Input, personnel)) continue; // Ü50 in diesem Monat ausschließen

            const p = personnelById[pid];
            // Sobald das Jahr beginnt: Tage ab dem 50. Geburtstag werden taggenau nicht mehr
            // in die Schichtberechnung einbezogen (falls Feature aktiv und in diesem Monat noch kein Ü50-Status aktiv ist)
            if (autoUe50Enabled && p?.birthDate && isTurnedFiftyOnDate(p.birthDate, iso)) {
                continue;
            }
            if (!code) continue;
            if ((auswertungByType[code] || 'off') === 'off') continue;
            ensure(pid)[month] += 1;
        } catch { }
    }

    return (personnel || []).map(p => {
        const rawCounts = countsByPerson[p.id] || Array(12).fill(0);

        // Determine HLF-B status per month
        const hlfbStatus = Array(12).fill(false);

        // 1. Check periods if available
        const periods = hlfbPeriodsByPerson?.[p.id];
        if (periods && periods.length > 0) {
            for (let m = 0; m < 12; m++) {
                const ym = `${year}-${String(m + 1).padStart(2, '0')}`;
                hlfbStatus[m] = periods.some(per => per.startYM <= ym && (!per.endYM || per.endYM >= ym));
            }
        } else if ((p as any).hlfbMonthly && Array.isArray((p as any).hlfbMonthly)) {
            for (let m = 0; m < 12; m++) {
                hlfbStatus[m] = !!(p as any).hlfbMonthly[m];
            }
        } else {
            // 2. Fallback to static flag
            if (p.fahrzeugfuehrerHLFB) {
                hlfbStatus.fill(true);
            }
        }

        const weightedCounts = rawCounts.map((v, i) => {
            const rd = (p as any).rettungsdienstMonthly;
            const dept = (p as any).deptActiveMonthly;
            if (rd && !rd[i]) return 0;
            if (dept && !dept[i]) return 0;

            return hlfbStatus[i] ? Math.round(v * hlfbFactor) : v;
        });
        return { id: p.id, counts: weightedCounts, hlfbStatus };
    });
}


export interface ShiftTransfer {
    id: number;
    from_person_id: number;
    to_person_id: number;
    shift_count: number;
    position_type: string;
    month: string; // YYYY-MM
    reason?: string;
}

export interface CalculationDetailMonth {
    month: number;
    required: number;
    totalWeight: number;
    personWeight: number;
    exact: number;
    floor: number;
    bonus: number;
    final: number;
}

export interface CalculationResultDetails {
    deptShifts: number[];
    itwShifts: number[];
    positions: number[];
    azubiShifts: number[];
    ue50Shifts: number[];
    positionsAdj: number[];
    presence: Array<{ id: number; counts: number[]; hlfbStatus?: boolean[] }>;
    targetsById: Record<number, number[]>;
    detailsById: Record<number, CalculationDetailMonth[]>;
}

export function calculateTargetsWithDetails(
    year: number,
    roster: any[], // Flattened roster array or similar structure
    personnel: { id: number; fahrzeugfuehrerHLFB?: boolean | number; ue50Monthly?: boolean[]; lpalMonthly?: boolean[]; taucherMonthly?: boolean[]; rettungsdienstMonthly?: boolean[]; deptActiveMonthly?: boolean[] }[],
    azubis: { id: number }[],
    ue50Input: Set<number> | ((personId: number, monthIndex: number) => boolean) | Record<number, boolean[]>,
    auswertungByType: Record<string, string>,
    vehicles: { rtw: { id: number }[]; nef: { id: number; occupancyMode?: '24h' | 'tag' }[] },
    activations: { rtwActs: Record<number, boolean[]>; nefActs: Record<number, boolean[]> },
    department: number,
    deptPatternSeqs: { startDate: string; pattern: string[] }[],
    hlfbPeriodsByPerson?: Record<number, Array<{ startYM: string; endYM?: string }>>,
    shiftTransfers: ShiftTransfer[] = [], // Optional for backward compatibility
    vehiclePeriods?: { rtwPeriods: Record<number, any[]>; nefPeriods: Record<number, any[]> },
    hlfbFactor: number = 0.75,
    autoUe50Enabled: boolean = true
): CalculationResultDetails {
    // 1. Dept Shifts
    const deptShifts = computeDeptShiftsPerMonth(year, department, deptPatternSeqs);

    // 2. ITW Shifts
    const itwShifts = computeItwShiftsPerMonth(roster, auswertungByType, personnel);

    // 3. Positions Total
    const positions = computePositionsPerMonth(year, deptShifts, itwShifts, vehicles, activations, vehiclePeriods);

    // 4. Deductions (Azubi Maschinist + Ü50)
    const azubiShifts = computeAzubiMaschinistShifts(roster, azubis);
    const ue50Shifts = computeUe50Shifts(roster, ue50Input, vehicles.nef, personnel);

    const positionsAdj = positions.map((p, i) => Math.max(0, p - azubiShifts[i] - ue50Shifts[i]));

    // 5. Weighted Presence
    const presence = computeWeightedPresence(year, roster, personnel, ue50Input, auswertungByType, hlfbPeriodsByPerson, hlfbFactor, autoUe50Enabled);

    // 6. Hamilton Allocation
    const targetsById: Record<number, number[]> = {};
    const detailsById: Record<number, CalculationDetailMonth[]> = {};
    const ensureTargetRow = (personId: number) => {
        if (!Number.isFinite(personId)) return;
        if (!targetsById[personId]) targetsById[personId] = Array(12).fill(0);
        if (!detailsById[personId]) detailsById[personId] = [];
    };
    personnel.forEach(p => ensureTargetRow(p.id));
    // Schichtübernahmen können Personen betreffen, die (noch) nicht in der gefilterten personnel-Liste stehen
    for (const t of shiftTransfers) {
        if (t.to_person_id) ensureTargetRow(Number(t.to_person_id));
        if (t.from_person_id) ensureTargetRow(Number(t.from_person_id));
    }

    // Gruppierung der Übernahmen pro Monat für Hamilton-Integration
    const transfersByMonth: Record<number, ShiftTransfer[]> = {};
    for (const t of shiftTransfers) {
        if (!t.to_person_id || !t.month) continue;
        const [tYear, tMonth] = t.month.split('-').map(Number);
        if (tYear !== year) continue;
        const mIdx = tMonth - 1;
        if (mIdx < 0 || mIdx > 11) continue;
        (transfersByMonth[mIdx] ||= []).push(t);
    }

    const allPersonIds = Object.keys(targetsById).map(Number);

    for (let m = 0; m < 12; m++) {
        const required = positionsAdj[m];
        if (required <= 0) {
            allPersonIds.forEach(pid => {
                ensureTargetRow(pid);
                targetsById[pid][m] = 0;
                detailsById[pid].push({
                    month: m,
                    required: 0,
                    totalWeight: 0,
                    personWeight: 0,
                    exact: 0,
                    floor: 0,
                    bonus: 0,
                    final: 0
                });
            });
            continue;
        }

        const weights = presence.map(p => ({ id: p.id, w: p.counts[m] }));
        const active = weights.filter(x => x.w > 0);
        const totalW = active.reduce((a, b) => a + b.w, 0);

        if (totalW <= 0) {
            allPersonIds.forEach(pid => {
                ensureTargetRow(pid);
                targetsById[pid][m] = 0;
                detailsById[pid].push({
                    month: m,
                    required,
                    totalWeight: 0,
                    personWeight: 0,
                    exact: 0,
                    floor: 0,
                    bonus: 0,
                    final: 0
                });
            });
            continue;
        }

        // Basis-Berechnung der exakten Anteile
        const parts: Record<number, number> = {};
        for (const a of active) {
            parts[a.id] = (required * a.w) / totalW;
        }

        // Integration von Schichtübernahmen auf Exakt-Ebene
        const monthTransfers = transfersByMonth[m];
        const transfersByPerson: Record<number, number> = {};
        if (monthTransfers && monthTransfers.length > 0) {
            let totalTransferred = 0;
            const excludedIds = new Set<number>();

            for (const t of monthTransfers) {
                totalTransferred += t.shift_count;
                if (t.from_person_id) excludedIds.add(t.from_person_id);
                excludedIds.add(t.to_person_id);

                // Empfänger erhält die Schichten direkt
                parts[t.to_person_id] = (parts[t.to_person_id] || 0) + t.shift_count;
                transfersByPerson[t.to_person_id] = (transfersByPerson[t.to_person_id] || 0) + t.shift_count;
            }

            // Pool für die Reduzierung (alle Aktiven außer Geber und Empfänger)
            const pool = active.filter(a => !excludedIds.has(a.id));
            const poolWeight = pool.reduce((sum, a) => sum + a.w, 0);

            if (poolWeight > 0 && totalTransferred > 0) {
                for (const p of pool) {
                    const reduction = (totalTransferred * p.w) / poolWeight;
                    parts[p.id] = Math.max(0, (parts[p.id] || 0) - reduction);
                }
            }
        }

        // Hamilton-Rundung auf Basis der (ggf. durch Übernahmen modifizierten) exakten Anteile
        const targetIds = Object.keys(parts).map(Number);
        const floors = targetIds.map(pid => {
            const exact = parts[pid] || 0;
            const pPresence = presence.find(p => p.id === pid);
            return {
                id: pid,
                v: Math.floor(exact),
                frac: exact - Math.floor(exact),
                exact,
                w: pPresence?.counts[m] || 0
            };
        });

        let assigned = floors.reduce((s, f) => s + f.v, 0);
        let rest = required - assigned;

        // Falls die Summe durch Rundung nicht stimmt, Reste verteilen
        floors.sort((a, b) => b.frac - a.frac);
        const bonuses: Record<number, number> = {};
        for (let i = 0; i < floors.length && rest > 0; i++, rest--) {
            floors[i].v += 1;
            bonuses[floors[i].id] = 1;
        }

        const processedIds = new Set<number>();
        for (const f of floors) {
            ensureTargetRow(f.id);
            targetsById[f.id][m] = f.v;
            processedIds.add(f.id);
            detailsById[f.id].push({
                month: m,
                required,
                totalWeight: totalW,
                personWeight: f.w,
                exact: f.exact,
                floor: Math.floor(f.exact),
                bonus: bonuses[f.id] || 0,
                final: f.v
            });
        }

        allPersonIds.forEach(pid => {
            if (!processedIds.has(pid)) {
                ensureTargetRow(pid);
                targetsById[pid][m] = 0;
                detailsById[pid].push({
                    month: m,
                    required,
                    totalWeight: totalW,
                    personWeight: 0,
                    exact: parts[pid] || 0,
                    floor: 0,
                    bonus: 0,
                    final: 0
                });
            }
        });
    }

    return {
        deptShifts,
        itwShifts,
        positions,
        azubiShifts,
        ue50Shifts,
        positionsAdj,
        presence,
        targetsById,
        detailsById
    };
}

export function calculateTargets(
    year: number,
    roster: any[], // Flattened roster array or similar structure
    personnel: { id: number; fahrzeugfuehrerHLFB?: boolean | number; ue50Monthly?: boolean[]; lpalMonthly?: boolean[]; taucherMonthly?: boolean[]; rettungsdienstMonthly?: boolean[]; deptActiveMonthly?: boolean[] }[],
    azubis: { id: number }[],
    ue50Input: Set<number> | ((personId: number, monthIndex: number) => boolean) | Record<number, boolean[]>,
    auswertungByType: Record<string, string>,
    vehicles: { rtw: { id: number }[]; nef: { id: number; occupancyMode?: '24h' | 'tag' }[] },
    activations: { rtwActs: Record<number, boolean[]>; nefActs: Record<number, boolean[]> },
    department: number,
    deptPatternSeqs: { startDate: string; pattern: string[] }[],
    hlfbPeriodsByPerson?: Record<number, Array<{ startYM: string; endYM?: string }>>,
    shiftTransfers: ShiftTransfer[] = [], // Optional for backward compatibility
    vehiclePeriods?: { rtwPeriods: Record<number, any[]>; nefPeriods: Record<number, any[]> },
    hlfbFactor: number = 0.75,
    autoUe50Enabled: boolean = true
): Record<number, number[]> {
    return calculateTargetsWithDetails(
        year,
        roster,
        personnel,
        azubis,
        ue50Input,
        auswertungByType,
        vehicles,
        activations,
        department,
        deptPatternSeqs,
        hlfbPeriodsByPerson,
        shiftTransfers,
        vehiclePeriods,
        hlfbFactor,
        autoUe50Enabled
    ).targetsById;
}

export function computeAssignedShiftsPerPerson(
    year: number,
    roster: any[],
    personnel: { id: number }[],
    department: number,
    deptPatternSeqs: { startDate: string; pattern: string[] }[],
    nefVehicles?: { id: number; occupancyMode?: '24h' | 'tag' }[]
): Record<number, number[]> {
    const assignedById: Record<number, number[]> = {};
    (personnel || []).forEach(p => { assignedById[p.id] = Array(12).fill(0); });

    const getNefWeight = (t: string) => {
        const nefMatch = t.match(/^nef(\d+)?_assist$/);
        if (nefMatch) {
            const idx = nefMatch[1] ? Math.max(0, Number(nefMatch[1]) - 1) : 0;
            const mode = nefVehicles?.[idx]?.occupancyMode || '24h';
            return mode === 'tag' ? 1 : 2;
        }
        return 1;
    };

    for (let m = 0; m < 12; m++) {
        const daysInMonth = new Date(year, m + 1, 0).getDate();
        const deptDays = new Set<string>();

        for (let d = 1; d <= daysInMonth; d++) {
            const iso = new Date(Date.UTC(year, m, d)).toISOString().slice(0, 10);
            const sortedSeqs = [...(deptPatternSeqs || [])].sort((a, b) => a.startDate.localeCompare(b.startDate));
            let active = sortedSeqs[0];
            for (const s of sortedSeqs) { if (s.startDate <= iso) active = s; else break; }
            const start = new Date((active?.startDate || '1970-01-01') + 'T00:00:00Z');
            const cur = new Date(iso + 'T00:00:00Z');
            const diffDays = Math.floor((cur.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
            const pat = active?.pattern || [];
            const depDay = pat.length ? pat[((diffDays % 21) + 21) % 21] : '';
            if (depDay && String(department) === depDay) deptDays.add(iso);
        }

        for (const row of (roster || [])) {
            try {
                if (String(row.personType) !== 'person') continue;
                const pid = Number(row.personId);
                if (!assignedById[pid]) continue;

                const iso = String(row.date);
                if (!iso) continue;
                const rowMonth = new Date(iso + 'T00:00:00Z').getUTCMonth();
                if (rowMonth !== m) continue;

                const t = String(row.type || '');
                if (deptDays.has(iso)) {
                    if (/^rtw\d+_(tag|nacht)_(1|2)$/.test(t)) {
                        assignedById[pid][m] += 1;
                    } else if (/^nef(\d+)?_assist$/.test(t)) {
                        assignedById[pid][m] += getNefWeight(t);
                    }
                }
                if (t.startsWith('itw_row_')) {
                    assignedById[pid][m] += 1;
                }
            } catch { }
        }
    }

    return assignedById;
}

export interface OldRtwShiftProgress {
    initialTag: number;
    initialNacht: number;
    initialTotal: number;
    completedTag: number;
    completedNacht: number;
    completedTotal: number;
    remainingTag: number;
    remainingNacht: number;
    remainingTotal: number;
    addedToSoll: number;
}

export function calcOldRtwShiftProgress(
    person: {
        id?: number;
        old_rtw_shifts?: number;
        oldRtwShifts?: number;
        old_rtw_shifts_tag?: number;
        oldRtwShiftsTag?: number;
        old_rtw_shifts_nacht?: number;
        oldRtwShiftsNacht?: number;
    },
    baseYearSoll: number,
    chronologicalDrivenShifts: Array<{ date: string; isTag: boolean; isNacht: boolean }>,
    carryoverShifts: number = 0
): OldRtwShiftProgress {
    let initialTotal = Number(person.old_rtw_shifts ?? person.oldRtwShifts) || 0;
    let initialTag = Number(person.old_rtw_shifts_tag ?? person.oldRtwShiftsTag) || 0;
    let initialNacht = Number(person.old_rtw_shifts_nacht ?? person.oldRtwShiftsNacht) || 0;

    // Tag/Nacht ist der jeweilige Überhang: es geht nur Tag oder Nacht bzw. ausgeglichen (= 0)
    const oldDiff = initialTag - initialNacht;
    initialTag = oldDiff > 0 ? oldDiff : 0;
    initialNacht = oldDiff < 0 ? Math.abs(oldDiff) : 0;

    // Gesamtzahl Altschichten und Tag/Nacht-Überhang sind unabhängig voneinander.
    if (initialTotal === 0 && initialTag <= 0 && initialNacht <= 0) {
        return {
            initialTag: 0,
            initialNacht: 0,
            initialTotal: 0,
            completedTag: 0,
            completedNacht: 0,
            completedTotal: 0,
            remainingTag: 0,
            remainingNacht: 0,
            remainingTotal: 0,
            addedToSoll: 0
        };
    }

    const isCredit = initialTotal < 0;
    const totalDriven = chronologicalDrivenShifts.length;
    const effectiveBaseSoll = Math.max(0, baseYearSoll - carryoverShifts);
    let completedTotal = isCredit ? initialTotal : Math.min(initialTotal, Math.max(0, carryoverShifts - baseYearSoll));
    let completedTag = 0;
    let completedNacht = 0;

    if (!isCredit && totalDriven <= effectiveBaseSoll && completedTotal === 0) {
        return {
            initialTag,
            initialNacht,
            initialTotal,
            completedTag: 0,
            completedNacht: 0,
            completedTotal: 0,
            remainingTag: initialTag,
            remainingNacht: initialNacht,
            remainingTotal: initialTotal,
            addedToSoll: 0
        };
    }

    // Die ersten effectiveBaseSoll Schichten decken das reguläre Jahressoll (inkl. Vorjahresübertrag) ab.
    // Jede darüber hinaus gefahrene Schicht zählt für den Abbau der Altschichten (Gesamtzahl und/oder Überhang).
    for (let i = effectiveBaseSoll; i < totalDriven; i++) {
        const s = chronologicalDrivenShifts[i];
        let wasRelevant = false;

        if (completedTotal < initialTotal) {
            completedTotal++;
            wasRelevant = true;
        }

        // Wenn ein Tag-Überhang offen ist und eine Tagschicht gefahren wird
        if (s.isTag && completedTag < initialTag) {
            completedTag++;
            wasRelevant = true;
        }
        // Wenn ein Nacht-Überhang offen ist und eine Nachtschicht gefahren wird
        else if (s.isNacht && completedNacht < initialNacht) {
            completedNacht++;
            wasRelevant = true;
        }

        // Wenn sowohl Gesamt-Altschichten als auch Überhänge abgebaut sind, Abbruch
        if (completedTotal >= initialTotal && completedTag >= initialTag && completedNacht >= initialNacht) {
            break;
        }
    }

    const remainingTag = Math.max(0, initialTag - completedTag);
    const remainingNacht = Math.max(0, initialNacht - completedNacht);
    const remainingTotal = isCredit ? 0 : Math.max(0, initialTotal - completedTotal);

    return {
        initialTag,
        initialNacht,
        initialTotal,
        completedTag,
        completedNacht,
        completedTotal,
        remainingTag,
        remainingNacht,
        remainingTotal,
        addedToSoll: completedTotal
    };
}

export interface MonthlyOldRtwShiftProgress extends OldRtwShiftProgress {
    completedByMonth: number[];
}

/**
 * Berechnet den Anteil für ein bestimmtes Jahr bei Aufteilung über mehrere Jahre.
 * Beispiel: 10 Schichten auf 3 Jahre -> Jahr 0: 4, Jahr 1: 3, Jahr 2: 3.
 */
export function getOldRtwAnnualShare(total: number, years: number, yearIndex: number): number {
    const rounded = Math.round(Number(total) || 0);
    const sign = rounded < 0 ? -1 : 1;
    const t = Math.abs(rounded);
    const y = Math.max(1, Math.round(Number(years) || 1));
    if (t <= 0) return 0;
    if (y === 1) return yearIndex === 0 ? rounded : 0;
    if (yearIndex < 0 || yearIndex >= y) return 0;
    const base = Math.floor(t / y);
    const rem = t % y;
    const share = sign * (base + (yearIndex < rem ? 1 : 0));
    return share === 0 ? 0 : share;
}

/**
 * Ermittelt die für ein Planungsjahr fälligen Start-Altschichten einer Person
 * unter Berücksichtigung von Aufteilungsdauer (old_rtw_years) und Startjahr.
 */
export function resolveOldRtwShareForYear(
    person: {
        old_rtw_shifts?: number;
        oldRtwShifts?: number;
        old_rtw_shifts_tag?: number;
        oldRtwShiftsTag?: number;
        old_rtw_shifts_nacht?: number;
        oldRtwShiftsNacht?: number;
        old_rtw_years?: number;
        oldRtwYears?: number;
        old_rtw_start_year?: number | null;
        oldRtwStartYear?: number | null;
    },
    year: number,
    fallbackStartYear: number,
    defaultYears: number = 1
): { total: number; tag: number; nacht: number; years: number; startYear: number; yearIndex: number } {
    const rawTotal = Number(person.old_rtw_shifts ?? person.oldRtwShifts) || 0;
    const rawTag = Number(person.old_rtw_shifts_tag ?? person.oldRtwShiftsTag) || 0;
    const rawNacht = Number(person.old_rtw_shifts_nacht ?? person.oldRtwShiftsNacht) || 0;
    const oldDiff = rawTag - rawNacht;
    const netTag = oldDiff > 0 ? oldDiff : 0;
    const netNacht = oldDiff < 0 ? Math.abs(oldDiff) : 0;

    const rawPersonYears = person.old_rtw_years ?? person.oldRtwYears;
    const rawPersonStart = person.old_rtw_start_year ?? person.oldRtwStartYear;
    // Wenn keine individuelle Dauer gesetzt wurde (null/undefined, oder Default 1 ohne Startjahr), gilt der Abteilungs-Standard
    const hasCustomYears = rawPersonYears != null && !(Number(rawPersonYears) === 1 && rawPersonStart == null);
    const years = Math.max(1, Number(hasCustomYears ? rawPersonYears : defaultYears) || 1);
    const startYear = Number(rawPersonStart ?? fallbackStartYear) || fallbackStartYear;
    const yearIndex = year - startYear;

    return {
        total: getOldRtwAnnualShare(rawTotal, years, yearIndex),
        tag: getOldRtwAnnualShare(netTag, years, yearIndex),
        nacht: getOldRtwAnnualShare(netNacht, years, yearIndex),
        years,
        startYear,
        yearIndex
    };
}

/**
 * Berechnet den monatlichen Abbau von Altschichten (wenn Ist > Soll) sowie den aktuellen Gesamtstand.
 */
export function calcMonthlyOldRtwShiftProgress(
    person: {
        id?: number;
        old_rtw_shifts?: number;
        oldRtwShifts?: number;
        old_rtw_shifts_tag?: number;
        oldRtwShiftsTag?: number;
        old_rtw_shifts_nacht?: number;
        oldRtwShiftsNacht?: number;
    },
    monthlySoll: number[],
    monthlyIst: number[],
    chronologicalDrivenShifts: Array<{ date: string; isTag: boolean; isNacht: boolean }>,
    carryoverShifts: number = 0,
    upToMonth: number = 11
): MonthlyOldRtwShiftProgress {
    const initialTotal = Number(person.old_rtw_shifts ?? person.oldRtwShifts) || 0;
    let initialTag = Number(person.old_rtw_shifts_tag ?? person.oldRtwShiftsTag) || 0;
    let initialNacht = Number(person.old_rtw_shifts_nacht ?? person.oldRtwShiftsNacht) || 0;

    const oldDiff = initialTag - initialNacht;
    initialTag = oldDiff > 0 ? oldDiff : 0;
    initialNacht = oldDiff < 0 ? Math.abs(oldDiff) : 0;

    const completedByMonth = Array(12).fill(0);

    if (initialTotal === 0 && initialTag <= 0 && initialNacht <= 0) {
        return {
            initialTag: 0,
            initialNacht: 0,
            initialTotal: 0,
            completedTag: 0,
            completedNacht: 0,
            completedTotal: 0,
            remainingTag: 0,
            remainingNacht: 0,
            remainingTotal: 0,
            addedToSoll: 0,
            completedByMonth
        };
    }

    const isCredit = initialTotal < 0;
    let runningSurplus = carryoverShifts;
    const surplusByMonth: number[] = Array(12).fill(runningSurplus);
    const activeMonths: boolean[] = Array(12).fill(false);

    for (let m = 0; m < 12; m++) {
        const sollM = Number(monthlySoll[m]) || 0;
        const istM = Number(monthlyIst[m]) || 0;
        if (m <= upToMonth || istM > 0) {
            activeMonths[m] = true;
            runningSurplus += (istM - sollM);
        }
        surplusByMonth[m] = runningSurplus;
    }

    const completedTotal = isCredit ? initialTotal : Math.min(initialTotal, Math.max(0, runningSurplus));

    if (!isCredit) {
        let creditedSoFar = Math.min(completedTotal, Math.max(0, carryoverShifts));
        for (let m = 0; m < 12; m++) {
            if (!activeMonths[m]) continue;
            const targetByM = Math.min(completedTotal, Math.max(creditedSoFar, surplusByMonth[m]));
            const delta = targetByM - creditedSoFar;
            if (delta > 0) {
                completedByMonth[m] = delta;
                creditedSoFar = targetByM;
            }
            if (creditedSoFar >= completedTotal) break;
        }
    }

    let completedTag = 0;
    let completedNacht = 0;
    if (initialTag > 0 || initialNacht > 0) {
        const monthCounts = Array(12).fill(0);
        for (const s of chronologicalDrivenShifts) {
            const m = Number(s.date.slice(5, 7)) - 1;
            if (m >= 0 && m < 12 && completedByMonth[m] > 0 && monthCounts[m] < completedByMonth[m]) {
                if (s.isTag && completedTag < initialTag) {
                    completedTag++;
                    monthCounts[m]++;
                } else if (s.isNacht && completedNacht < initialNacht) {
                    completedNacht++;
                    monthCounts[m]++;
                }
            }
        }
        if (completedTag < initialTag || completedNacht < initialNacht) {
            const totalSollActive = monthlySoll.reduce((acc, s, m) => acc + (activeMonths[m] ? (Number(s) || 0) : 0), 0);
            const effectiveBase = Math.max(0, totalSollActive - carryoverShifts);
            for (let i = effectiveBase; i < chronologicalDrivenShifts.length; i++) {
                const s = chronologicalDrivenShifts[i];
                if (s.isTag && completedTag < initialTag) completedTag++;
                else if (s.isNacht && completedNacht < initialNacht) completedNacht++;
                if (completedTag >= initialTag && completedNacht >= initialNacht) break;
            }
        }
    }

    return {
        initialTag,
        initialNacht,
        initialTotal,
        completedTag,
        completedNacht,
        completedTotal,
        remainingTag: Math.max(0, initialTag - completedTag),
        remainingNacht: Math.max(0, initialNacht - completedNacht),
        remainingTotal: isCredit ? 0 : Math.max(0, initialTotal - completedTotal),
        addedToSoll: completedTotal,
        completedByMonth
    };
}

/**
 * Konvertiert die verschachtelte Roster-Map (wie in MonthTabs/EinteilungPage)
 * in die flache DB-Zeilenstruktur (wie in ValuesPage), sodass Gast- und
 * Ärzte-Einträge (g_*, d_*) niemals fälschlich als Azubi gezählt werden.
 */
export function flattenRosterForCalculation(
    roster?: Record<string, Record<string, { value?: string; type?: string }>>,
    localRoster?: Record<string, Record<string, { value?: string; type?: string }>>
): Array<{ date: string; personId: number; personType: 'person' | 'azubi' | 'guest' | 'doctor'; type?: string; value?: string }> {
    const flattened: Array<{ date: string; personId: number; personType: 'person' | 'azubi' | 'guest' | 'doctor'; type?: string; value?: string }> = [];
    const mergedKeys = Array.from(new Set([...Object.keys(roster || {}), ...Object.keys(localRoster || {})]));
    for (const key of mergedKeys) {
        let pType: 'person' | 'azubi' | 'guest' | 'doctor';
        if (key.startsWith('p_')) pType = 'person';
        else if (key.startsWith('a_')) pType = 'azubi';
        else if (key.startsWith('g_')) pType = 'guest';
        else if (key.startsWith('d_')) pType = 'doctor';
        else continue;
        const pid = Number(key.replace(/^[pagd]_/, ''));
        const rowMap = { ...(roster?.[key] || {}), ...(localRoster?.[key] || {}) };
        for (const [date, cell] of Object.entries(rowMap)) {
            if (cell) {
                flattened.push({
                    date,
                    personId: pid,
                    personType: pType,
                    type: cell.type,
                    value: cell.value
                });
            }
        }
    }
    return flattened;
}

