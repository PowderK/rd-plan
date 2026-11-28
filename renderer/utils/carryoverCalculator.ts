import { buildVehicleActivationMap, calculateTargets, calcOldRtwShiftProgress, OldRtwShiftProgress } from './calculation';
import { departmentNameToId } from '../components/MonthTabs';

export interface CarryoverCandidate {
    personId: number;
    personName: string;
    prevSoll: number;
    prevIst: number;
    prevCarryover: number;
    effectiveSoll: number;
    finalRest: number; // prevIst - effectiveSoll + prevCarryover
    remainingOldTag: number;
    remainingOldNacht: number;
    remainingOldTotal: number;
}

export async function calculateYearEndCarryovers(
    prevYear: number,
    departmentName: string
): Promise<CarryoverCandidate[]> {
    const api = (window as any).api;
    if (!api) return [];

    const deptId = departmentNameToId(departmentName);

    // 1. Lade Personal für die Abteilung
    const rawPersonnel = await api.getPersonnelList?.(true, undefined, departmentName) || [];
    const personnel = (Array.isArray(rawPersonnel) ? rawPersonnel : []).filter((p: any) => {
        return p && p.active !== false && p.active !== 0;
    });
    if (personnel.length === 0) return [];

    // 2. Lade Dienstplan des Vorjahres
    const dutyRosterEntries = await api.getDutyRoster?.(prevYear, departmentName) || [];

    // 3. Flatten Roster für Hamilton-Berechnung
    const flattenedRoster: any[] = [];
    const cellMap: Record<string, Record<string, { value: string; type: string }>> = {};

    (dutyRosterEntries || []).forEach((row: any) => {
        if (!row || !row.date) return;
        const iso = String(row.date);
        const pid = Number(row.personId);
        const pType = String(row.personType || 'person');
        const key = pType === 'person' ? `p_${pid}` : `a_${pid}`;
        const val = row.value || '';
        const typ = String(row.type || '');
        flattenedRoster.push({
            date: iso,
            personId: pid,
            personType: pType,
            value: val,
            type: typ
        });
        if (!cellMap[key]) cellMap[key] = {};
        cellMap[key][iso] = { value: val, type: typ };
    });

    // 4. Lade Azubis
    const azubis = await api.getAzubiList?.(true, departmentName) || [];

    // 5. Lade Schichtarten & Auswertungen
    const shiftTypes = await api.getShiftTypes?.() || [];
    const auswertungByType: Record<string, string> = {};
    for (const st of shiftTypes || []) {
        try {
            const m = await api.getSetting?.(`auswertung_${st.code}`);
            auswertungByType[st.code] = m || 'off';
        } catch { }
    }

    // 6. Lade Fahrzeuge, Perioden & Aktivierungen
    const rtwVehicles = await api.getRtwVehicles?.(prevYear) || [];
    const nefVehicles = await api.getNefVehicles?.(prevYear) || [];
    const rtwActs = buildVehicleActivationMap(await api.getRtwVehicleActivations?.(prevYear));
    const nefActs = buildVehicleActivationMap(await api.getNefVehicleActivations?.(prevYear));

    const rtwP = await api.getAllRtwVehiclePeriods?.() || [];
    const nefP = await api.getAllNefVehiclePeriods?.() || [];
    const rtwPeriods: Record<number, any[]> = {};
    (rtwP || []).forEach((p: any) => {
        if (!rtwPeriods[p.vehicleId]) rtwPeriods[p.vehicleId] = [];
        rtwPeriods[p.vehicleId].push(p);
    });
    const nefPeriods: Record<number, any[]> = {};
    (nefP || []).forEach((p: any) => {
        if (!nefPeriods[p.vehicleId]) nefPeriods[p.vehicleId] = [];
        nefPeriods[p.vehicleId].push(p);
    });

    // 7. Abteilungsmuster
    const norm = (arr: string[], len = 21) => (arr || []).slice(0, len).concat(Array(len).fill('')).slice(0, len);
    const rawDeptPatterns = await api.getDeptPatterns?.() || [];
    const deptPatternSeqs = (rawDeptPatterns || []).map((s: any) => ({
        startDate: String(s.startDate),
        pattern: norm(String(s.pattern).split(',').map((x: string) => x.trim()), 21)
    })).sort((a: any, b: any) => a.startDate.localeCompare(b.startDate));

    // 8. Schichtübernahmen
    const shiftTransfers = await api.getShiftTransfers?.() || [];

    // 9. Feature Settings
    const featAutoUe50 = await api.getSetting?.(`feature_auto_ue50_${departmentName}`);
    const autoUe50 = featAutoUe50 === 'true' || featAutoUe50 === true || featAutoUe50 === '1';
    const hlfbPercVal = await api.getSetting?.('hlfb_percentage');
    const hlfbFactor = (Number(hlfbPercVal) || 75) / 100;

    const featOldRtwCalcVal = await api.getSetting?.(`feature_old_rtw_calc_${departmentName}`);
    const featureOldRtwCalc = featOldRtwCalcVal === 'true' || featOldRtwCalcVal === true;

    // 10. Vorjahres-Überträge laden
    const prevCarryoverList = await api.getYearCarryovers?.(prevYear) || [];
    const prevCarryoversMap: Record<number, number> = {};
    (prevCarryoverList || []).forEach((c: any) => {
        prevCarryoversMap[Number(c.person_id)] = Number(c.carryover_shifts) || 0;
    });

    // 11. Hamilton Soll berechnen
    const targetsByPersonId = calculateTargets(
        prevYear,
        flattenedRoster,
        personnel,
        azubis,
        {}, // ue50MonthlyMap fallback
        auswertungByType,
        {
            rtw: rtwVehicles,
            nef: nefVehicles.map((n: any) => ({ ...n, occupancyMode: n.occupancy_mode }))
        },
        { rtwActs, nefActs },
        deptId,
        deptPatternSeqs,
        {},
        shiftTransfers,
        { rtwPeriods, nefPeriods },
        hlfbFactor,
        autoUe50
    );

    // 12. Helper für NEF Gewichtung
    const getNefWeight = (slot: string): number => {
        const match = String(slot || '').match(/^nef(\d+)?_assist$/);
        if (!match) return 0;
        const idx = match[1] ? Math.max(0, Number(match[1]) - 1) : 0;
        const mode = nefVehicles[idx]?.occupancy_mode || '24h';
        return mode === 'tag' ? 1 : 2;
    };

    // 13. Zähle gefahrene Schichten je Person im gesamten Vorjahr
    const results: CarryoverCandidate[] = [];

    for (const p of personnel) {
        const key = `p_${p.id}`;
        const baseYearSoll = (targetsByPersonId[p.id] || []).reduce((a: number, b: number) => a + b, 0);
        let sumDriven = 0;
        const personDrivenShifts: Array<{ date: string; isTag: boolean; isNacht: boolean }> = [];

        for (let mIdx = 0; mIdx < 12; mIdx++) {
            const dim = new Date(prevYear, mIdx + 1, 0).getDate();

            // Bestimme Abteilungstage in diesem Monat
            const deptDays: string[] = [];
            for (let d = 1; d <= dim; d++) {
                const iso = new Date(Date.UTC(prevYear, mIdx, d)).toISOString().slice(0, 10);
                let active = deptPatternSeqs[0];
                for (const s of deptPatternSeqs) { if (s.startDate <= iso) active = s; else break; }
                const start = new Date((active?.startDate || '1970-01-01') + 'T00:00:00Z');
                const cur = new Date(iso + 'T00:00:00Z');
                const diffDays = Math.floor((cur.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
                const pat = active?.pattern || [];
                const depDay = pat.length ? pat[((diffDays % 21) + 21) % 21] : '';
                if (depDay && String(deptId) === depDay) deptDays.push(iso);
            }

            // RTW / NEF an Abteilungstagen
            for (const iso of deptDays) {
                const cell = cellMap[key]?.[iso];
                const t = String(cell?.type || '');
                if (/^rtw\d+_(tag|nacht)_(1|2)$/.test(t)) {
                    sumDriven += 1;
                    personDrivenShifts.push({
                        date: iso,
                        isTag: t.includes('_tag_'),
                        isNacht: t.includes('_nacht_')
                    });
                } else if (/^nef(\d+)?_assist$/.test(t)) {
                    const w = getNefWeight(t);
                    sumDriven += w;
                    personDrivenShifts.push({
                        date: iso,
                        isTag: true,
                        isNacht: w === 2
                    });
                }
            }

            // ITW an allen Tagen
            for (let d = 1; d <= dim; d++) {
                const iso = new Date(Date.UTC(prevYear, mIdx, d)).toISOString().slice(0, 10);
                const cell = cellMap[key]?.[iso];
                const t = String(cell?.type || '');
                if (t.startsWith('itw_row_')) {
                    sumDriven += 1;
                    personDrivenShifts.push({ date: iso, isTag: true, isNacht: false });
                }
            }
        }

        personDrivenShifts.sort((a, b) => a.date.localeCompare(b.date));

        let oldRtwProgress: OldRtwShiftProgress | undefined = undefined;
        if (featureOldRtwCalc) {
            oldRtwProgress = calcOldRtwShiftProgress(p, baseYearSoll, personDrivenShifts);
        }

        const effectiveSoll = baseYearSoll + (oldRtwProgress?.addedToSoll || 0);
        const prevCarryover = prevCarryoversMap[p.id] || 0;
        const finalRest = sumDriven - effectiveSoll + prevCarryover;

        const remainingOldTag = oldRtwProgress ? oldRtwProgress.remainingTag : Number(p.old_rtw_shifts_tag || 0);
        const remainingOldNacht = oldRtwProgress ? oldRtwProgress.remainingNacht : Number(p.old_rtw_shifts_nacht || 0);
        const remainingOldTotal = remainingOldTag + remainingOldNacht;

        results.push({
            personId: p.id,
            personName: `${p.name}, ${p.vorname || ''}`.trim().replace(/,\s*$/, ''),
            prevSoll: baseYearSoll,
            prevIst: sumDriven,
            prevCarryover,
            effectiveSoll,
            finalRest,
            remainingOldTag,
            remainingOldNacht,
            remainingOldTotal
        });
    }

    return results;
}
