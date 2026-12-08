import { buildVehicleActivationMap, calculateTargets, calcOldRtwShiftProgress, OldRtwShiftProgress, resolveOldRtwShareForYear } from './calculation';
import {
    yearMonthKey,
    qualificationAppliesInMonth,
    indexDepartmentPeriodsByPerson,
    buildDepartmentActiveMonthly,
    isMonthAfterFiftiethBirthday,
    departmentNameToId
} from './personPeriods';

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
    departmentName: string,
    targetYear?: number
): Promise<CarryoverCandidate[]> {
    const api = (window as any).api;
    if (!api) return [];

    const deptId = departmentNameToId(departmentName);

    // 1. Lade Personal & Zeiträume für die Abteilung im Vorjahr (analog EinteilungPage & ValuesPage)
    const prevYearStr = prevYear.toString();
    const [rawPersonnel, allQualPeriods, allDeptPeriods, hlfbQualSetting, ue50QualSetting, lpalQualSetting, taucherQualSetting, rdQualSetting, featTSetting, globTSetting, featAutoUe50, globAutoUe50] = await Promise.all([
        api.getPersonnelList?.(false, prevYearStr, departmentName) || [],
        api.getAllQualificationPeriods?.() || [],
        api.getAllPersonnelDepartmentPeriods?.() || [],
        api.getSetting?.('hlfb_qualification_type'),
        api.getSetting?.('ue50_qualification_type'),
        api.getSetting?.('lpal_qualification_type'),
        api.getSetting?.('taucher_qualification_type'),
        api.getSetting?.('rettungsdienst_qualification_type'),
        api.getSetting?.(`feature_taucher_${departmentName}`),
        api.getSetting?.('feature_taucher'),
        api.getSetting?.(`feature_auto_ue50_${departmentName}`),
        api.getSetting?.('feature_auto_ue50'),
    ]);

    const isTaucherEnabled = featTSetting !== null && featTSetting !== undefined
        ? featTSetting === '1' || featTSetting === true || featTSetting === 'true'
        : (globTSetting === null || globTSetting === undefined ? true : globTSetting === '1' || globTSetting === true || globTSetting === 'true');

    const autoUe50 = featAutoUe50 !== null && featAutoUe50 !== undefined
        ? (featAutoUe50 === '1' || featAutoUe50 === true || featAutoUe50 === 'true')
        : (globAutoUe50 === null || globAutoUe50 === undefined ? true : globAutoUe50 === '1' || globAutoUe50 === true || globAutoUe50 === 'true');

    const hlfbQualName = String(hlfbQualSetting || 'Fahrzeugführer HLF-B');
    const ue50QualName = String(ue50QualSetting || 'Ü50');
    const lpalQualName = String(lpalQualSetting || 'LPAL');
    const taucherQualName = String(taucherQualSetting || 'Taucher');
    const rdQualName = String(rdQualSetting || 'Rettungsdienst');

    const periodsByPerson: Record<number, any[]> = {};
    if (Array.isArray(allQualPeriods)) {
        allQualPeriods.forEach((p: any) => {
            if (!periodsByPerson[p.personId]) periodsByPerson[p.personId] = [];
            periodsByPerson[p.personId].push(p);
        });
    }

    const deptPeriodsByPerson = indexDepartmentPeriodsByPerson(
        Array.isArray(allDeptPeriods) ? allDeptPeriods : []
    );

    const enrichedPersonnel = (rawPersonnel || []).map((p: any) => {
        const pPeriods = periodsByPerson[p.id] || [];
        const hlfbPeriods = pPeriods.filter((per: any) => per.qualType === hlfbQualName);
        const ue50Periods = pPeriods.filter((per: any) => per.qualType === ue50QualName);
        const lpalPeriods = pPeriods.filter((per: any) => per.qualType === lpalQualName);
        const taucherPeriods = pPeriods.filter((per: any) => per.qualType === taucherQualName);
        const rdPeriods = pPeriods.filter((per: any) => per.qualType === rdQualName);

        const hlfbMonthly = Array(12).fill(false);
        const ue50Monthly = Array(12).fill(false);
        const lpalMonthly = Array(12).fill(false);
        const taucherMonthly = Array(12).fill(false);
        const rettungsdienstMonthly = Array(12).fill(false);

        const qualApplies = (perList: any[], ym: string) =>
            perList.some((per: any) => qualificationAppliesInMonth(per, ym));

        for (let m = 0; m < 12; m++) {
            const ym = yearMonthKey(prevYear, m);
            if (hlfbPeriods.length > 0) hlfbMonthly[m] = qualApplies(hlfbPeriods, ym);
            if (ue50Periods.length > 0) ue50Monthly[m] = qualApplies(ue50Periods, ym);
            if (lpalPeriods.length > 0) lpalMonthly[m] = qualApplies(lpalPeriods, ym);
            if (isTaucherEnabled && taucherPeriods.length > 0) taucherMonthly[m] = qualApplies(taucherPeriods, ym);
            let rdActive = rdPeriods.length > 0 ? qualApplies(rdPeriods, ym) : false;
            if (autoUe50 && p.birthDate && !ue50Monthly[m] && !lpalMonthly[m] && isMonthAfterFiftiethBirthday(p.birthDate, ym)) {
                rdActive = false;
                ue50Monthly[m] = true;
            }
            rettungsdienstMonthly[m] = rdActive;
        }

        const deptActiveMonthly = buildDepartmentActiveMonthly(
            p.id,
            prevYear,
            deptPeriodsByPerson,
            departmentName
        );

        const staticFlag = p.fahrzeugfuehrerHLFB === 1 || p.fahrzeugfuehrerHLFB === true || p.fahrzeugfuehrerHLFB === '1';
        if (hlfbPeriods.length === 0 && staticFlag) {
            hlfbMonthly.fill(true);
        }

        return {
            ...p,
            fahrzeugfuehrerHLFB: hlfbMonthly.some(Boolean),
            hlfbMonthly,
            ue50: ue50Monthly.some(Boolean),
            ue50Monthly,
            lpal: lpalMonthly.some(Boolean),
            lpalMonthly,
            taucher: isTaucherEnabled && taucherMonthly.some(Boolean),
            taucherMonthly,
            rettungsdienst: rettungsdienstMonthly.some(Boolean),
            rettungsdienstMonthly,
            deptActiveMonthly
        };
    });

    // Nur Personen mit Rettungsdienst-Qualifikation im Vorjahr für ganzjährige Soll-Berechnung (analog EinteilungPage)
    const targetPersonnel = enrichedPersonnel.filter((p: any) => p.rettungsdienstMonthly?.some(Boolean));
    if (targetPersonnel.length === 0) return [];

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
    const hlfbPercVal = await api.getSetting?.('hlfb_percentage');
    const hlfbFactor = (Number(hlfbPercVal) || 75) / 100;

    const featOldRtwCalcVal = await api.getSetting?.(`feature_old_rtw_calc_${departmentName}`);
    const featureOldRtwCalc = featOldRtwCalcVal === 'true' || featOldRtwCalcVal === true;
    const defaultOldYearsVal = await api.getSetting?.(`old_rtw_default_years_${departmentName}`);
    const defaultOldYears = Math.max(1, Number(defaultOldYearsVal) || 1);
    const itwCountAsTagVal = await api.getSetting?.(`feature_itw_count_as_tag_${departmentName}`);
    const featureItwCountAsTag = itwCountAsTagVal === 'true' || itwCountAsTagVal === true || itwCountAsTagVal === '1';

    const getDeptOrGlobal = async (key: string) => {
        const deptVal = await api.getSetting?.(`${key}_${departmentName}`);
        if (deptVal !== null && deptVal !== undefined) return deptVal;
        return await api.getSetting?.(key);
    };
    const frDay = await getDeptOrGlobal('weekend_friday_day') === 'true';
    const frNight = await getDeptOrGlobal('weekend_friday_night') === 'true';
    const saDay = await getDeptOrGlobal('weekend_saturday_day') !== 'false';
    const saNight = await getDeptOrGlobal('weekend_saturday_night') !== 'false';
    const suDay = await getDeptOrGlobal('weekend_sunday_day') !== 'false';
    const suNight = await getDeptOrGlobal('weekend_sunday_night') !== 'false';
    const holDay = await getDeptOrGlobal('weekend_holiday_day') === 'true';
    const holNight = await getDeptOrGlobal('weekend_holiday_night') === 'true';
    const holidaysList = await api.getHolidaysForYear?.(prevYear) || [];
    const holidays = new Set<string>((holidaysList || []).map((h: any) => String(h.date)));

    // 10. Vorjahres-Überträge laden
    const prevCarryoverList = await api.getYearCarryovers?.(prevYear) || [];
    const prevCarryoversMap: Record<number, { shifts: number; tag: number; nacht: number; weekend: number; oldShifts: number | null; oldTag: number; oldNacht: number }> = {};
    (prevCarryoverList || []).forEach((c: any) => {
        prevCarryoversMap[Number(c.person_id)] = {
            shifts: Number(c.carryover_shifts) || 0,
            tag: Number(c.carryover_tag) || 0,
            nacht: Number(c.carryover_nacht) || 0,
            weekend: Number(c.carryover_weekend) || 0,
            oldShifts: c.carryover_old_shifts !== null && c.carryover_old_shifts !== undefined ? Number(c.carryover_old_shifts) : null,
            oldTag: Number(c.carryover_old_tag) || 0,
            oldNacht: Number(c.carryover_old_nacht) || 0
        };
    });

    // 11. Hamilton Soll berechnen
    const ue50MonthlyMap: Record<number, boolean[]> = {};
    targetPersonnel.forEach((p: any) => {
        // Zusammenfassung aus Ü50 und LPAL (beide werden von der Soll-Berechnung ausgenommen)
        ue50MonthlyMap[p.id] = (p.ue50Monthly || []).map((u: boolean, idx: number) => u || !!p.lpalMonthly?.[idx]);
    });

    const hlfbPeriodsByPerson: Record<number, any[]> = {};
    (allQualPeriods || []).filter((per: any) => per.qualType === hlfbQualName).forEach((per: any) => {
        (hlfbPeriodsByPerson[per.personId] ||= []).push(per);
    });

    const targetsByPersonId = calculateTargets(
        prevYear,
        flattenedRoster,
        targetPersonnel,
        azubis,
        ue50MonthlyMap,
        auswertungByType,
        {
            rtw: rtwVehicles,
            nef: nefVehicles.map((n: any) => ({ ...n, occupancyMode: n.occupancy_mode }))
        },
        { rtwActs, nefActs },
        deptId,
        deptPatternSeqs,
        hlfbPeriodsByPerson,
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
    const hlfbIds = new Set<number>();

    for (const p of targetPersonnel) {
        // Ü50 und LPAL werden im Dienstplan nicht berechnet (kein Hamilton-Soll) und erhalten keinen Jahresübertrag
        const pPeriods = periodsByPerson[p.id] || [];
        const hasUe50Qual = pPeriods.some((per: any) => per.qualType === ue50QualName && (!per.endYM || per.endYM >= `${prevYear}-01`));
        const hasLpalQual = pPeriods.some((per: any) => per.qualType === lpalQualName && (!per.endYM || per.endYM >= `${prevYear}-01`));
        const isAutoUe50 = autoUe50 && p.birthDate && isMonthAfterFiftiethBirthday(p.birthDate, yearMonthKey(prevYear, 11));
        const isUe50 = p.ue50 || p.ue50Monthly?.some(Boolean) || hasUe50Qual || isAutoUe50;
        const isLpal = p.lpal || p.lpalMonthly?.some(Boolean) || hasLpalQual;

        // Prüfe auch Folgejahr (targetYear), falls übergeben
        let isUe50OrLpalInTarget = false;
        if (targetYear) {
            const hasTargetUe50OrLpal = pPeriods.some((per: any) =>
                (per.qualType === ue50QualName || per.qualType === lpalQualName) &&
                qualificationAppliesInMonth(per, yearMonthKey(targetYear, 0))
            );
            const isAutoUe50Target = autoUe50 && p.birthDate && isMonthAfterFiftiethBirthday(p.birthDate, yearMonthKey(targetYear, 0));
            if (hasTargetUe50OrLpal || isAutoUe50Target) {
                isUe50OrLpalInTarget = true;
            }
        }

        if (isUe50 || isLpal || isUe50OrLpalInTarget) {
            continue;
        }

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
                }

                if (isShift) {
                    if (isTag && isNacht) {
                        personDrivenShifts.push({ date: iso, isTag: true, isNacht: false });
                        personDrivenShifts.push({ date: iso, isTag: false, isNacht: true });
                    } else {
                        personDrivenShifts.push({ date: iso, isTag, isNacht });
                    }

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
                    if (featureItwCountAsTag) tagCntY += 1;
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

        const prevC = prevCarryoversMap[p.id] || { shifts: 0, tag: 0, nacht: 0, weekend: 0, oldShifts: null, oldTag: 0, oldNacht: 0 };
        const hasPrevOldOverride = prevC.oldShifts !== null && prevC.oldShifts !== undefined;
        const prevShare = resolveOldRtwShareForYear(p, prevYear, p.old_rtw_start_year || prevYear, defaultOldYears);
        const effectiveOldPerson = hasPrevOldOverride
            ? {
                ...p,
                old_rtw_shifts: prevC.oldShifts,
                old_rtw_shifts_tag: prevC.oldTag,
                old_rtw_shifts_nacht: prevC.oldNacht,
              }
            : {
                ...p,
                old_rtw_shifts: prevShare.total,
                old_rtw_shifts_tag: prevShare.tag,
                old_rtw_shifts_nacht: prevShare.nacht,
              };
        let oldRtwProgress: OldRtwShiftProgress | undefined = undefined;
        if (featureOldRtwCalc) {
            oldRtwProgress = calcOldRtwShiftProgress(effectiveOldPerson, baseYearSoll, personDrivenShifts, prevC.shifts);
        }

        const effectiveSoll = baseYearSoll + (oldRtwProgress?.addedToSoll || 0);

        // 1. Tag- und Nacht-Soll (RTW/NEF ist im Jahresmittel 50/50 verteilt)
        const targetTag = Math.round(effectiveSoll / 2);
        const targetNacht = effectiveSoll - targetTag;

        // 2. Gesamt-Übertrag (Ist vs Soll + Vorjahresübertrag)
        const finalRest = sumDriven - effectiveSoll + prevC.shifts;

        // 3. Tag/Nacht-Überhang:
        // Bei der Übernahme der Tag-/Nachtschichten muss nur der jeweilige Überhang übertragen werden:
        // es geht also nur Tag ODER Nacht bzw. ausgeglichen (= 0).
        const totalTag = tagCntY + prevC.tag;
        const totalNacht = nachtCntY + prevC.nacht;
        const tnDiff = totalTag - totalNacht;

        let finalRestTag = 0;
        let finalRestNacht = 0;
        if (tnDiff > 0) {
            finalRestTag = tnDiff; // Tag-Überhang
        } else if (tnDiff < 0) {
            finalRestNacht = Math.abs(tnDiff); // Nacht-Überhang
        }

        // 4. Akkumulierte WE-Schichten (wird nach der Schleife in Abweichung zum Abteilungsdurchschnitt umgerechnet)
        const carryoverWeekend = weekendCntY + prevC.weekend;
        if (p.fahrzeugfuehrerHLFB) {
            hlfbIds.add(p.id);
        }

        // 5. Offene Altschichten (Rest aus prevYear + ggf. nächste Jahresrate für targetYear):
        const nextShare = targetYear
            ? resolveOldRtwShareForYear(p, targetYear, p.old_rtw_start_year || prevYear, defaultOldYears)
            : { total: 0, tag: 0, nacht: 0 };
        const remainingOldTotal = (oldRtwProgress ? oldRtwProgress.remainingTotal : Number(effectiveOldPerson.old_rtw_shifts || 0)) + nextShare.total;
        const rawOldTag = (oldRtwProgress ? oldRtwProgress.remainingTag : Number(effectiveOldPerson.old_rtw_shifts_tag || 0)) + nextShare.tag;
        const rawOldNacht = (oldRtwProgress ? oldRtwProgress.remainingNacht : Number(effectiveOldPerson.old_rtw_shifts_nacht || 0)) + nextShare.nacht;
        const oldDiff = rawOldTag - rawOldNacht;

        let remainingOldTag = 0;
        let remainingOldNacht = 0;
        if (oldDiff > 0) {
            remainingOldTag = oldDiff;
        } else if (oldDiff < 0) {
            remainingOldNacht = Math.abs(oldDiff);
        }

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

    // WE-Übertrag als Abweichung zum Abteilungsdurchschnitt berechnen, damit Neueinsteiger (0) nicht benachteiligt werden
    const avgPool = results.filter(r => !hlfbIds.has(r.personId) && r.prevSoll > 0);
    const avgWeekend = avgPool.length > 0
        ? avgPool.reduce((sum, r) => sum + r.carryoverWeekend, 0) / avgPool.length
        : 0;
    for (const r of results) {
        r.carryoverWeekend = hlfbIds.has(r.personId) ? 0 : Math.round(r.carryoverWeekend - avgWeekend);
    }

    return results;
}
