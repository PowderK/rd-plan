import { buildVehicleActivationMap, calculateTargets, calcOldRtwShiftProgress, OldRtwShiftProgress } from './calculation';
import { departmentNameToId } from '../components/MonthTabs';

export interface CarryoverCandidate {
    personId: number;
    personName: string;
    prevSoll: number;
    prevIst: number;
    prevIstTag: number;
    prevIstNacht: number;
    targetTag: number;
    targetNacht: number;
    prevCarryover: number;
    effectiveSoll: number;
    finalRest: number; // Gesamt-Übertrag
    finalRestTag: number; // Tag-Übertrag
    finalRestNacht: number; // Nacht-Übertrag
    prevWeekendShifts: number; // Im Vorjahr gefahrene WE-Schichten
    carryoverWeekend: number; // Akkumulierte WE-Schichten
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

    // 9. Feature & Weekend Settings
    const featAutoUe50 = await api.getSetting?.(`feature_auto_ue50_${departmentName}`);
    const autoUe50 = featAutoUe50 === 'true' || featAutoUe50 === true || featAutoUe50 === '1';
    const hlfbPercVal = await api.getSetting?.('hlfb_percentage');
    const hlfbFactor = (Number(hlfbPercVal) || 75) / 100;

    const featOldRtwCalcVal = await api.getSetting?.(`feature_old_rtw_calc_${departmentName}`);
    const featureOldRtwCalc = featOldRtwCalcVal === 'true' || featOldRtwCalcVal === true;

    const frDay = await api.getSetting?.('weekend_friday_day') === 'true';
    const frNight = await api.getSetting?.('weekend_friday_night') === 'true';
    const saDay = await api.getSetting?.('weekend_saturday_day') !== 'false';
    const saNight = await api.getSetting?.('weekend_saturday_night') !== 'false';
    const suDay = await api.getSetting?.('weekend_sunday_day') !== 'false';
    const suNight = await api.getSetting?.('weekend_sunday_night') !== 'false';
    const holDay = await api.getSetting?.('weekend_holiday_day') === 'true';
    const holNight = await api.getSetting?.('weekend_holiday_night') === 'true';
    const holidaysList = await api.getHolidaysForYear?.(prevYear) || [];
    const holidays = new Set<string>((holidaysList || []).map((h: any) => String(h.date)));

    // 10. Vorjahres-Überträge laden
    const prevCarryoverList = await api.getYearCarryovers?.(prevYear) || [];
    const prevCarryoversMap: Record<number, { shifts: number; tag: number; nacht: number; weekend: number }> = {};
    (prevCarryoverList || []).forEach((c: any) => {
        prevCarryoversMap[Number(c.person_id)] = {
            shifts: Number(c.carryover_shifts) || 0,
            tag: Number(c.carryover_tag) || 0,
            nacht: Number(c.carryover_nacht) || 0,
            weekend: Number(c.carryover_weekend) || 0
        };
    });

    // 11. Hamilton Soll berechnen
    const targetsByPersonId = calculateTargets(
        prevYear,
        flattenedRoster,
        personnel,
        azubis,
        {},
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

    // 13. Zähle gefahrene Schichten (Gesamt, Tag, Nacht, WE) je Person
    const results: CarryoverCandidate[] = [];

    for (const p of personnel) {
        const key = `p_${p.id}`;
        const baseYearSoll = (targetsByPersonId[p.id] || []).reduce((a: number, b: number) => a + b, 0);
        let sumDriven = 0;
        let tagCntY = 0;
        let nachtCntY = 0;
        let weekendCntY = 0;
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
                let isShift = false;
                let isTag = false;
                let isNacht = false;

                if (/^rtw\d+_(tag|nacht)_(1|2)$/.test(t)) {
                    sumDriven += 1;
                    isShift = true;
                    isTag = t.includes('_tag_');
                    isNacht = t.includes('_nacht_');
                    if (isTag) tagCntY += 1;
                    if (isNacht) nachtCntY += 1;
                } else if (/^nef(\d+)?_assist$/.test(t)) {
                    const w = getNefWeight(t);
                    sumDriven += w;
                    isShift = true;
                    isTag = true;
                    isNacht = w === 2;
                    tagCntY += 1;
                    if (isNacht) nachtCntY += 1;
                }

                if (isShift) {
                    personDrivenShifts.push({ date: iso, isTag, isNacht });

                    // Prüfe Wochenendschicht
                    const dow = new Date(iso).getDay();
                    let matchesWeekend = false;
                    if (holidays.has(iso)) {
                        if ((isTag && holDay) || (isNacht && holNight)) matchesWeekend = true;
                    }
                    if (!matchesWeekend) {
                        if (dow === 5) {
                            if ((isTag && frDay) || (isNacht && frNight)) matchesWeekend = true;
                        } else if (dow === 6) {
                            if ((isTag && saDay) || (isNacht && saNight)) matchesWeekend = true;
                        } else if (dow === 0) {
                            if ((isTag && suDay) || (isNacht && suNight)) matchesWeekend = true;
                        }
                    }
                    if (matchesWeekend) {
                        weekendCntY += 1;
                    }
                }
            }

            // ITW an allen Tagen
            for (let d = 1; d <= dim; d++) {
                const iso = new Date(Date.UTC(prevYear, mIdx, d)).toISOString().slice(0, 10);
                const cell = cellMap[key]?.[iso];
                const t = String(cell?.type || '');
                if (t.startsWith('itw_row_')) {
                    sumDriven += 1;
                    tagCntY += 1;
                    personDrivenShifts.push({ date: iso, isTag: true, isNacht: false });

                    const dow = new Date(iso).getDay();
                    let matchesWeekend = false;
                    if (holidays.has(iso)) {
                        if (holDay) matchesWeekend = true;
                    } else if (dow === 5 && frDay) {
                        matchesWeekend = true;
                    } else if (dow === 6 && saDay) {
                        matchesWeekend = true;
                    } else if (dow === 0 && suDay) {
                        matchesWeekend = true;
                    }
                    if (matchesWeekend) {
                        weekendCntY += 1;
                    }
                }
            }
        }

        personDrivenShifts.sort((a, b) => a.date.localeCompare(b.date));

        let oldRtwProgress: OldRtwShiftProgress | undefined = undefined;
        if (featureOldRtwCalc) {
            oldRtwProgress = calcOldRtwShiftProgress(p, baseYearSoll, personDrivenShifts);
        }

        const effectiveSoll = baseYearSoll + (oldRtwProgress?.addedToSoll || 0);
        const prevC = prevCarryoversMap[p.id] || { shifts: 0, tag: 0, nacht: 0, weekend: 0 };

        // Tag- und Nacht-Soll (RTW/NEF ist im Jahresmittel 50/50 verteilt)
        const targetTag = Math.round(effectiveSoll / 2);
        const targetNacht = effectiveSoll - targetTag;

        // Tag- und Nacht-Übertrag
        const finalRestTag = tagCntY - targetTag + prevC.tag;
        const finalRestNacht = nachtCntY - targetNacht + prevC.nacht;
        const finalRest = finalRestTag + finalRestNacht;

        // Akkumulierte WE-Schichten
        const carryoverWeekend = weekendCntY + prevC.weekend;

        const remainingOldTag = oldRtwProgress ? oldRtwProgress.remainingTag : Number(p.old_rtw_shifts_tag || 0);
        const remainingOldNacht = oldRtwProgress ? oldRtwProgress.remainingNacht : Number(p.old_rtw_shifts_nacht || 0);
        const remainingOldTotal = remainingOldTag + remainingOldNacht;

        results.push({
            personId: p.id,
            personName: `${p.name}, ${p.vorname || ''}`.trim().replace(/,\s*$/, ''),
            prevSoll: baseYearSoll,
            prevIst: sumDriven,
            prevIstTag: tagCntY,
            prevIstNacht: nachtCntY,
            targetTag,
            targetNacht,
            prevCarryover: prevC.shifts,
            effectiveSoll,
            finalRest,
            finalRestTag,
            finalRestNacht,
            prevWeekendShifts: weekendCntY,
            carryoverWeekend,
            remainingOldTag,
            remainingOldNacht,
            remainingOldTotal
        });
    }

    return results;
}
