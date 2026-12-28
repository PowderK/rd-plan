import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { buildVehicleActivationMap, calculateTargets, computeDeptShiftsPerMonth, computeDynamicNightQuota, flattenRosterForCalculation, calcOldRtwShiftProgress, calcMonthlyOldRtwShiftProgress, OldRtwShiftProgress, MonthlyOldRtwShiftProgress, resolveOldRtwShareForYear } from '../utils/calculation';
import { calculateYearEndCarryovers } from '../utils/carryoverCalculator';
import { rosterReleasedSettingKey } from '../utils/rosterRelease';
import { isVehicleActiveOnDate } from '../utils/vehiclePeriods';
import { parseItwDay, normalizeDeptCode, getDeptColorScheme } from '../utils/itwPatternUtils';
import { isTurnedFiftyOnDate, getAzubiLehrjahrForDate } from '../utils/personPeriods';
import styles from './MonthTabs.module.css';
import { Kontrollkasten } from './Kontrollkasten';
import { AzubiAutoAssignDialog, ShiftSummary, ProposedAssignment, ConflictAzubi } from './AzubiAutoAssignDialog';
import { ItwAutoAssignDialog } from './ItwAutoAssignDialog';
import { buildItwMonthAutoAssignments, ItwDayAutoPlan } from '../utils/itwAutoAssign';
import { WhoIsNextModal } from './WhoIsNextModal';
import { findReplacementsForSlot, ReplacementFinderResult } from '../utils/replacementFinder';
import { checkPrevRtwShiftWarning, DEFAULT_PREV_SHIFT_WARNING_RULES, findPrevDepartmentDutyDate, PrevShiftWarningRules } from '../utils/prevShiftWarning';

export function isGuestActiveOnDate(g: any, dateStr: string): boolean {
    if (g.date === dateStr) return true;
    const end = g.end_date || g.endDate;
    if (end && g.date <= dateStr && dateStr <= end) return true;
    return false;
}

/** Abteilungsnummer aus Anzeigenamen (z. B. „2. Abteilung“ → 2). */
export function departmentNameToId(departmentName?: string): number {
    const d = String(departmentName || '');
    if (d.includes('3')) return 3;
    if (d.includes('2')) return 2;
    return 1;
}

interface MonthTabsProps {
    currentMonth: number;
    onMonthChange: (month: number) => void;
    onYearChange?: (year: number) => void;
    /** Aktuelle Abteilung aus App/Sidebar – nicht mit globalem Setting „department“ verwechseln. */
    departmentName?: string;
    /** Vollständige Namensliste der Abteilung (ohne Monatsfilter) für Slot-Labels. */
    personnelLookup?: { id: number; name: string; vorname?: string }[];
    personnel: { id: number; name: string; vorname: string; birthDate?: string | null; fahrzeugfuehrer?: boolean; nef?: boolean; fahrzeugfuehrerHLFB?: boolean | number; teilzeit?: number }[];
    /** Alle für das Jahr relevanten Personen der Abteilung (für ganzjährige Soll-Berechnung). */
    allPersonnel?: any[];
    azubis: { id: number; name: string; vorname: string; lehrjahr: number }[];
    roster: Record<string, Record<string, { value: string; type: string }>>;
    year: number;
    shiftPattern: string[];
    deptPatternSeqs?: { startDate: string; pattern: string[] }[];
    onRosterChanged?: () => void;
    onEntryAssigned?: (key: string, date: string, value: string, type: string) => void;
    isLoading?: boolean;
}

import { useAuth } from '../contexts/AuthContext';

const months = [
    'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'
];

type AssignmentUndoEntry = {
    date: string;
    slotId: string;
    previousValue: string;
    nextValue: string;
    ts: number;
};

const MonthTabs: React.FC<MonthTabsProps> = ({ currentMonth, onMonthChange, onYearChange, departmentName, personnelLookup, personnel, allPersonnel, azubis, roster, year, shiftPattern, deptPatternSeqs = [], onRosterChanged, onEntryAssigned, isLoading = false }) => {
    const { hasPermission, currentUser } = useAuth();
    const canWrite = hasPermission('einteilung', 'write');
    // Read permission is implicit if they can see the page, but we use it to check for "read-only" status
    // If they have write permission, they are not read-only.
    // If they DON'T have write permission, we enforcement visibility rules.

    const [department, setDepartment] = useState<number>(() => departmentNameToId(departmentName));
    const [localRoster, setLocalRoster] = useState(roster || {} as Record<string, Record<string, { value: string; type: string }>>);
    const [rtwVehicles, setRtwVehicles] = useState<{ id: number; name: string; category?: string }[]>([]);
    const [nefVehicles, setNefVehicles] = useState<{ id: number; name: string; occupancy_mode?: '24h' | 'tag'; category?: string }[]>([]);
    const [itwEnabled, setItwEnabled] = useState<boolean>(false);
    const [featureItwCountAsTag, setFeatureItwCountAsTag] = useState<boolean>(false);
    const [featureDynamicNightQuota, setFeatureDynamicNightQuota] = useState<boolean>(false);
    const [prevShiftWarningRules, setPrevShiftWarningRules] = useState<PrevShiftWarningRules>(DEFAULT_PREV_SHIFT_WARNING_RULES);
    const [rosterZoom, setRosterZoom] = useState<number>(() => {
        try {
            const saved = Number(localStorage.getItem('rdplan_roster_zoom'));
            if (Number.isFinite(saved) && saved >= 0.6 && saved <= 1.3) return Math.round(saved * 10) / 10;
        } catch { /* ignore */ }
        return 1;
    });
    const updateRosterZoom = useCallback((next: number) => {
        const clamped = Math.round(Math.min(1.3, Math.max(0.6, next)) * 10) / 10;
        setRosterZoom(clamped);
        try { localStorage.setItem('rdplan_roster_zoom', String(clamped)); } catch { /* ignore */ }
    }, []);
    const [shiftTypes, setShiftTypes] = useState<{ id: number, code: string, description: string }[]>([]);
    const [auswertungByType, setAuswertungByType] = useState<Record<string, 'off' | 'tag' | 'nacht' | '24h' | 'itw'>>({});
    const [days, setDays] = useState<{ date: string; weekday: string; day: number; dayOfYear: number }[]>([]);
    const [itwDoctors, setItwDoctors] = useState<{ id: number; name: string; vorname?: string; title?: string; anrede?: string; is_nef?: boolean | number; is_itw?: boolean | number }[]>([]);
    const [doctorPeriods, setDoctorPeriods] = useState<Record<number, any[]>>({});
    const [viewMode, setViewMode] = useState<'rtwnef' | 'itw'>('rtwnef');
    const [rtwNames, setRtwNames] = useState<string[]>([]);
    const [nefName, setNefName] = useState<string>('');
    const [rtwActivations, setRtwActivations] = useState<Record<number, boolean[]>>({});
    const [nefActivations, setNefActivations] = useState<Record<number, boolean[]>>({});
    const [rtwVehiclePeriods, setRtwVehiclePeriods] = useState<Record<number, any[]>>({});
    const [nefVehiclePeriods, setNefVehiclePeriods] = useState<Record<number, any[]>>({});
    const [vehicleSpecialDays, setVehicleSpecialDays] = useState<any[]>([]);
    const [itwPatternSeqs, setItwPatternSeqs] = useState<{ startDate: string; department: string; pattern: string[] }[]>([]);
    const [crossDeptPersonnel, setCrossDeptPersonnel] = useState<any[]>([]);
    const [itwDutyRoster, setItwDutyRoster] = useState<any[]>([]);
    const [itwRotationPhases, setItwRotationPhases] = useState<any[]>([]);
    const [phaseOverrides, setPhaseOverrides] = useState<Record<string, any>>({});
    const [phaseAssignments, setPhaseAssignments] = useState<any[]>([]);
    const [isItwAutoAssignOpen, setIsItwAutoAssignOpen] = useState(false);
    const [itwAutoPlans, setItwAutoPlans] = useState<ItwDayAutoPlan[]>([]);
    const [forceUpdateCounter, setForceUpdateCounter] = useState(0);
    const [isUpdating, setIsUpdating] = useState(false); // Verhindert Race-Conditions während Updates
    const [isInternalLoading, setIsInternalLoading] = useState(false);
    const isBusy = !!isLoading || isUpdating || isInternalLoading;
    const [holidays, setHolidays] = useState<Set<string>>(new Set());
    // Hervorgehobene Person aus Kontrollkasten
    const [highlightedPersonKey, setHighlightedPersonKey] = useState<string | null>(null);
    // Hervorgehobenes Datum für Verfügbarkeitsanzeige im Kontrollkasten
    const [selectedAvailDate, setSelectedAvailDate] = useState<string | null>(null);
    // Ü50-IDs für korrekte Berechnung (analog ValuesPage)
    const [ue50Ids, setUe50Ids] = useState<Set<number>>(new Set());
    // LPAL-IDs (Leitender Praxisanleiter) - wie Ü50, aber orange
    const [lpalIds, setLpalIds] = useState<Set<number>>(new Set());
    const [ue50MonthlyMap, setUe50MonthlyMap] = useState<Record<number, boolean[]>>({});
    const [lpalMonthlyMap, setLpalMonthlyMap] = useState<Record<number, boolean[]>>({});
    const [taucherMonthlyMap, setTaucherMonthlyMap] = useState<Record<number, boolean[]>>({});
    const [hlfbMonthlyMap, setHlfbMonthlyMap] = useState<Record<number, boolean[]>>({});
    const [featureTaucher, setFeatureTaucher] = useState<boolean>(true);
    const [featureAutoUe50, setFeatureAutoUe50] = useState<boolean>(true);
    // HLF-B Perioden und Prozentzahl für korrekte Berechnung
    const [hlfbPeriodsByPerson, setHlfbPeriodsByPerson] = useState<Record<number, Array<{ startYM: string; endYM?: string }>>>({});
    const [hlfbPercentage, setHlfbPercentage] = useState<number>(75);
    // Performance: Debouncing für Roster-Updates
    const [updateTimeout, setUpdateTimeout] = useState<NodeJS.Timeout | null>(null);
    const undoStackStorageKey = '__rdPlanAssignmentUndoStack';
    const redoStackStorageKey = '__rdPlanAssignmentRedoStack';
    const isApplyingUndoRef = React.useRef(false);
    const [undoStack, setUndoStack] = useState<AssignmentUndoEntry[]>(() => {
        const existing = (window as any)[undoStackStorageKey];
        return Array.isArray(existing) ? existing : [];
    });
    const [redoStack, setRedoStack] = useState<AssignmentUndoEntry[]>(() => {
        const existing = (window as any)[redoStackStorageKey];
        return Array.isArray(existing) ? existing : [];
    });

    const [showWeekendShifts, setShowWeekendShifts] = useState<boolean>(false);
    const [weekendFridayDay, setWeekendFridayDay] = useState<boolean>(false);
    const [weekendFridayNight, setWeekendFridayNight] = useState<boolean>(false);
    const [weekendSaturdayDay, setWeekendSaturdayDay] = useState<boolean>(true);
    const [weekendSaturdayNight, setWeekendSaturdayNight] = useState<boolean>(true);
    const [weekendSundayDay, setWeekendSundayDay] = useState<boolean>(true);
    const [weekendSundayNight, setWeekendSundayNight] = useState<boolean>(true);
    const [weekendHolidayDay, setWeekendHolidayDay] = useState<boolean>(false);
    const [weekendHolidayNight, setWeekendHolidayNight] = useState<boolean>(false);
    // Freigabe-Status pro Monat
    const [releasedMonths, setReleasedMonths] = useState<boolean[]>(Array(12).fill(false));
    /** Monate mit unbesetzten Pflichtpositionen (für gelbe Markierung bei Freigabe). */
    const [monthsWithEmptySlots, setMonthsWithEmptySlots] = useState<boolean[]>(Array(12).fill(false));
    // Sidebar Collapse Status
    const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
    // Feature Toggle: Alte RTW Schichten & Jahresübertrag
    const [featureOldRtwShifts, setFeatureOldRtwShifts] = useState(false);
    const [featureOldRtwCalc, setFeatureOldRtwCalc] = useState(false);
    const [oldRtwDefaultYears, setOldRtwDefaultYears] = useState(1);
    const [featureYearCarryover, setFeatureYearCarryover] = useState(false);
    const [yearCarryovers, setYearCarryovers] = useState<Record<number, { shifts: number; tag: number; nacht: number; weekend: number; oldShifts?: number | null; oldTag?: number; oldNacht?: number }>>({});
    const [prevYearOldRemainingMap, setPrevYearOldRemainingMap] = useState<Record<number, { oldShifts: number; oldTag: number; oldNacht: number }>>({});
    // Schichtübernahmen
    const [shiftTransfers, setShiftTransfers] = useState<any[]>([]);
    const [azubiAutoState, setAzubiAutoState] = useState<ShiftSummary[] | null>(null);
    const [availableYears, setAvailableYears] = useState<number[]>([]);
    // "Wer ist dran?" Modal-State & Konfiguration (Issue 025 / GitHub #47)
    const [featureWhoIsNext, setFeatureWhoIsNext] = useState<boolean>(true);
    const [whoIsNextConfig, setWhoIsNextConfig] = useState<{
        strictPreviousNightExclusion?: boolean;
        weights?: {
            shiftBalance: number;
            shiftTypeFit: number;
            previousDuty: number;
            abstinence: number;
            weekend: number;
        };
    }>({});
    const [whoIsNextResult, setWhoIsNextResult] = useState<ReplacementFinderResult | null>(null);
    const [whoIsNextDayOfYear, setWhoIsNextDayOfYear] = useState<number | null>(null);
    const [whoIsNextCurrentName, setWhoIsNextCurrentName] = useState<string | undefined>(undefined);
    const [showWhoIsNextSelector, setShowWhoIsNextSelector] = useState<boolean>(false);
    const [selectedWhoIsNextDate, setSelectedWhoIsNextDate] = useState<string>('');
    const [selectedWhoIsNextVehicleKey, setSelectedWhoIsNextVehicleKey] = useState<string>('rtw_0');
    const [selectedWhoIsNextSlotType, setSelectedWhoIsNextSlotType] = useState<string>('tag_1');

    const [guests, setGuests] = useState<any[]>([]);
    const [showGuestModal, setShowGuestModal] = useState(false);
    const [newGuestDate, setNewGuestDate] = useState('');
    const [newGuestName, setNewGuestName] = useState('');
    const [newGuestRemark, setNewGuestRemark] = useState('');
    const [newGuestEndDate, setNewGuestEndDate] = useState('');

    const loadGuests = useCallback(async () => {
        try {
            const list = await (window as any).api.getAllGuests?.(departmentName);
            setGuests(Array.isArray(list) ? list : []);
        } catch(e) {}
    }, [departmentName]);

    useEffect(() => {
        loadGuests();
        const guestsHandler = () => loadGuests();
        (window as any).api?.onGuestsUpdated?.(guestsHandler);
        return () => {
            (window as any).api?.offGuestsUpdated?.(guestsHandler);
        };
    }, [loadGuests]);

    useEffect(() => {
        (window as any)[undoStackStorageKey] = undoStack;
    }, [undoStack]);

    useEffect(() => {
        (window as any)[redoStackStorageKey] = redoStack;
    }, [redoStack]);

    useEffect(() => {
        const loadYearOptions = async () => {
            try {
                const plannings = await (window as any).api.getYearPlannings?.();
                const curDept = departmentName || '1. Abteilung';
                const years = Array.isArray(plannings)
                    ? plannings
                        .filter((p: any) => (p.department || '1. Abteilung') === curDept)
                        .map((p: any) => Number(p.year))
                        .filter((y: number) => Number.isFinite(y))
                    : [];
                const merged = Array.from(new Set([year, ...years])).sort((a, b) => b - a);
                setAvailableYears(merged);
            } catch {
                setAvailableYears([year]);
            }
        };

        loadYearOptions();
    }, [year, departmentName]);

    useEffect(() => {
        if (!itwEnabled && viewMode === 'itw') {
            setViewMode('rtwnef');
        }
    }, [itwEnabled, viewMode]);

    // Kommentar- & Wunsch-State für Einteilung (Issue #22 UI-Anpassungen & Tages-Einschränkungen)
    const [personalComments, setPersonalComments] = useState<Map<string, { id: number; comment: string; created_by: string }>>(new Map());
    const [globalComments, setGlobalComments] = useState<Map<string, { id: number; comment: string; created_by: string }>>(new Map());
    const [dayRestrictions, setDayRestrictions] = useState<Map<string, { noTag: boolean; noNacht: boolean; personId: number; date: string }>>(new Map());
    const [activeCommentsData, setActiveCommentsData] = useState<{ dateStr: string; comments: string[] } | null>(null);

    const loadComments = useCallback(async () => {
        setIsInternalLoading(true);
        try {
            const persRes = await (window as any).api.getPersonalCommentsForMonth(year, currentMonth);
            if (Array.isArray(persRes)) {
                const map = new Map();
                persRes.forEach((c: any) => map.set(`${c.person_id}_${c.date}`, c));
                setPersonalComments(map);
            }

            const globRes = await (window as any).api.getGlobalCommentsForMonth(year, currentMonth);
            if (Array.isArray(globRes)) {
                const map = new Map();
                globRes.forEach((c: any) => map.set(c.date, c));
                setGlobalComments(map);
            }

            if ((window as any).api?.getDayRestrictionsForMonth) {
                const restrRes = await (window as any).api.getDayRestrictionsForMonth(year, currentMonth);
                if (Array.isArray(restrRes)) {
                    const rMap = new Map();
                    restrRes.forEach((r: any) => {
                        rMap.set(`${r.person_id}_${r.date}`, {
                            personId: Number(r.person_id),
                            date: String(r.date),
                            noTag: Boolean(r.no_tag),
                            noNacht: Boolean(r.no_nacht)
                        });
                    });
                    setDayRestrictions(rMap);
                }
            }
        } catch (err) {
            console.error('[MonthTabs] Error loading comments/restrictions:', err);
        } finally {
            setIsInternalLoading(false);
        }
    }, [year, currentMonth]);

    const getCommentLinesForDate = useCallback((isoDate: string): string[] => {
        const lines: string[] = [];

        if (globalComments.has(isoDate)) {
            lines.push(`Global: ${globalComments.get(isoDate)?.comment}`);
        }

        personalComments.forEach((c, key) => {
            if (key.endsWith(`_${isoDate}`)) {
                const pId = Number(key.split('_')[0]);
                const p = personnel.find(per => per.id === pId);
                const pName = p ? `${p.vorname || ''} ${p.name}`.trim() : 'Jemand';
                lines.push(`${pName}: ${c.comment}`);
            }
        });

        dayRestrictions.forEach((r, key) => {
            if (key.endsWith(`_${isoDate}`)) {
                const p = personnel.find(per => per.id === r.personId);
                const pName = p ? `${p.vorname || ''} ${p.name}`.trim() : 'Jemand';
                if (r.noTag && r.noNacht) {
                    lines.push(`${pName}: Wunsch: Heute keine Tag- und keine Nachtschicht`);
                } else if (r.noTag) {
                    lines.push(`${pName}: Wunsch: Heute keine Tagschicht`);
                } else if (r.noNacht) {
                    lines.push(`${pName}: Wunsch: Heute keine Nachtschicht`);
                }
            }
        });

        return lines;
    }, [globalComments, personalComments, dayRestrictions, personnel]);

    useEffect(() => {
        loadComments();
    }, [loadComments]);

    // Live-Aktualisierung bei Kommentar- & Wunsch-Änderungen
    useEffect(() => {
        const handleUpdate = () => {
            loadComments();
        };
        (window as any).api?.onRosterCommentsUpdated?.(handleUpdate);
        (window as any).api?.onRosterRestrictionsUpdated?.(handleUpdate);
        const handleCarryoverUpdate = async () => {
            try {
                const carryList = await (window as any).api.getYearCarryovers?.(year);
                if (Array.isArray(carryList)) {
                    const cMap: Record<number, { shifts: number; tag: number; nacht: number; weekend: number; oldShifts?: number | null; oldTag?: number; oldNacht?: number }> = {};
                    carryList.forEach((c: any) => {
                        cMap[Number(c.person_id)] = {
                            shifts: Number(c.carryover_shifts) || 0,
                            tag: Number(c.carryover_tag) || 0,
                            nacht: Number(c.carryover_nacht) || 0,
                            weekend: Number(c.carryover_weekend) || 0,
                            oldShifts: c.carryover_old_shifts !== null && c.carryover_old_shifts !== undefined ? Number(c.carryover_old_shifts) : null,
                            oldTag: Number(c.carryover_old_tag) || 0,
                            oldNacht: Number(c.carryover_old_nacht) || 0
                        };
                    });
                    setYearCarryovers(cMap);
                }
            } catch { }
        };
        (window as any).api?.onYearCarryoversUpdated?.(handleCarryoverUpdate);
        return () => {
            (window as any).api?.offRosterCommentsUpdated?.(handleUpdate);
            (window as any).api?.offRosterRestrictionsUpdated?.(handleUpdate);
            (window as any).api?.offYearCarryoversUpdated?.(handleCarryoverUpdate);
        };
    }, [loadComments]);

    // Listener für Updates
    useEffect(() => {
        const loadReleased = async () => {
            try {
                const status = await Promise.all(months.map(async (_, i) => {
                    const key = rosterReleasedSettingKey(year, i, departmentName);
                    const val = await (window as any).api.getSetting(key);
                    return val === '1';
                }));
                setReleasedMonths(status);
            } catch (e) { console.warn('Failed to load released status', e); }
        };

        const loadTransfers = async () => {
            try {
                const transfers = await (window as any).api.getShiftTransfers(year);
                if (Array.isArray(transfers)) setShiftTransfers(transfers);
            } catch (e) { console.error('[MonthTabs] Failed to load shift transfers:', e); }
        };

        loadReleased();
        loadTransfers();

        const onTransfersUpdated = () => loadTransfers();
        const onSettingsUpdated = () => loadReleased();

        (window as any).api?.onShiftTransfersUpdated?.(onTransfersUpdated);
        (window as any).api?.onSettingsUpdated?.(onSettingsUpdated);

        return () => {
            (window as any).api?.offShiftTransfersUpdated?.(onTransfersUpdated);
            (window as any).api?.offSettingsUpdated?.(onSettingsUpdated);
        };
    }, [year, departmentName]);

    // Höre auf Sidebar Collapse Events
    useEffect(() => {
        const handler = (e: any) => {
            const collapsed = typeof e?.detail?.collapsed === 'boolean' ? e.detail.collapsed : !!(window as any).sidebarCollapsed;
            setSidebarCollapsed(collapsed);
        };
        setSidebarCollapsed(!!(window as any).sidebarCollapsed);
        window.addEventListener('sidebar-collapsed', handler as EventListener);
        return () => window.removeEventListener('sidebar-collapsed', handler as EventListener);
    }, []);

    // Abteilung aus App-Prop / Sidebar-Event (nicht aus globalem settings.department)
    useEffect(() => {
        setDepartment(departmentNameToId(departmentName));
    }, [departmentName]);

    useEffect(() => {
        const handler = (e: any) => {
            setDepartment(departmentNameToId(e.detail?.department));
        };
        window.addEventListener('rdplan-department-changed', handler);
        return () => window.removeEventListener('rdplan-department-changed', handler);
    }, []);

    useEffect(() => {
        const handleSettingsUpdated = async () => {
            try {
                const hlfbPerc = await (window as any).api.getSetting('hlfb_percentage');
                if (hlfbPerc !== null && hlfbPerc !== undefined && hlfbPerc !== '') {
                    const parsed = Number(hlfbPerc);
                    if (!isNaN(parsed) && parsed >= 0 && parsed <= 100) {
                        setHlfbPercentage(parsed);
                    }
                }
            } catch { }
        };
        window.addEventListener('settings-updated', handleSettingsUpdated);
        const api = (window as any).api;
        api?.onSettingsUpdated?.(handleSettingsUpdated);
        return () => {
            window.removeEventListener('settings-updated', handleSettingsUpdated);
            api?.offSettingsUpdated?.(handleSettingsUpdated);
        };
    }, []);

    useEffect(() => {
        const loadUe50 = async () => {
            try {
                let ue50QualName = 'Ü50';
                const setting = await (window as any).api.getSetting('ue50_qualification_type');
                if (setting) ue50QualName = String(setting);

                let lpalQualName = 'LPAL';
                const lpalSetting = await (window as any).api.getSetting('lpal_qualification_type');
                if (lpalSetting) lpalQualName = String(lpalSetting);

                let taucherQualName = 'Taucher';
                const taucherSetting = await (window as any).api.getSetting('taucher_qualification_type');
                if (taucherSetting) taucherQualName = String(taucherSetting);

                let hlfbQualName = 'Fahrzeugführer HLF-B';
                const hlfbSetting = await (window as any).api.getSetting('hlfb_qualification_type');
                if (hlfbSetting) hlfbQualName = String(hlfbSetting);

                const ue50Map: Record<number, boolean[]> = {};
                const lpalMap: Record<number, boolean[]> = {};
                const taucherMap: Record<number, boolean[]> = {};
                const hlfbMap: Record<number, boolean[]> = {};
                const hlfbPeriodsMap: Record<number, Array<{ startYM: string; endYM?: string }>> = {};
                const combinedIds = new Set<number>();
                const lpalOnlyIds = new Set<number>();
                const candidateList = (allPersonnel && allPersonnel.length > 0) ? allPersonnel : ((personnelLookup && personnelLookup.length > 0) ? personnelLookup : personnel);
                for (const p of candidateList) {
                    try {
                        const periods = await (window as any).api.getQualificationPeriods?.(p.id) || [];
                        const ue50Arr = Array(12).fill(false);
                        const lpalArr = Array(12).fill(false);
                        const taucherArr = Array(12).fill(false);
                        const hlfbArr = Array(12).fill(false);
                        const hlfbPeriodsForPerson = periods.filter((per: any) => per.active && per.qualType === hlfbQualName);
                        const allHlfbPeriodsForPerson = periods.filter((per: any) => per.qualType === hlfbQualName);
                        if (hlfbPeriodsForPerson.length > 0) {
                            hlfbPeriodsMap[p.id] = hlfbPeriodsForPerson.map((per: any) => ({
                                startYM: per.startYM,
                                endYM: per.endYM || undefined
                            }));
                        }
                        for (let month = 0; month < 12; month++) {
                            const yearMonth = `${year}-${String(month + 1).padStart(2, '0')}`;
                            const hasUe50 = periods.some((per: any) =>
                                per.active &&
                                per.qualType === ue50QualName &&
                                per.startYM <= yearMonth &&
                                (!per.endYM || per.endYM >= yearMonth)
                            );
                            const hasLpal = periods.some((per: any) =>
                                per.active &&
                                per.qualType === lpalQualName &&
                                per.startYM <= yearMonth &&
                                (!per.endYM || per.endYM >= yearMonth)
                            );
                            const hasTaucher = periods.some((per: any) =>
                                per.active &&
                                per.qualType === taucherQualName &&
                                per.startYM <= yearMonth &&
                                (!per.endYM || per.endYM >= yearMonth)
                            );
                            const hasHlfb = hlfbPeriodsForPerson.some((per: any) =>
                                per.startYM <= yearMonth &&
                                (!per.endYM || per.endYM >= yearMonth)
                            );
                            if (hasUe50) ue50Arr[month] = true;
                            if (hasLpal) lpalArr[month] = true;
                            if (hasTaucher) taucherArr[month] = true;
                            if (hasHlfb) hlfbArr[month] = true;
                            if (hasUe50 || hasLpal) {
                                combinedIds.add(p.id);
                                if (hasLpal) lpalOnlyIds.add(p.id);
                            }
                        }
                        const staticHlfb = p.fahrzeugfuehrerHLFB === 1 || p.fahrzeugfuehrerHLFB === true || (p as any).fahrzeugfuehrerHLFB === '1';
                        if (allHlfbPeriodsForPerson.length === 0 && staticHlfb) {
                            hlfbArr.fill(true);
                        }
                        ue50Map[p.id] = ue50Arr;
                        lpalMap[p.id] = lpalArr;
                        taucherMap[p.id] = taucherArr;
                        hlfbMap[p.id] = hlfbArr;
                        (p as any).ue50Monthly = (p as any).ue50Monthly || ue50Arr;
                        (p as any).lpalMonthly = (p as any).lpalMonthly || lpalArr;
                        (p as any).taucherMonthly = (p as any).taucherMonthly || taucherArr;
                        (p as any).hlfbMonthly = hlfbArr;
                    } catch { }
                }
                setUe50MonthlyMap(ue50Map);
                setLpalMonthlyMap(lpalMap);
                setTaucherMonthlyMap(taucherMap);
                setHlfbMonthlyMap(hlfbMap);
                setHlfbPeriodsByPerson(hlfbPeriodsMap);
                setUe50Ids(combinedIds);
                setLpalIds(lpalOnlyIds);
            } catch { setUe50Ids(new Set()); setLpalIds(new Set()); setUe50MonthlyMap({}); setLpalMonthlyMap({}); setTaucherMonthlyMap({}); setHlfbMonthlyMap({}); setHlfbPeriodsByPerson({}); }
        };
        loadUe50();
    }, [year, personnel, allPersonnel, personnelLookup]);

    useEffect(() => {
        const load = async () => {
            try {
                const hlfbPerc = await (window as any).api.getSetting('hlfb_percentage');
                if (hlfbPerc !== null && hlfbPerc !== undefined && hlfbPerc !== '') {
                    const parsed = Number(hlfbPerc);
                    if (!isNaN(parsed) && parsed >= 0 && parsed <= 100) {
                        setHlfbPercentage(parsed);
                    }
                }
            } catch { }
            try {
                const dept = departmentName || '1. Abteilung';
                const getDeptOrGlobal = async (key: string) => {
                    const deptVal = await (window as any).api.getSetting(`${key}_${dept}`);
                    if (deptVal !== null && deptVal !== undefined) return deptVal;
                    return await (window as any).api.getSetting(key);
                };
                setShowWeekendShifts((await getDeptOrGlobal('show_weekend_shifts')) === 'true');
                setWeekendFridayDay((await getDeptOrGlobal('weekend_friday_day')) === 'true');
                setWeekendFridayNight((await getDeptOrGlobal('weekend_friday_night')) === 'true');
                setWeekendSaturdayDay((await getDeptOrGlobal('weekend_saturday_day')) !== 'false');
                setWeekendSaturdayNight((await getDeptOrGlobal('weekend_saturday_night')) !== 'false');
                setWeekendSundayDay((await getDeptOrGlobal('weekend_sunday_day')) !== 'false');
                setWeekendSundayNight((await getDeptOrGlobal('weekend_sunday_night')) !== 'false');
                setWeekendHolidayDay((await getDeptOrGlobal('weekend_holiday_day')) === 'true');
                setWeekendHolidayNight((await getDeptOrGlobal('weekend_holiday_night')) === 'true');
            } catch { }
            try { const r = await (window as any).api.getRtwVehicles?.(year); if (Array.isArray(r)) setRtwVehicles(r); } catch { }
            try { const n = await (window as any).api.getNefVehicles?.(year); if (Array.isArray(n)) setNefVehicles(n); } catch { }
            // Monats-Aktivierungen laden
            try {
                const acts = await (window as any).api.getRtwVehicleActivations?.(year);
                setRtwActivations(buildVehicleActivationMap(acts));
            } catch { }
            try {
                const acts = await (window as any).api.getNefVehicleActivations?.(year);
                setNefActivations(buildVehicleActivationMap(acts));
            } catch { }
            try {
                const itwVal = await (window as any).api.getSetting('itw');
                setItwEnabled(itwVal === 'true' || itwVal === '1');
                const itwTagVal = await (window as any).api.getSetting(`feature_itw_count_as_tag_${departmentName}`);
                setFeatureItwCountAsTag(itwTagVal === 'true' || itwTagVal === true || itwTagVal === '1');
                const dynNightVal = await (window as any).api.getSetting(`feature_dynamic_night_quota_${departmentName}`);
                setFeatureDynamicNightQuota(dynNightVal === 'true' || dynNightVal === true || dynNightVal === '1');
                const [pwEn, pwNT, pwNN, pwTT, pwTN] = await Promise.all([
                    (window as any).api.getSetting(`feature_prev_shift_warning_${departmentName}`),
                    (window as any).api.getSetting(`prev_shift_warn_nacht_tag_${departmentName}`),
                    (window as any).api.getSetting(`prev_shift_warn_nacht_nacht_${departmentName}`),
                    (window as any).api.getSetting(`prev_shift_warn_tag_tag_${departmentName}`),
                    (window as any).api.getSetting(`prev_shift_warn_tag_nacht_${departmentName}`),
                ]);
                setPrevShiftWarningRules({
                    enabled: pwEn === 'true' || pwEn === true || pwEn === '1',
                    nachtToTag: pwNT === null || pwNT === undefined ? true : (pwNT === 'true' || pwNT === true || pwNT === '1'),
                    nachtToNacht: pwNN === null || pwNN === undefined ? true : (pwNN === 'true' || pwNN === true || pwNN === '1'),
                    tagToTag: pwTT === 'true' || pwTT === true || pwTT === '1',
                    tagToNacht: pwTN === 'true' || pwTN === true || pwTN === '1',
                });
            } catch { }
            // ITW Sequenzen laden
            try {
                const norm = (arr: string[], len = 21) => (arr || []).slice(0, len).concat(Array(len).fill('')).slice(0, len);
                const seqs = await (window as any).api.getItwPatterns?.();
                if (Array.isArray(seqs) && seqs.length > 0) {
                    const parsed = seqs.map((s: any) => ({ 
                        startDate: String(s.startDate), 
                        department: s.department || 'global',
                        pattern: norm(String(s.pattern).split(',').map((x: string) => x.trim()), 21) 
                    }));
                    parsed.sort((a, b) => a.startDate.localeCompare(b.startDate));
                    setItwPatternSeqs(parsed);
                }
            } catch { }
            try {
                const types = await (window as any).api.getShiftTypes();
                setShiftTypes(types || []);
                const map: Record<string, 'off' | 'tag' | 'nacht' | '24h' | 'itw'> = {};
                for (const t of (types || [])) {
                    const v = await (window as any).api.getSetting(`auswertung_${t.code}`);
                    map[t.code] = (v || 'off') as any;
                }
                setAuswertungByType(map);
            } catch (e) { }
            try {
                const docs = await (window as any).api.getItwDoctors?.();
                if (Array.isArray(docs)) setItwDoctors(docs);
                const docP = await (window as any).api.getAllDoctorPeriods?.();
                const dpMap: Record<number, any[]> = {};
                (docP || []).forEach((p: any) => {
                    if (!dpMap[p.doctor_id]) dpMap[p.doctor_id] = [];
                    dpMap[p.doctor_id].push(p);
                });
                setDoctorPeriods(dpMap);
            } catch { }
            try {
                const allCrossPers = await (window as any).api.getPersonnel?.(true, 'all');
                if (Array.isArray(allCrossPers)) setCrossDeptPersonnel(allCrossPers);
            } catch { }
            try {
                const rotVal = await (window as any).api.getSetting?.('itw_rotation_pattern');
                if (rotVal) {
                    const parsed = JSON.parse(rotVal);
                    if (Array.isArray(parsed) && parsed.length > 0) setItwRotationPhases(parsed);
                }
            } catch { }
            try {
                const overridesVal = await (window as any).api.getSetting?.('itw_phase_dept_overrides');
                if (overridesVal) {
                    const parsed = JSON.parse(overridesVal);
                    if (parsed && typeof parsed === 'object') setPhaseOverrides(parsed);
                }
            } catch { }
            try {
                const assigns = await (window as any).api.getItwPhaseAssignments?.();
                if (Array.isArray(assigns)) setPhaseAssignments(assigns);
            } catch { }
            try {
                const dutyR = await (window as any).api.getItwDutyRoster?.(year);
                if (Array.isArray(dutyR)) setItwDutyRoster(dutyR);
            } catch { }
            // Feiertage laden
            try {
                const list = await (window as any).api.getHolidaysForYear?.(year);
                const s = new Set<string>((list || []).map((h: any) => String(h.date)));
                setHolidays(s);
            } catch { }
            // Feature Toggle laden
            try {
                const feat = await (window as any).api.getSetting(`feature_old_rtw_shifts_${departmentName}`);
                setFeatureOldRtwShifts(feat === 'true' || feat === true);
                const featOldCalc = await (window as any).api.getSetting(`feature_old_rtw_calc_${departmentName}`);
                setFeatureOldRtwCalc(featOldCalc === 'true' || featOldCalc === true);
                const defOldYears = await (window as any).api.getSetting(`old_rtw_default_years_${departmentName}`);
                setOldRtwDefaultYears(Math.max(1, Number(defOldYears) || 1));
                const featCarry = await (window as any).api.getSetting(`feature_year_carryover_${departmentName}`);
                setFeatureYearCarryover(featCarry === 'true' || featCarry === true);
                const carryList = await (window as any).api.getYearCarryovers?.(year);
                if (Array.isArray(carryList)) {
                    const cMap: Record<number, { shifts: number; tag: number; nacht: number; weekend: number; oldShifts?: number | null; oldTag?: number; oldNacht?: number }> = {};
                    carryList.forEach((c: any) => {
                        cMap[Number(c.person_id)] = {
                            shifts: Number(c.carryover_shifts) || 0,
                            tag: Number(c.carryover_tag) || 0,
                            nacht: Number(c.carryover_nacht) || 0,
                            weekend: Number(c.carryover_weekend) || 0,
                            oldShifts: c.carryover_old_shifts !== null && c.carryover_old_shifts !== undefined ? Number(c.carryover_old_shifts) : null,
                            oldTag: Number(c.carryover_old_tag) || 0,
                            oldNacht: Number(c.carryover_old_nacht) || 0
                        };
                    });
                    setYearCarryovers(cMap);
                }
            } catch { }
            try {
                const featT = await (window as any).api.getSetting(`feature_taucher_${departmentName}`);
                if (featT !== null && featT !== undefined) {
                    setFeatureTaucher(featT === 'true' || featT === true || featT === '1');
                } else {
                    const globT = await (window as any).api.getSetting('feature_taucher');
                    setFeatureTaucher(globT === null || globT === undefined ? true : (globT === 'true' || globT === true || globT === '1'));
                }
            } catch { }
            try {
                const featUe50 = await (window as any).api.getSetting(`feature_auto_ue50_${departmentName}`);
                if (featUe50 !== null && featUe50 !== undefined) {
                    setFeatureAutoUe50(featUe50 === 'true' || featUe50 === true || featUe50 === '1');
                } else {
                    const globUe50 = await (window as any).api.getSetting('feature_auto_ue50');
                    setFeatureAutoUe50(globUe50 === null || globUe50 === undefined ? true : (globUe50 === 'true' || globUe50 === true || globUe50 === '1'));
                }
            } catch { }
            try {
                const whoIsNextVal = await (window as any).api.getSetting(`feature_who_is_next_${departmentName}`);
                setFeatureWhoIsNext(whoIsNextVal === null || whoIsNextVal === undefined ? true : (whoIsNextVal === 'true' || whoIsNextVal === true || whoIsNextVal === '1'));
                const strictVal = await (window as any).api.getSetting(`who_is_next_strict_prev_night_${departmentName}`);
                const weightsRaw = await (window as any).api.getSetting(`who_is_next_weights_${departmentName}`);
                let weights = undefined;
                if (weightsRaw) {
                    try { weights = typeof weightsRaw === 'string' ? JSON.parse(weightsRaw) : weightsRaw; } catch { }
                }
                setWhoIsNextConfig({
                    strictPreviousNightExclusion: strictVal === null || strictVal === undefined ? true : (strictVal === 'true' || strictVal === true || strictVal === '1'),
                    weights
                });
            } catch { }
            // Neue Fahrzeug-Zeiträume laden
            try {
                const rtwP = await (window as any).api.getAllRtwVehiclePeriods?.();
                const rMap: Record<number, any[]> = {};
                (rtwP || []).forEach((p: any) => {
                    if (!rMap[p.vehicleId]) rMap[p.vehicleId] = [];
                    rMap[p.vehicleId].push(p);
                });
                setRtwVehiclePeriods(rMap);
                
                const nefP = await (window as any).api.getAllNefVehiclePeriods?.();
                const nMap: Record<number, any[]> = {};
                (nefP || []).forEach((p: any) => {
                    if (!nMap[p.vehicleId]) nMap[p.vehicleId] = [];
                    nMap[p.vehicleId].push(p);
                });
                setNefVehiclePeriods(nMap);

                const spec = await (window as any).api.getAllVehicleSpecialDays?.(year);
                setVehicleSpecialDays(Array.isArray(spec) ? spec : []);
            } catch { }
        };
        load();
    }, [year, currentMonth, departmentName]);

    // Separater Effekt für Settings- und Vehicles-Listener (verhindert Listener-Leaks)
    useEffect(() => {
        const reloadVehiclesAndSettings = async () => {
            try {
                const yearNum = year;
                // Fahrzeuge neu laden (z.B. nach Löschen)
                try { const r = await (window as any).api.getRtwVehicles?.(yearNum); if (Array.isArray(r)) setRtwVehicles(r); } catch { }
                try { const n = await (window as any).api.getNefVehicles?.(yearNum); if (Array.isArray(n)) setNefVehicles(n); } catch { }
                // Aktivierungen für das Settings-Jahr neu laden
                try {
                    const acts = await (window as any).api.getRtwVehicleActivations?.(yearNum);
                    setRtwActivations(buildVehicleActivationMap(acts));
                } catch { }
                try {
                    const acts = await (window as any).api.getNefVehicleActivations?.(yearNum);
                    setNefActivations(buildVehicleActivationMap(acts));
                } catch { }
                // ITW-Sequenzen aktualisieren
                try {
                    const norm = (arr: string[], len = 21) => (arr || []).slice(0, len).concat(Array(len).fill('')).slice(0, len);
                    const seqs = await (window as any).api.getItwPatterns?.();
                    if (Array.isArray(seqs) && seqs.length > 0) {
                        const parsed = seqs.map((s: any) => ({ 
                            startDate: String(s.startDate), 
                            department: s.department || 'global',
                            pattern: norm(String(s.pattern).split(',').map((x: string) => x.trim()), 21) 
                        }));
                        parsed.sort((a, b) => a.startDate.localeCompare(b.startDate));
                        setItwPatternSeqs(parsed);
                    }
                } catch { }
                // Feiertage für Settings-Jahr neu laden
                try {
                    const list = await (window as any).api.getHolidaysForYear?.(yearNum);
                    const s = new Set<string>((list || []).map((h: any) => String(h.date)));
                    setHolidays(s);
                } catch { }

                // Neue Fahrzeug-Zeiträume & Sondertage neu laden
                try {
                    const rtwP = await (window as any).api.getAllRtwVehiclePeriods?.();
                    const rMap: Record<number, any[]> = {};
                    (rtwP || []).forEach((p: any) => {
                        if (!rMap[p.vehicleId]) rMap[p.vehicleId] = [];
                        rMap[p.vehicleId].push(p);
                    });
                    setRtwVehiclePeriods(rMap);
                    
                    const nefP = await (window as any).api.getAllNefVehiclePeriods?.();
                    const nMap: Record<number, any[]> = {};
                    (nefP || []).forEach((p: any) => {
                        if (!nMap[p.vehicleId]) nMap[p.vehicleId] = [];
                        nMap[p.vehicleId].push(p);
                    });
                    setNefVehiclePeriods(nMap);

                    const spec = await (window as any).api.getAllVehicleSpecialDays?.(yearNum);
                    setVehicleSpecialDays(Array.isArray(spec) ? spec : []);
                } catch { }
                try {
                    const featT = await (window as any).api.getSetting(`feature_taucher_${departmentName}`);
                    if (featT !== null && featT !== undefined) {
                        setFeatureTaucher(featT === 'true' || featT === true || featT === '1');
                    } else {
                        const globT = await (window as any).api.getSetting('feature_taucher');
                        setFeatureTaucher(globT === null || globT === undefined ? true : (globT === 'true' || globT === true || globT === '1'));
                    }
                } catch { }
                try {
                    const featUe50 = await (window as any).api.getSetting(`feature_auto_ue50_${departmentName}`);
                    if (featUe50 !== null && featUe50 !== undefined) {
                        setFeatureAutoUe50(featUe50 === 'true' || featUe50 === true || featUe50 === '1');
                    } else {
                        const globUe50 = await (window as any).api.getSetting('feature_auto_ue50');
                        setFeatureAutoUe50(globUe50 === null || globUe50 === undefined ? true : (globUe50 === 'true' || globUe50 === true || globUe50 === '1'));
                    }
                } catch { }
                try {
                    const whoIsNextVal = await (window as any).api.getSetting(`feature_who_is_next_${departmentName}`);
                    setFeatureWhoIsNext(whoIsNextVal === null || whoIsNextVal === undefined ? true : (whoIsNextVal === 'true' || whoIsNextVal === true || whoIsNextVal === '1'));
                    const strictVal = await (window as any).api.getSetting(`who_is_next_strict_prev_night_${departmentName}`);
                    const weightsRaw = await (window as any).api.getSetting(`who_is_next_weights_${departmentName}`);
                    let weights = undefined;
                    if (weightsRaw) {
                        try { weights = typeof weightsRaw === 'string' ? JSON.parse(weightsRaw) : weightsRaw; } catch { }
                    }
                    setWhoIsNextConfig({
                        strictPreviousNightExclusion: strictVal === null || strictVal === undefined ? true : (strictVal === 'true' || strictVal === true || strictVal === '1'),
                        weights
                    });
                } catch { }
                try {
                    const docs = await (window as any).api.getItwDoctors?.();
                    if (Array.isArray(docs)) setItwDoctors(docs);
                    const docP = await (window as any).api.getAllDoctorPeriods?.();
                    const dpMap: Record<number, any[]> = {};
                    (docP || []).forEach((p: any) => {
                        if (!dpMap[p.doctor_id]) dpMap[p.doctor_id] = [];
                        dpMap[p.doctor_id].push(p);
                    });
                    setDoctorPeriods(dpMap);
                } catch { }
                try {
                    const allCrossPers = await (window as any).api.getPersonnel?.(false, 'all');
                    if (Array.isArray(allCrossPers)) setCrossDeptPersonnel(allCrossPers);
                } catch { }
                try {
                    const rotVal = await (window as any).api.getSetting?.('itw_rotation_pattern');
                    if (rotVal) {
                        const parsed = JSON.parse(rotVal);
                        if (Array.isArray(parsed) && parsed.length > 0) setItwRotationPhases(parsed);
                    }
                } catch { }
                try {
                    const overridesVal = await (window as any).api.getSetting?.('itw_phase_dept_overrides');
                    if (overridesVal) {
                        const parsed = JSON.parse(overridesVal);
                        if (parsed && typeof parsed === 'object') setPhaseOverrides(parsed);
                    }
                } catch { }
                try {
                    const assigns = await (window as any).api.getItwPhaseAssignments?.();
                    if (Array.isArray(assigns)) setPhaseAssignments(assigns);
                } catch { }
                try {
                    const dutyR = await (window as any).api.getItwDutyRoster?.(yearNum);
                    if (Array.isArray(dutyR)) setItwDutyRoster(dutyR);
                } catch { }
                try {
                    const dept = departmentName || '1. Abteilung';
                    const getDeptOrGlobal = async (key: string) => {
                        const deptVal = await (window as any).api.getSetting(`${key}_${dept}`);
                        if (deptVal !== null && deptVal !== undefined) return deptVal;
                        return await (window as any).api.getSetting(key);
                    };
                    setShowWeekendShifts((await getDeptOrGlobal('show_weekend_shifts')) === 'true');
                    setWeekendFridayDay((await getDeptOrGlobal('weekend_friday_day')) === 'true');
                    setWeekendFridayNight((await getDeptOrGlobal('weekend_friday_night')) === 'true');
                    setWeekendSaturdayDay((await getDeptOrGlobal('weekend_saturday_day')) !== 'false');
                    setWeekendSaturdayNight((await getDeptOrGlobal('weekend_saturday_night')) !== 'false');
                    setWeekendSundayDay((await getDeptOrGlobal('weekend_sunday_day')) !== 'false');
                    setWeekendSundayNight((await getDeptOrGlobal('weekend_sunday_night')) !== 'false');
                    setWeekendHolidayDay((await getDeptOrGlobal('weekend_holiday_day')) === 'true');
                    setWeekendHolidayNight((await getDeptOrGlobal('weekend_holiday_night')) === 'true');
                } catch { }
                try {
                    const itwTagVal = await (window as any).api.getSetting(`feature_itw_count_as_tag_${departmentName}`);
                    setFeatureItwCountAsTag(itwTagVal === 'true' || itwTagVal === true || itwTagVal === '1');
                    const dynNightVal = await (window as any).api.getSetting(`feature_dynamic_night_quota_${departmentName}`);
                    setFeatureDynamicNightQuota(dynNightVal === 'true' || dynNightVal === true || dynNightVal === '1');
                    const [pwEn, pwNT, pwNN, pwTT, pwTN] = await Promise.all([
                        (window as any).api.getSetting(`feature_prev_shift_warning_${departmentName}`),
                        (window as any).api.getSetting(`prev_shift_warn_nacht_tag_${departmentName}`),
                        (window as any).api.getSetting(`prev_shift_warn_nacht_nacht_${departmentName}`),
                        (window as any).api.getSetting(`prev_shift_warn_tag_tag_${departmentName}`),
                        (window as any).api.getSetting(`prev_shift_warn_tag_nacht_${departmentName}`),
                    ]);
                    setPrevShiftWarningRules({
                        enabled: pwEn === 'true' || pwEn === true || pwEn === '1',
                        nachtToTag: pwNT === null || pwNT === undefined ? true : (pwNT === 'true' || pwNT === true || pwNT === '1'),
                        nachtToNacht: pwNN === null || pwNN === undefined ? true : (pwNN === 'true' || pwNN === true || pwNN === '1'),
                        tagToTag: pwTT === 'true' || pwTT === true || pwTT === '1',
                        tagToNacht: pwTN === 'true' || pwTN === true || pwTN === '1',
                    });
                } catch { }
                try {
                    const feat = await (window as any).api.getSetting(`feature_old_rtw_shifts_${departmentName}`);
                    setFeatureOldRtwShifts(feat === 'true' || feat === true);
                    const featOldCalc = await (window as any).api.getSetting(`feature_old_rtw_calc_${departmentName}`);
                    setFeatureOldRtwCalc(featOldCalc === 'true' || featOldCalc === true);
                    const defOldYears = await (window as any).api.getSetting(`old_rtw_default_years_${departmentName}`);
                    setOldRtwDefaultYears(Math.max(1, Number(defOldYears) || 1));
                    const featCarry = await (window as any).api.getSetting(`feature_year_carryover_${departmentName}`);
                    setFeatureYearCarryover(featCarry === 'true' || featCarry === true);
                    const carryList = await (window as any).api.getYearCarryovers?.(yearNum);
                    if (Array.isArray(carryList)) {
                        const cMap: Record<number, { shifts: number; tag: number; nacht: number; weekend: number; oldShifts?: number | null; oldTag?: number; oldNacht?: number }> = {};
                        carryList.forEach((c: any) => {
                            cMap[Number(c.person_id)] = {
                                shifts: Number(c.carryover_shifts) || 0,
                                tag: Number(c.carryover_tag) || 0,
                                nacht: Number(c.carryover_nacht) || 0,
                                weekend: Number(c.carryover_weekend) || 0,
                                oldShifts: c.carryover_old_shifts !== null && c.carryover_old_shifts !== undefined ? Number(c.carryover_old_shifts) : null,
                                oldTag: Number(c.carryover_old_tag) || 0,
                                oldNacht: Number(c.carryover_old_nacht) || 0
                            };
                        });
                        setYearCarryovers(cMap);
                    }
                } catch { }
            } catch { }
        };
        (window as any).api?.onSettingsUpdated?.(reloadVehiclesAndSettings);
        (window as any).api?.onVehiclesUpdated?.(reloadVehiclesAndSettings);
        (window as any).api?.onItwDoctorsUpdated?.(reloadVehiclesAndSettings);
        (window as any).api?.onYearCarryoversUpdated?.(reloadVehiclesAndSettings);
        return () => { 
            (window as any).api?.offSettingsUpdated?.(reloadVehiclesAndSettings); 
            (window as any).api?.offVehiclesUpdated?.(reloadVehiclesAndSettings);
            (window as any).api?.offItwDoctorsUpdated?.(reloadVehiclesAndSettings);
            (window as any).api?.offYearCarryoversUpdated?.(reloadVehiclesAndSettings);
        };
    }, [year, departmentName]);

    // In Folgejahren (z. B. 2027 nach 2026) automatisch offene Rest-Altschichten aus dem Vorjahr ermitteln,
    // falls für das Zieljahr noch kein expliziter Übertrag mit Rest-Altschichten gespeichert wurde.
    useEffect(() => {
        let cancelled = false;
        const minPlanningYear = availableYears.length > 0 ? Math.min(...availableYears) : year;
        const isSubsequentYear = year > minPlanningYear;

        if (!isSubsequentYear || !featureOldRtwShifts || !featureOldRtwCalc || !featureYearCarryover) {
            setPrevYearOldRemainingMap({});
            return;
        }

        const hasExplicitOldOverrides = Object.values(yearCarryovers || {}).some(
            (c) => c && c.oldShifts !== null && c.oldShifts !== undefined
        );
        if (hasExplicitOldOverrides) {
            setPrevYearOldRemainingMap({});
            return;
        }

        (async () => {
            try {
                const list = await calculateYearEndCarryovers(year - 1, departmentName || '1. Abteilung', year);
                if (cancelled || !Array.isArray(list)) return;
                const map: Record<number, { oldShifts: number; oldTag: number; oldNacht: number }> = {};
                list.forEach((c) => {
                    map[c.personId] = {
                        oldShifts: c.remainingOldTotal,
                        oldTag: c.remainingOldTag,
                        oldNacht: c.remainingOldNacht,
                    };
                });
                setPrevYearOldRemainingMap(map);
            } catch {
                if (!cancelled) setPrevYearOldRemainingMap({});
            }
        })();

        return () => { cancelled = true; };
    }, [year, availableYears, departmentName, featureOldRtwShifts, featureOldRtwCalc, featureYearCarryover, yearCarryovers]);

    // Synchronisiere currentMonth mit window-Objekt für Dienstplan
    useEffect(() => {
        (window as any).rdPlanMonth = currentMonth;
        window.dispatchEvent(new CustomEvent('rdplan-month-changed', { detail: { month: currentMonth } }));
    }, [currentMonth]);

    // Intelligenter Sync: Nur updaten, wenn sich wirklich was geändert hat UND wir nicht gerade lokal updaten
    useEffect(() => {
        if (!roster || isUpdating) return; // Skip während lokaler Updates

        // Nur synchronisieren, wenn der Parent-State sich wirklich geändert hat
        const currentKeys = Object.keys(localRoster);
        const newKeys = Object.keys(roster);
        const hasChanged = currentKeys.length !== newKeys.length ||
            newKeys.some(key => JSON.stringify(localRoster[key]) !== JSON.stringify(roster[key]));

        if (hasChanged) {
            setLocalRoster({ ...roster });
        }
    }, [roster, localRoster, isUpdating]);

    // Übernehme RTW Namen aus Fahrzeugliste
    useEffect(() => {
        setRtwNames((rtwVehicles || []).map(v => v.name || ''));
    }, [rtwVehicles]);

    useEffect(() => {
        const daysInMonth = new Date(year, currentMonth + 1, 0).getDate();
        const daysArr: { date: string; weekday: string; day: number; dayOfYear: number }[] = [];
        let base = 0;
        for (let m = 0; m < currentMonth; ++m) base += new Date(year, m + 1, 0).getDate();
        for (let d = 1; d <= daysInMonth; ++d) {
            const idx = base + (d - 1);
            const local = new Date(year, currentMonth, d);
            // Determine department day using deptPatternSeqs (gültig-ab + 21er Modulo)
            let depDay: string | undefined = undefined;
            if (Array.isArray(deptPatternSeqs) && deptPatternSeqs.length > 0) {
                const iso = new Date(Date.UTC(year, currentMonth, d)).toISOString().slice(0, 10);
                const seqs = [...deptPatternSeqs].sort((a, b) => a.startDate.localeCompare(b.startDate));
                let active = seqs[0];
                for (const s of seqs) { if (s.startDate <= iso) active = s; else break; }
                const start = new Date((active?.startDate || '1970-01-01') + 'T00:00:00Z');
                const cur = new Date(iso + 'T00:00:00Z');
                const diffDays = Math.floor((cur.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
                const pat = active?.pattern || [];
                depDay = pat.length ? pat[((diffDays % 21) + 21) % 21] : undefined;
            } else if (shiftPattern && shiftPattern.length) {
                depDay = shiftPattern[(idx % shiftPattern.length)];
            }
            // Nur Tage der eingestellten Abteilung anzeigen
            if (depDay !== undefined && String(department) === depDay) {
                const iso = new Date(Date.UTC(year, currentMonth, d)).toISOString().slice(0, 10);
                const weekday = local.toLocaleDateString('de-DE', { weekday: 'short' });
                daysArr.push({ date: iso, weekday, day: d, dayOfYear: idx });
            }
        }
        setDays(daysArr);
    }, [currentMonth, year, department, shiftPattern, JSON.stringify(deptPatternSeqs)]);

    // Feiertage bei Jahreswechsel neu laden
    useEffect(() => {
        (async () => {
            try {
                const list = await (window as any).api.getHolidaysForYear?.(year);
                const s = new Set<string>((list || []).map((h: any) => String(h.date)));
                setHolidays(s);
            } catch { }
        })();
    }, [year]);

    // Cleanup effect für Debounce-Timeout
    useEffect(() => {
        return () => {
            if (updateTimeout) clearTimeout(updateTimeout);
        };
    }, [updateTimeout]);

    const getDutyCodeForDate = useCallback((key: string, date: string): string => {
        try {
            const vLocal = (localRoster as any)?.[key]?.[date]?.value;
            const vGlobal = (roster as any)?.[key]?.[date]?.value;
            return (vLocal ?? vGlobal ?? '') as string;
        } catch { return ''; }
    }, [localRoster, roster]);

    const allowedByAuswertung = useCallback((code: string, desired: 'tag' | 'nacht' | '24h' | 'any'): boolean => {
        // Wenn kein Dienstcode vorhanden ist, ist die Person nicht verfügbar
        if (!code || code.trim() === '') {
            return false;
        }

        const evalMode = auswertungByType[code] || 'off';

        // Wenn der Auswertungsmodus 'off' oder 'itw' ist, ist die Person für RTW/NEF nicht verfügbar
        if (evalMode === 'off' || evalMode === 'itw') {
            return false;
        }

        if (desired === 'any') return true;
        if (desired === 'tag') return (evalMode === 'tag' || evalMode === '24h');
        if (desired === 'nacht') return (evalMode === 'nacht' || evalMode === '24h');
        if (desired === '24h') return evalMode === '24h';
        return false;
    }, [auswertungByType]);

    const isEligibleOnDate = useCallback((p: any, dateStr: string) => {
        const isUe50 = (p as any).ue50Monthly ? !!(p as any).ue50Monthly[currentMonth] : !!ue50MonthlyMap[p.id]?.[currentMonth];
        if (featureAutoUe50 && p.birthDate && !isUe50 && isTurnedFiftyOnDate(p.birthDate, dateStr)) {
            return false;
        }
        return true;
    }, [currentMonth, ue50MonthlyMap, featureAutoUe50]);

    const getAssignedValueFor = useCallback((date: string, slotId: string): string => {
        const mergedKeys = Array.from(new Set([...(Object.keys(localRoster || {})), ...(Object.keys(roster || {}))]));
        let foundMatch = false;
        for (const key of mergedKeys) {
            const entry = ((localRoster as any)?.[key]?.[date]) || ((roster as any)?.[key]?.[date]);
            if (!entry) continue;
            const t = String(entry.type || '');
            if (t === slotId) {
                foundMatch = true;
                if (key.startsWith('p_')) return `p:${key.slice(2)}`;
                if (key.startsWith('a_')) return `a:${key.slice(2)}`;
                if (key.startsWith('g_')) return `g:${key.slice(2)}`;
                if (key.startsWith('d_')) return `d:${key.slice(2)}`;
                return `p:${key}`;
            }
        }
        return '';
    }, [localRoster, roster]);

    type VehiclePositionRow = { positionName: string; sort: number };
    const [rtwPositionsMap, setRtwPositionsMap] = useState<Record<number, VehiclePositionRow[]>>({});
    const [nefPositionsMap, setNefPositionsMap] = useState<Record<number, VehiclePositionRow[]>>({});

    useEffect(() => {
        let cancelled = false;
        (async () => {
            const rtw: Record<number, VehiclePositionRow[]> = {};
            for (const v of rtwVehicles || []) {
                try {
                    const positions = await (window as any).api.getVehiclePositions?.('rtw', v.id) || [];
                    rtw[v.id] = positions.sort((a: VehiclePositionRow, b: VehiclePositionRow) => a.sort - b.sort);
                } catch { /* ignore */ }
            }
            const nef: Record<number, VehiclePositionRow[]> = {};
            for (const v of nefVehicles || []) {
                try {
                    const positions = await (window as any).api.getVehiclePositions?.('nef', v.id) || [];
                    nef[v.id] = positions.sort((a: VehiclePositionRow, b: VehiclePositionRow) => a.sort - b.sort);
                } catch { /* ignore */ }
            }
            if (!cancelled) {
                setRtwPositionsMap(rtw);
                setNefPositionsMap(nef);
            }
        })();
        return () => { cancelled = true; };
    }, [rtwVehicles, nefVehicles]);

    const buildDepartmentDaysForMonth = useCallback((monthIndex: number): string[] => {
        const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
        const dates: string[] = [];
        let base = 0;
        for (let m = 0; m < monthIndex; ++m) base += new Date(year, m + 1, 0).getDate();
        for (let d = 1; d <= daysInMonth; ++d) {
            const idx = base + (d - 1);
            let depDay: string | undefined;
            if (Array.isArray(deptPatternSeqs) && deptPatternSeqs.length > 0) {
                const iso = new Date(Date.UTC(year, monthIndex, d)).toISOString().slice(0, 10);
                const seqs = [...deptPatternSeqs].sort((a, b) => a.startDate.localeCompare(b.startDate));
                let active = seqs[0];
                for (const s of seqs) { if (s.startDate <= iso) active = s; else break; }
                const start = new Date((active?.startDate || '1970-01-01') + 'T00:00:00Z');
                const cur = new Date(iso + 'T00:00:00Z');
                const diffDays = Math.floor((cur.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
                const pat = active?.pattern || [];
                depDay = pat.length ? pat[((diffDays % 21) + 21) % 21] : undefined;
            } else if (shiftPattern && shiftPattern.length) {
                depDay = shiftPattern[(idx % shiftPattern.length)];
            }
            if (depDay !== undefined && String(department) === depDay) {
                dates.push(new Date(Date.UTC(year, monthIndex, d)).toISOString().slice(0, 10));
            }
        }
        return dates;
    }, [year, department, shiftPattern, deptPatternSeqs]);

    const collectEmptySlotsForMonth = useCallback((
        monthIndex: number,
        rtwMap: Record<number, VehiclePositionRow[]>,
        nefMap: Record<number, VehiclePositionRow[]>
    ): string[] => {
        const monthDays = buildDepartmentDaysForMonth(monthIndex);
        const emptySlots: string[] = [];

        for (const iso of monthDays) {
            for (let rIdx = 0; rIdx < (rtwVehicles || []).length; rIdx++) {
                const v = rtwVehicles[rIdx];
                const isReserve = v.category === 'reserve';
                const dayStatus = isVehicleActiveOnDate(
                    iso,
                    rtwVehiclePeriods[v.id] || [],
                    (vehicleSpecialDays || []).filter((s: any) => (s.vehicleType || 'rtw') === 'rtw' && Number(s.vehicleId) === Number(v.id)),
                    isReserve
                );
                if (!dayStatus.active) continue;

                const showTag = dayStatus.shiftMode !== 'nacht';
                const showNacht = dayStatus.shiftMode !== 'tag';

                const positions = rtwMap[v.id] || [];

                if (showTag) {
                    for (let pIdx = 0; pIdx < Math.min(2, positions.length); pIdx++) {
                        const pos = positions[pIdx];
                        const slotId = `rtw${rIdx + 1}_tag_${pIdx + 1}`;
                        const value = getAssignedValueFor(iso, slotId);
                        if (!value || value.trim() === '') {
                            const dt = new Date(iso + 'T00:00:00');
                            const label = dt.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
                            const posName = pos.positionName.replace(/\s+\d+$/, '');
                            emptySlots.push(`${label}: ${v.name || `RTW ${rIdx + 1}`} ${posName} Tag`);
                        }
                    }
                }

                if (showNacht) {
                    for (let pIdx = 0; pIdx < Math.min(2, positions.length); pIdx++) {
                        const pos = positions[pIdx];
                        const slotId = `rtw${rIdx + 1}_nacht_${pIdx + 1}`;
                        const value = getAssignedValueFor(iso, slotId);
                        if (!value || value.trim() === '') {
                            const dt = new Date(iso + 'T00:00:00');
                            const label = dt.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
                            const posName = pos.positionName.replace(/\s+\d+$/, '');
                            emptySlots.push(`${label}: ${v.name || `RTW ${rIdx + 1}`} ${posName} Nacht`);
                        }
                    }
                }
            }

            for (let nIdx = 0; nIdx < (nefVehicles || []).length; nIdx++) {
                const v = nefVehicles[nIdx];
                const isReserve = v.category === 'reserve';
                const isPeriodActive = isVehicleActiveOnDate(
                    iso,
                    nefVehiclePeriods[v.id] || [],
                    (vehicleSpecialDays || []).filter((s: any) => (s.vehicleType || 'nef') === 'nef' && Number(s.vehicleId) === Number(v.id)),
                    isReserve
                ).active;
                if (!isPeriodActive) continue;

                const positions = nefMap[v.id] || [];
                if (positions.length === 0) continue;

                const slotId = `nef${nIdx + 1}_assist`;
                const value = getAssignedValueFor(iso, slotId);
                if (!value || value.trim() === '') {
                    const dt = new Date(iso + 'T00:00:00');
                    const label = dt.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
                    const posName = positions[0].positionName.replace(/\s+\d+$/, '');
                    emptySlots.push(`${label}: ${v.name || `NEF ${nIdx + 1}`} ${posName}`);
                }
            }
        }

        return emptySlots;
    }, [buildDepartmentDaysForMonth, rtwVehicles, nefVehicles, rtwActivations, nefActivations, rtwVehiclePeriods, nefVehiclePeriods, vehicleSpecialDays, getAssignedValueFor]);

    useEffect(() => {
        const flags = Array.from({ length: 12 }, (_, i) =>
            collectEmptySlotsForMonth(i, rtwPositionsMap, nefPositionsMap).length > 0
        );
        setMonthsWithEmptySlots(flags);
    }, [collectEmptySlotsForMonth, rtwPositionsMap, nefPositionsMap, localRoster, roster]);

    const loadVehiclePositionMaps = useCallback(async () => {
        const rtw: Record<number, VehiclePositionRow[]> = {};
        for (const v of rtwVehicles || []) {
            try {
                const positions = await (window as any).api.getVehiclePositions?.('rtw', v.id) || [];
                rtw[v.id] = positions.sort((a: VehiclePositionRow, b: VehiclePositionRow) => a.sort - b.sort);
            } catch { /* ignore */ }
        }
        const nef: Record<number, VehiclePositionRow[]> = {};
        for (const v of nefVehicles || []) {
            try {
                const positions = await (window as any).api.getVehiclePositions?.('nef', v.id) || [];
                nef[v.id] = positions.sort((a: VehiclePositionRow, b: VehiclePositionRow) => a.sort - b.sort);
            } catch { /* ignore */ }
        }
        return { rtw, nef };
    }, [rtwVehicles, nefVehicles]);

    const toggleReleased = useCallback(async () => {
        if (!canWrite || isBusy) return;
        const newVal = !releasedMonths[currentMonth];

        if (newVal) {
            let rtwMap = rtwPositionsMap;
            let nefMap = nefPositionsMap;
            if (Object.keys(rtwMap).length === 0 && (rtwVehicles || []).length > 0) {
                const loaded = await loadVehiclePositionMaps();
                rtwMap = loaded.rtw;
                nefMap = loaded.nef;
            }

            const emptySlots = collectEmptySlotsForMonth(currentMonth, rtwMap, nefMap);
            if (emptySlots.length > 0) {
                const maxShow = 10;
                const preview = emptySlots.slice(0, maxShow).join('\n');
                const more = emptySlots.length > maxShow ? `\n... und ${emptySlots.length - maxShow} weitere` : '';
                alert(
                    `Hinweis: Folgende Positionen sind nicht besetzt:\n\n${preview}${more}\n\n` +
                    'Die Freigabe wird trotzdem gespeichert. Der Monat wird gelb markiert, solange Lücken bestehen.'
                );
            }

            const monthDays = buildDepartmentDaysForMonth(currentMonth);
            const unavailableAssignments: string[] = [];

            for (const iso of monthDays) {
                for (let rIdx = 0; rIdx < (rtwVehicles || []).length; rIdx++) {
                    const v = rtwVehicles[rIdx];
                    const isReserve = v.category === 'reserve';
                    const dayStatus = isVehicleActiveOnDate(
                        iso,
                        rtwVehiclePeriods[v.id] || [],
                        (vehicleSpecialDays || []).filter((s: any) => (s.vehicleType || 'rtw') === 'rtw' && Number(s.vehicleId) === Number(v.id)),
                        isReserve
                    );
                    if (!dayStatus.active) continue;

                    const positions = rtwMap[v.id] || [];

                    for (let pIdx = 0; pIdx < positions.length; pIdx++) {
                        const pos = positions[pIdx];
                        const slotId = `rtw${rIdx + 1}_tag_${pIdx + 1}`;
                        const value = getAssignedValueFor(iso, slotId);

                        if (value && value.startsWith('p:')) {
                            const personId = value.replace('p:', '');
                            const key = `p_${personId}`;
                            const dutyCode = getDutyCodeForDate(key, iso);
                            const allowed = allowedByAuswertung(dutyCode, 'tag');

                            if (!allowed) {
                                const person = personnel.find(p => p.id === Number(personId));
                                const dt = new Date(iso + 'T00:00:00');
                                const label = dt.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
                                const posName = pos.positionName.replace(/\s+\d+$/, '');
                                unavailableAssignments.push(`${label}: ${person?.name || personId} bei ${v.name || `RTW ${rIdx + 1}`} ${posName} Tag`);
                            }
                        }
                    }

                    for (let pIdx = 0; pIdx < positions.length; pIdx++) {
                        const pos = positions[pIdx];
                        const slotId = `rtw${rIdx + 1}_nacht_${pIdx + 1}`;
                        const value = getAssignedValueFor(iso, slotId);

                        if (value && value.startsWith('p:')) {
                            const personId = value.replace('p:', '');
                            const key = `p_${personId}`;
                            const dutyCode = getDutyCodeForDate(key, iso);
                            const allowed = allowedByAuswertung(dutyCode, 'nacht');

                            if (!allowed) {
                                const person = personnel.find(p => p.id === Number(personId));
                                const dt = new Date(iso + 'T00:00:00');
                                const label = dt.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
                                const posName = pos.positionName.replace(/\s+\d+$/, '');
                                unavailableAssignments.push(`${label}: ${person?.name || personId} bei ${v.name || `RTW ${rIdx + 1}`} ${posName} Nacht`);
                            }
                        }
                    }
                }

                for (let nIdx = 0; nIdx < (nefVehicles || []).length; nIdx++) {
                    const v = nefVehicles[nIdx];
                    const isReserve = v.category === 'reserve';
                    const isPeriodActive = isVehicleActiveOnDate(
                        iso,
                        nefVehiclePeriods[v.id] || [],
                        (vehicleSpecialDays || []).filter((s: any) => (s.vehicleType || 'nef') === 'nef' && Number(s.vehicleId) === Number(v.id)),
                        isReserve
                    ).active;
                    if (!isPeriodActive) continue;

                    const positions = nefMap[v.id] || [];
                    if (positions.length === 0) continue;

                    const slotId = `nef${nIdx + 1}_assist`;
                    const value = getAssignedValueFor(iso, slotId);
                    if (value && value.startsWith('p:')) {
                        const personId = value.replace('p:', '');
                        const key = `p_${personId}`;
                        const dutyCode = getDutyCodeForDate(key, iso);
                        const shift = v.occupancy_mode === '24h' ? '24h' : 'tag';
                        const allowed = allowedByAuswertung(dutyCode, shift);

                        if (!allowed) {
                            const person = personnel.find(p => p.id === Number(personId));
                            const dt = new Date(iso + 'T00:00:00');
                            const label = dt.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
                            const posName = positions[0].positionName.replace(/\s+\d+$/, '');
                            unavailableAssignments.push(`${label}: ${person?.name || personId} bei ${v.name || `NEF ${nIdx + 1}`} ${posName}`);
                        }
                    }
                }
            }

            if (unavailableAssignments.length > 0) {
                const maxShow = 10;
                const preview = unavailableAssignments.slice(0, maxShow).join('\n');
                const more = unavailableAssignments.length > maxShow ? `\n... und ${unavailableAssignments.length - maxShow} weitere` : '';
                alert(`Freigabe nicht möglich!\n\nFolgende Personen sind nicht verfügbar:\n\n${preview}${more}`);
                return;
            }
        }

        const key = rosterReleasedSettingKey(year, currentMonth, departmentName);
        try {
            await (window as any).api.setSetting(key, newVal ? '1' : '0');
            setReleasedMonths(prev => {
                const next = [...prev];
                next[currentMonth] = newVal;
                return next;
            });
        } catch (e) { console.warn('Failed to save released status', e); }
    }, [
        releasedMonths,
        currentMonth,
        year,
        departmentName,
        rtwPositionsMap,
        nefPositionsMap,
        rtwVehicles,
        nefVehicles,
        loadVehiclePositionMaps,
        collectEmptySlotsForMonth,
        buildDepartmentDaysForMonth,
        rtwActivations,
        nefActivations,
        getAssignedValueFor,
        getDutyCodeForDate,
        allowedByAuswertung,
        personnel,
    ]);

    const personNameById = useMemo(() => {
        const map = new Map<number, string>();
        const myDept = normalizeDeptCode(departmentName || department);
        const add = (list: any[] | undefined, isCrossDept = false) => {
            (list || []).forEach(p => {
                if (p?.id != null && p.name) {
                    const id = Number(p.id);
                    const pDept = p.department ? normalizeDeptCode(p.department) : '';
                    const isForeign = isCrossDept && pDept && myDept && pDept !== myDept;
                    const label = isForeign && pDept ? `${p.name} [${pDept}. Abt.]` : String(p.name);
                    map.set(id, label);
                }
            });
        };
        add(crossDeptPersonnel, true);
        add(personnelLookup);
        add(personnel);
        return map;
    }, [crossDeptPersonnel, personnelLookup, personnel, departmentName, department]);

    const allCombinedPersonnel = useMemo(() => {
        const map = new Map<number, any>();
        const merge = (p: any) => {
            if (!p || p.id == null) return;
            const id = Number(p.id);
            const prev = map.get(id);
            map.set(id, prev ? { ...prev, ...p, department: p.department || prev.department } : p);
        };
        (crossDeptPersonnel || []).forEach(merge);
        (personnelLookup || []).forEach(merge);
        (personnel || []).forEach(merge);
        return Array.from(map.values());
    }, [crossDeptPersonnel, personnelLookup, personnel]);

    const findPersonLabelByValue = useCallback((val: string) => {
        if (!val) return '';
        try {
            const [t, idStr] = val.split(':');
            const id = Number(idStr);
            if (t === 'p') {
                const fromMap = personNameById.get(id);
                if (fromMap) return fromMap;
                const p = personnel.find(x => x.id === id);
                return p ? `${p.name}` : `Person ${id}`;
            }
            if (t === 'a') {
                const a = azubis.find(x => x.id === id);
                return a ? `${a.name}` : `Azubi ${id}`;
            }
            if (t === 'd') {
                const d = itwDoctors.find(x => x.id === id);
                if (d) {
                    return [d.title, d.vorname, d.name].filter(Boolean).join(' ') || d.name;
                }
                return `Arzt ${id}`;
            }
            if (t === 'g') {
                const g = guests.find(x => x.id === id);
                return g ? `(Gast) ${g.name}` : `Gast ${id}`;
            }
        } catch { /* ignore */ }
        return val;
    }, [personNameById, personnel, azubis, itwDoctors, guests]);

    const pushUndoEntry = useCallback((entry: AssignmentUndoEntry) => {
        if (!entry.slotId || entry.previousValue === entry.nextValue) return;
        setUndoStack(prev => {
            const next = [...prev, entry];
            return next.length > 2000 ? next.slice(next.length - 2000) : next;
        });
        setRedoStack([]);
    }, []);

    const handleAssign = useCallback(async (date: string, dayIdx: number, value: string, slotId?: string) => {
        if (!canWrite || isBusy) return;
        if (!value) return;
        if (slotId) {
            const currentValue = getAssignedValueFor(date, slotId);
            if (currentValue === value) return;
            if (!isApplyingUndoRef.current && value.startsWith('p:')) {
                const warn = checkPrevRtwShiftWarning({
                    personKey: `p_${value.slice(2)}`,
                    personLabel: findPersonLabelByValue(value),
                    date,
                    targetSlotId: slotId,
                    roster,
                    localRoster,
                    rules: prevShiftWarningRules,
                    rtwVehicles,
                    department,
                    shiftPattern,
                    deptPatternSeqs,
                });
                if (warn && !window.confirm(warn.message)) {
                    return;
                }
            }
            if (!isApplyingUndoRef.current) {
                pushUndoEntry({
                    date,
                    slotId,
                    previousValue: currentValue,
                    nextValue: value,
                    ts: Date.now()
                });
            }
        }
        const [t, idStr] = value.split(':');
        const pid = Number(idStr);
        const ptype = t === 'a' ? 'azubi' : (t === 'd' ? 'doctor' : (t === 'g' ? 'guest' : 'person'));
        try {
            // 1. Blockiere Parent-Updates während unseres lokalen Updates
            setIsUpdating(true);

            // 2. Sofortiges optimistisches UI-Update (verhindert Flackern)
            const key = ptype === 'person' ? `p_${pid}` : (ptype === 'azubi' ? `a_${pid}` : (ptype === 'guest' ? `g_${pid}` : `d_${pid}`));

            setLocalRoster(prev => {
                const newState = { ...prev };

                // Entferne alle anderen Personen aus dem Ziel-Slot (slotId) an diesem Tag
                if (slotId) {
                    Object.keys(newState).forEach(personKey => {
                        if (personKey !== key && newState[personKey][date]?.type === slotId) {
                            newState[personKey] = {
                                ...newState[personKey],
                                [date]: { ...(newState[personKey][date] || {}), type: '' }
                            };
                        }
                    });
                }

                // Aktualisiere die Ziel-Person
                const currentPersonState = newState[key] || {};
                const dayEntry = { ...(currentPersonState[date] || {}), type: slotId || '' };
                newState[key] = { ...currentPersonState, [date]: dayEntry };

                return newState;
            });

            // Force UI update
            setForceUpdateCounter(prev => prev + 1);

            // Debounced Backend-Call
            if (updateTimeout) clearTimeout(updateTimeout);

            const timeout = setTimeout(async () => {
                await (window as any).api.assignSlot({ personId: pid, personType: ptype, date, slotType: slotId || '' });

                if (onRosterChanged) onRosterChanged();

                setTimeout(() => setIsUpdating(false), 100);
            }, 300); // 300ms Debounce

            setUpdateTimeout(timeout);

            if (onEntryAssigned) onEntryAssigned(key, date, (localRoster[key]?.[date]?.value || ''), slotId || '');
        } catch (e) {
            setIsUpdating(false);
        }
    }, [canWrite, isBusy, roster, localRoster, updateTimeout, onRosterChanged, onEntryAssigned, getAssignedValueFor, pushUndoEntry, prevShiftWarningRules, findPersonLabelByValue, rtwVehicles, department, shiftPattern, deptPatternSeqs]);
    const clearAssignedForDate = async (slotId: string, date: string) => {
        if (!canWrite || isBusy) return;
        const currentVal = getAssignedValueFor(date, slotId);
        if (!currentVal) return;
        try {
            if (!isApplyingUndoRef.current) {
                pushUndoEntry({
                    date,
                    slotId,
                    previousValue: currentVal,
                    nextValue: '',
                    ts: Date.now()
                });
            }
            const [t, idStr] = currentVal.split(':');
            const pid = Number(idStr);
            const ptype = t === 'a' ? 'azubi' : (t === 'd' ? 'doctor' : (t === 'g' ? 'guest' : 'person'));
            await (window as any).api.assignSlot({ personId: pid, personType: ptype, date, slotType: '' });
            const key = ptype === 'person' ? `p_${pid}` : (ptype === 'azubi' ? `a_${pid}` : (ptype === 'guest' ? `g_${pid}` : `d_${pid}`));
            setLocalRoster(prev => {
                const before = prev[key] || {} as any;
                const dayEntry = { ...(before[date] || {}) } as any;
                // Immutable removal of type property
                const { type, ...cleanDayEntry } = dayEntry;
                const newPersonState = { ...before, [date]: cleanDayEntry };
                return { ...prev, [key]: newPersonState };
            });
            if (onEntryAssigned) onEntryAssigned(key, date, (localRoster[key]?.[date]?.value || ''), '');
            if (onRosterChanged) onRosterChanged();
        } catch (e) {
            // Silently ignore errors
        }
    };

    const undoLastAssignmentChange = useCallback(async () => {
        if (!canWrite || isBusy) return;
        if (undoStack.length === 0) return;

        const lastEntry = undoStack[undoStack.length - 1];
        setUndoStack(prev => prev.slice(0, -1));
        if (!lastEntry) return;

        try {
            isApplyingUndoRef.current = true;
            const currentVal = getAssignedValueFor(lastEntry.date, lastEntry.slotId);
            if (currentVal === lastEntry.previousValue) return;

            const parseAssignment = (val: string) => {
                if (!val) return null;
                const [t, idStr] = val.split(':');
                const pid = Number(idStr);
                if (!Number.isFinite(pid)) return null;
                const ptype = t === 'a' ? 'azubi' : (t === 'd' ? 'doctor' : (t === 'g' ? 'guest' : 'person'));
                const key = ptype === 'person' ? `p_${pid}` : (ptype === 'azubi' ? `a_${pid}` : (ptype === 'guest' ? `g_${pid}` : `d_${pid}`));
                return { pid, ptype, key };
            };

            const currentTarget = parseAssignment(currentVal);
            const previousTarget = parseAssignment(lastEntry.previousValue);

            setLocalRoster(prev => {
                const newState = { ...prev } as Record<string, Record<string, { value: string; type: string }>>;

                Object.keys(newState).forEach(personKey => {
                    const dayEntry = newState[personKey]?.[lastEntry.date];
                    if (!dayEntry || dayEntry.type !== lastEntry.slotId) return;
                    newState[personKey] = {
                        ...newState[personKey],
                        [lastEntry.date]: { ...(dayEntry as any), type: '' }
                    };
                });

                if (previousTarget) {
                    const currentPersonState = newState[previousTarget.key] || {};
                    const dayEntry = { ...(currentPersonState[lastEntry.date] || {}), type: lastEntry.slotId };
                    newState[previousTarget.key] = { ...currentPersonState, [lastEntry.date]: dayEntry };
                }

                return newState;
            });
            setForceUpdateCounter(prev => prev + 1);

            if (currentTarget) {
                await (window as any).api.assignSlot({
                    personId: currentTarget.pid,
                    personType: currentTarget.ptype,
                    date: lastEntry.date,
                    slotType: ''
                });
            }

            if (previousTarget) {
                await (window as any).api.assignSlot({
                    personId: previousTarget.pid,
                    personType: previousTarget.ptype,
                    date: lastEntry.date,
                    slotType: lastEntry.slotId
                });
            }

            if (onRosterChanged) onRosterChanged();
            setRedoStack(prev => {
                const next = [...prev, lastEntry];
                return next.length > 2000 ? next.slice(next.length - 2000) : next;
            });
        } catch {
            setUndoStack(prev => [...prev, lastEntry as AssignmentUndoEntry]);
        } finally {
            setTimeout(() => {
                isApplyingUndoRef.current = false;
            }, 0);
        }
    }, [canWrite, undoStack, getAssignedValueFor, onRosterChanged]);

    const handleAutoAssignAzubis = () => {
        if (!canWrite || isBusy) return;
        const summaries: ShiftSummary[] = [];

        const DateStrs: string[] = days.map(d => d.date);

        const isSlotTakenGlobally = (dateStr: string, slotId: string) => {
            return !!getAssignedValueFor(dateStr, slotId);
        };

        const isAzubiAssigned = (key: string, dateStr: string) => {
           const type = String((localRoster as any)?.[key]?.[dateStr]?.type ?? (roster as any)?.[key]?.[dateStr]?.type ?? '');
           return type.startsWith('rtw') || type.startsWith('nef') || type.startsWith('itw');
        };

        DateStrs.forEach(DateStr => {
            const dailyAzubisTag: typeof azubis = [];
            const dailyAzubisNacht: typeof azubis = [];
            
            azubis.forEach(a => {
                const key = `a_${a.id}`;
                if (isAzubiAssigned(key, DateStr)) return;
                
                const dutyCode = getDutyCodeForDate(key, DateStr);
                if (dutyCode && dutyCode.trim() !== '') {
                    const evalMode = auswertungByType[dutyCode];
                    if (evalMode === 'tag' || evalMode === '24h') dailyAzubisTag.push(a);
                    if (evalMode === 'nacht' || evalMode === '24h') dailyAzubisNacht.push(a);
                }
            });

            const processShift = (shift: 'tag' | 'nacht', candidates: typeof azubis) => {
                if (candidates.length === 0) return;
                
                const availableMaSlots: string[] = [];
                const availableAzSlots: string[] = [];
                const allAvailableFallbackSlots: { id: string; label: string }[] = [];

                (rtwVehicles || []).forEach((v, rIdx) => {
                    const isReserve = v.category === 'reserve';
                    const dayStatus = isVehicleActiveOnDate(
                        DateStr,
                        rtwVehiclePeriods[v.id] || [],
                        (vehicleSpecialDays || []).filter((s: any) => (s.vehicleType || 'rtw') === 'rtw' && Number(s.vehicleId) === Number(v.id)),
                        isReserve
                    );
                    if (!dayStatus.active) return;
                    if (shift === 'tag' && dayStatus.shiftMode === 'nacht') return;
                    if (shift === 'nacht' && dayStatus.shiftMode === 'tag') return;

                    const slot2 = shift === 'tag' ? `rtw${rIdx+1}_tag_2` : `rtw${rIdx+1}_nacht_2`;
                    const slot3 = shift === 'tag' ? `rtw${rIdx+1}_tag_3` : `rtw${rIdx+1}_nacht_3`;
                    
                    const taken2 = isSlotTakenGlobally(DateStr, slot2);
                    const taken3 = isSlotTakenGlobally(DateStr, slot3);

                    if (!taken2) availableMaSlots.push(slot2);
                    if (!taken3) availableAzSlots.push(slot3);
                    
                    if (!taken2) allAvailableFallbackSlots.push({ id: slot2, label: `${v.name} Maschinist` });
                    if (!taken3) allAvailableFallbackSlots.push({ id: slot3, label: `${v.name} Azubi` });
                });

                (nefVehicles || []).forEach((v, nIdx) => {
                    const isReserve = v.category === 'reserve';
                    const isPeriodActive = isVehicleActiveOnDate(
                        DateStr,
                        nefVehiclePeriods[v.id] || [],
                        (vehicleSpecialDays || []).filter((s: any) => (s.vehicleType || 'nef') === 'nef' && Number(s.vehicleId) === Number(v.id)),
                        isReserve
                    ).active;
                    if (!isPeriodActive) return;
                    const slotId = nIdx === 0 ? 'nef_azubi' : `nef${nIdx+1}_azubi`;
                    if (!isSlotTakenGlobally(DateStr, slotId)) allAvailableFallbackSlots.push({ id: slotId, label: `${v.name} Azubi` });
                });

                const assignments: ProposedAssignment[] = [];
                const conflicts: ConflictAzubi[] = [];

                candidates.forEach(a => {
                    const lj = getAzubiLehrjahrForDate(a, DateStr);
                    if (lj >= 2) {
                        if (availableMaSlots.length > 0) {
                            assignments.push({ azubiId: a.id, azubiName: `${a.name} ${a.vorname}`, lehrjahr: lj, proposedSlot: availableMaSlots.shift()! });
                        } else {
                            conflicts.push({ azubiId: a.id, azubiName: `${a.name} ${a.vorname}`, lehrjahr: lj, reason: 'Keine Maschinisten-Plätze mehr frei.' });
                        }
                    } else {
                        if (availableAzSlots.length > 0) {
                            assignments.push({ azubiId: a.id, azubiName: `${a.name} ${a.vorname}`, lehrjahr: lj, proposedSlot: availableAzSlots.shift()! });
                        } else {
                            conflicts.push({ azubiId: a.id, azubiName: `${a.name} ${a.vorname}`, lehrjahr: lj, reason: 'Keine regulären Azubi-Plätze mehr frei.' });
                        }
                    }
                });

                if (assignments.length > 0 || conflicts.length > 0) {
                    const usedSlots = assignments.map(x => x.proposedSlot);
                    const safeFallbacks = allAvailableFallbackSlots.filter(fb => !usedSlots.includes(fb.id));
                    summaries.push({
                        date: DateStr,
                        shift,
                        assignments,
                        conflicts,
                        availableFallbackSlots: safeFallbacks
                    });
                }
            };

            processShift('tag', dailyAzubisTag);
            processShift('nacht', dailyAzubisNacht);
        });

        if (summaries.length > 0) {
            setAzubiAutoState(summaries);
        } else {
            alert('Keine ungeplanten Azubis mit gültigen Dienstcodes für diesen Monat gefunden.');
        }
    };

    const handleConfirmAutoAssign = async (finalAssignments: { azubiId: number; date: string; slotId: string }[]) => {
        setAzubiAutoState(null);
        if (finalAssignments.length === 0) return;

        setIsUpdating(true);

        setLocalRoster(prev => {
            const newState = { ...prev };

            finalAssignments.forEach(assignment => {
                const key = `a_${assignment.azubiId}`;
                const date = assignment.date;
                const slotId = assignment.slotId;

                Object.keys(newState).forEach(personKey => {
                    if (personKey !== key && newState[personKey][date]?.type === slotId) {
                         newState[personKey] = {
                             ...newState[personKey],
                             [date]: { ...(newState[personKey][date] || {}), type: '' }
                         };
                    }
                });

                const currentPersonState = newState[key] || {};
                const dayEntry = { ...(currentPersonState[date] || {}), type: slotId };
                newState[key] = { ...currentPersonState, [date]: dayEntry };
            });

            return newState;
        });

        setForceUpdateCounter(prev => prev + 1);

        try {
            await Promise.all(finalAssignments.map(assignment => 
                (window as any).api.assignSlot({
                    personId: assignment.azubiId,
                    personType: 'azubi',
                    date: assignment.date,
                    slotType: assignment.slotId
                })
            ));
        } catch(e) { console.error('Bulk auto-assign failed', e); }

        if (onRosterChanged) onRosterChanged();
        setTimeout(() => setIsUpdating(false), 100);
    };

    const handleOpenItwAutoAssign = useCallback(() => {
        if (!canWrite || isBusy) return;
        const plans = buildItwMonthAutoAssignments({
            year,
            month: currentMonth,
            departmentId: department,
            departmentName,
            personnel,
            crossDeptPersonnel: allCombinedPersonnel,
            itwPatternSeqs,
            itwRotationPhases,
            phaseOverrides,
            assignments: phaseAssignments,
            holidays,
            localRoster,
            roster,
            itwDoctors,
            itwDutyRoster,
            auswertungByType,
            getAssignedValueFor
        });

        if (plans.length === 0) {
            alert('Keine ITW-Betriebstage im aktuellen Monat gefunden.');
            return;
        }

        setItwAutoPlans(plans);
        setIsItwAutoAssignOpen(true);
    }, [
        canWrite,
        isBusy,
        year,
        currentMonth,
        department,
        departmentName,
        personnel,
        allCombinedPersonnel,
        itwPatternSeqs,
        itwRotationPhases,
        phaseOverrides,
        phaseAssignments,
        holidays,
        localRoster,
        roster,
        itwDoctors,
        itwDutyRoster,
        auswertungByType,
        getAssignedValueFor
    ]);

    const handleApplyItwAutoAssign = useCallback(async (plans: ItwDayAutoPlan[]) => {
        if (!canWrite || isBusy) return;
        setIsItwAutoAssignOpen(false);
        if (!plans || plans.length === 0) return;

        setIsUpdating(true);
        try {
            const batchAssigns: { personId: number; personType: string; date: string; slotType: string }[] = [];
            const nextLocalRoster = { ...(localRoster || {}) };

            for (const plan of plans) {
                const date = plan.date;
                const slotUpdates: { slotId: string; nextVal: string }[] = [
                    { slotId: 'itw_row_1', nextVal: plan.proposedFzf.value },
                    { slotId: 'itw_row_2', nextVal: plan.proposedMa.value },
                    { slotId: 'itw_row_4', nextVal: plan.proposedDoctor.value }
                ];

                for (const { slotId, nextVal } of slotUpdates) {
                    const curVal = getAssignedValueFor(date, slotId);
                    if (curVal === nextVal) continue;

                    pushUndoEntry({
                        date,
                        slotId,
                        previousValue: curVal,
                        nextValue: nextVal,
                        ts: Date.now()
                    });

                    if (curVal) {
                        const [curT, curIdStr] = curVal.split(':');
                        const curPid = Number(curIdStr);
                        const curPtype = curT === 'a' ? 'azubi' : (curT === 'd' ? 'doctor' : (curT === 'g' ? 'guest' : 'person'));
                        const curKey = curPtype === 'person' ? `p_${curPid}` : (curPtype === 'azubi' ? `a_${curPid}` : (curPtype === 'guest' ? `g_${curPid}` : `d_${curPid}`));
                        if (nextLocalRoster[curKey]?.[date]?.type === slotId) {
                            nextLocalRoster[curKey] = {
                                ...nextLocalRoster[curKey],
                                [date]: { ...(nextLocalRoster[curKey][date] || {}), type: '' }
                            };
                        }
                        batchAssigns.push({ personId: curPid, personType: curPtype, date, slotType: '' });
                    }

                    if (nextVal) {
                        const [nextT, nextIdStr] = nextVal.split(':');
                        const nextPid = Number(nextIdStr);
                        const nextPtype = nextT === 'a' ? 'azubi' : (nextT === 'd' ? 'doctor' : (nextT === 'g' ? 'guest' : 'person'));
                        const nextKey = nextPtype === 'person' ? `p_${nextPid}` : (nextPtype === 'azubi' ? `a_${nextPid}` : (nextPtype === 'guest' ? `g_${nextPid}` : `d_${nextPid}`));
                        const currentPersonState = nextLocalRoster[nextKey] || {};
                        nextLocalRoster[nextKey] = {
                            ...currentPersonState,
                            [date]: { ...(currentPersonState[date] || {}), type: slotId }
                        };
                        batchAssigns.push({ personId: nextPid, personType: nextPtype, date, slotType: slotId });
                    }
                }
            }

            setLocalRoster(nextLocalRoster);
            setForceUpdateCounter(prev => prev + 1);

            for (const assign of batchAssigns) {
                await (window as any).api.assignSlot(assign);
            }

            if (onRosterChanged) onRosterChanged();
        } catch (e) {
            console.error('[MonthTabs] handleApplyItwAutoAssign failed:', e);
        } finally {
            setTimeout(() => setIsUpdating(false), 100);
        }
    }, [canWrite, isBusy, localRoster, getAssignedValueFor, pushUndoEntry, onRosterChanged]);

    const handleRefreshItwDoctors = useCallback(async () => {
        if (!canWrite || isBusy) return;
        setIsUpdating(true);
        try {
            let latestDoctors = itwDoctors;
            let latestDutyRoster = itwDutyRoster;
            try {
                const docs = await (window as any).api.getItwDoctors?.();
                if (Array.isArray(docs)) {
                    latestDoctors = docs;
                    setItwDoctors(docs);
                }
            } catch { }
            try {
                const dutyR = await (window as any).api.getItwDutyRoster?.(year);
                if (Array.isArray(dutyR)) {
                    latestDutyRoster = dutyR;
                    setItwDutyRoster(dutyR);
                }
            } catch { }

            const plans = buildItwMonthAutoAssignments({
                year,
                month: currentMonth,
                departmentId: department,
                departmentName,
                personnel,
                crossDeptPersonnel: allCombinedPersonnel,
                itwPatternSeqs,
                itwRotationPhases,
                phaseOverrides,
                assignments: phaseAssignments,
                holidays,
                localRoster,
                roster,
                itwDoctors: latestDoctors,
                itwDutyRoster: latestDutyRoster,
                auswertungByType,
                getAssignedValueFor
            });

            if (plans.length === 0) {
                alert('Keine ITW-Betriebstage im aktuellen Monat gefunden.');
                return;
            }

            const batchAssigns: { personId: number; personType: string; date: string; slotType: string }[] = [];
            const nextLocalRoster = { ...(localRoster || {}) };
            let updatedDays = 0;

            for (const plan of plans) {
                const date = plan.date;
                const slotId = 'itw_row_4';
                const curVal = getAssignedValueFor(date, slotId);
                const nextVal = plan.proposedDoctor.value;
                if (curVal === nextVal) continue;

                updatedDays++;
                pushUndoEntry({
                    date,
                    slotId,
                    previousValue: curVal,
                    nextValue: nextVal,
                    ts: Date.now()
                });

                if (curVal) {
                    const [curT, curIdStr] = curVal.split(':');
                    const curPid = Number(curIdStr);
                    const curPtype = curT === 'a' ? 'azubi' : (curT === 'd' ? 'doctor' : (curT === 'g' ? 'guest' : 'person'));
                    const curKey = curPtype === 'person' ? `p_${curPid}` : (curPtype === 'azubi' ? `a_${curPid}` : (curPtype === 'guest' ? `g_${curPid}` : `d_${curPid}`));
                    if (nextLocalRoster[curKey]?.[date]?.type === slotId) {
                        nextLocalRoster[curKey] = {
                            ...nextLocalRoster[curKey],
                            [date]: { ...(nextLocalRoster[curKey][date] || {}), type: '' }
                        };
                    }
                    batchAssigns.push({ personId: curPid, personType: curPtype, date, slotType: '' });
                }

                if (nextVal) {
                    const [nextT, nextIdStr] = nextVal.split(':');
                    const nextPid = Number(nextIdStr);
                    const nextPtype = nextT === 'a' ? 'azubi' : (nextT === 'd' ? 'doctor' : (nextT === 'g' ? 'guest' : 'person'));
                    const nextKey = nextPtype === 'person' ? `p_${nextPid}` : (nextPtype === 'azubi' ? `a_${nextPid}` : (nextPtype === 'guest' ? `g_${nextPid}` : `d_${nextPid}`));
                    const currentPersonState = nextLocalRoster[nextKey] || {};
                    nextLocalRoster[nextKey] = {
                        ...currentPersonState,
                        [date]: { ...(currentPersonState[date] || {}), type: slotId }
                    };
                    batchAssigns.push({ personId: nextPid, personType: nextPtype, date, slotType: slotId });
                }
            }

            if (updatedDays === 0) {
                alert('Alle ITW-Ärzte im aktuellen Monat sind bereits aktuell.');
                return;
            }

            setLocalRoster(nextLocalRoster);
            setForceUpdateCounter(prev => prev + 1);

            for (const assign of batchAssigns) {
                await (window as any).api.assignSlot(assign);
            }

            if (onRosterChanged) onRosterChanged();
            alert(`${updatedDays} Tag${updatedDays === 1 ? '' : 'e'} in der ITW-Ärztezeile aktualisiert.`);
        } catch (e) {
            console.error('[MonthTabs] handleRefreshItwDoctors failed:', e);
            alert('Fehler beim Aktualisieren der ITW-Ärzte.');
        } finally {
            setTimeout(() => setIsUpdating(false), 100);
        }
    }, [
        canWrite,
        isBusy,
        year,
        currentMonth,
        department,
        departmentName,
        personnel,
        allCombinedPersonnel,
        itwPatternSeqs,
        itwRotationPhases,
        phaseOverrides,
        phaseAssignments,
        holidays,
        localRoster,
        roster,
        itwDoctors,
        itwDutyRoster,
        auswertungByType,
        getAssignedValueFor,
        pushUndoEntry,
        onRosterChanged
    ]);

    const redoLastAssignmentChange = useCallback(async () => {
        if (!canWrite || isBusy) return;
        if (redoStack.length === 0) return;

        const lastEntry = redoStack[redoStack.length - 1];
        setRedoStack(prev => prev.slice(0, -1));
        if (!lastEntry) return;

        try {
            isApplyingUndoRef.current = true;
            const currentVal = getAssignedValueFor(lastEntry.date, lastEntry.slotId);
            if (currentVal === lastEntry.nextValue) return;

            const parseAssignment = (val: string) => {
                if (!val) return null;
                const [t, idStr] = val.split(':');
                const pid = Number(idStr);
                if (!Number.isFinite(pid)) return null;
                const ptype = t === 'a' ? 'azubi' : (t === 'd' ? 'doctor' : 'person');
                const key = ptype === 'person' ? `p_${pid}` : (ptype === 'azubi' ? `a_${pid}` : `d_${pid}`);
                return { pid, ptype, key };
            };

            const currentTarget = parseAssignment(currentVal);
            const nextTarget = parseAssignment(lastEntry.nextValue);

            setLocalRoster(prev => {
                const newState = { ...prev } as Record<string, Record<string, { value: string; type: string }>>;

                Object.keys(newState).forEach(personKey => {
                    const dayEntry = newState[personKey]?.[lastEntry.date];
                    if (!dayEntry || dayEntry.type !== lastEntry.slotId) return;
                    newState[personKey] = {
                        ...newState[personKey],
                        [lastEntry.date]: { ...(dayEntry as any), type: '' }
                    };
                });

                if (nextTarget) {
                    const currentPersonState = newState[nextTarget.key] || {};
                    const dayEntry = { ...(currentPersonState[lastEntry.date] || {}), type: lastEntry.slotId };
                    newState[nextTarget.key] = { ...currentPersonState, [lastEntry.date]: dayEntry };
                }

                return newState;
            });
            setForceUpdateCounter(prev => prev + 1);

            if (currentTarget) {
                await (window as any).api.assignSlot({
                    personId: currentTarget.pid,
                    personType: currentTarget.ptype,
                    date: lastEntry.date,
                    slotType: ''
                });
            }

            if (nextTarget) {
                await (window as any).api.assignSlot({
                    personId: nextTarget.pid,
                    personType: nextTarget.ptype,
                    date: lastEntry.date,
                    slotType: lastEntry.slotId
                });
            }

            if (onRosterChanged) onRosterChanged();
            setUndoStack(prev => {
                const next = [...prev, lastEntry];
                return next.length > 2000 ? next.slice(next.length - 2000) : next;
            });
        } catch {
            setRedoStack(prev => [...prev, lastEntry as AssignmentUndoEntry]);
        } finally {
            setTimeout(() => {
                isApplyingUndoRef.current = false;
            }, 0);
        }
    }, [canWrite, redoStack, getAssignedValueFor, onRosterChanged]);

    const vehicleHeaderRef = React.useRef<HTMLDivElement>(null);
    const contentRef = React.useRef<HTMLDivElement>(null);
    const fixedHeaderContainerRef = React.useRef<HTMLDivElement>(null);
    const fullWidthHeaderRef = React.useRef<HTMLDivElement>(null);
    const [headerHeight, setHeaderHeight] = React.useState(280);
    const [topHeight, setTopHeight] = React.useState(115);

    const [sidebarWidth, setSidebarWidth] = React.useState(512);

    // Messe die Höhe des Fixed Header Containers
    React.useEffect(() => {
        const measureHeader = () => {
            let tHeight = topHeight;
            if (fullWidthHeaderRef.current) {
                tHeight = fullWidthHeaderRef.current.offsetHeight;
                setTopHeight(tHeight);
            }

            let fHeight = 0;
            if (fixedHeaderContainerRef.current) {
                fHeight = fixedHeaderContainerRef.current.offsetHeight;
            }
            
            setHeaderHeight(tHeight + fHeight + 10); // +10px Sicherheitsabstand

            const sidebar = document.getElementById('einteilung-right-sidebar');
            if (sidebar) {
                setSidebarWidth(sidebar.offsetWidth + 12);
                sidebar.style.top = `calc(clamp(56px, 6.5vw, 90px) + ${tHeight}px + 12px)`;
                sidebar.style.height = `calc(100vh - clamp(56px, 6.5vw, 90px) - ${tHeight}px - 32px)`;
            }
        };

        measureHeader();

        // Messe erneut bei Größenänderungen
        const resizeObserver = new ResizeObserver(measureHeader);
        if (fixedHeaderContainerRef.current) {
            resizeObserver.observe(fixedHeaderContainerRef.current);
        }
        if (fullWidthHeaderRef.current) {
            resizeObserver.observe(fullWidthHeaderRef.current);
        }

        const sidebar = document.getElementById('einteilung-right-sidebar');
        if (sidebar) {
            resizeObserver.observe(sidebar);
        }

        return () => {
            resizeObserver.disconnect();
        };
    }, [viewMode, currentMonth, rtwVehicles, nefVehicles, rtwActivations, nefActivations, sidebarCollapsed, rosterZoom]);

    const isScrollSyncingRef = React.useRef<'content' | 'header' | null>(null);

    // Synchronisiere Scroll zwischen Fahrzeug-Header und Content
    const handleContentScroll = (e: React.UIEvent<HTMLDivElement>) => {
        if (vehicleHeaderRef.current && isScrollSyncingRef.current !== 'header') {
            isScrollSyncingRef.current = 'content';
            vehicleHeaderRef.current.scrollLeft = e.currentTarget.scrollLeft;
            requestAnimationFrame(() => {
                if (isScrollSyncingRef.current === 'content') {
                    isScrollSyncingRef.current = null;
                }
            });
        }
    };

    const getNefAssistWeight = useCallback((slotType: string): number => {
        const match = String(slotType || '').match(/^nef(\d+)?_assist$/);
        if (!match) return 0;
        const idx = match[1] ? Math.max(0, Number(match[1]) - 1) : 0;
        const mode = nefVehicles[idx]?.occupancy_mode || '24h';
        return mode === 'tag' ? 1 : 2;
    }, [nefVehicles]);

    // ==========================================================
    // GEMEINSAME SOLL-BERECHNUNG für RTW-Tab und ITW-Tab
    // ==========================================================
    const sharedTargets = useMemo(() => {
        const computeSharedTargets = () => {
            // 1. Flatten Roster for Shared Calculation (nutzt gemeinsame Helper-Funktion)
            const flattenedRoster = flattenRosterForCalculation(roster, localRoster);

            // 2. Calculate Targets using Shared Utility
            const baseTargetPersonnel = (allPersonnel && allPersonnel.length > 0) ? allPersonnel : personnel;
            const targetPersonnel = baseTargetPersonnel.map(p => ({
                ...p,
                hlfbMonthly: hlfbMonthlyMap[p.id] || (p as any).hlfbMonthly,
            }));
            const hlfbFactor = hlfbPercentage / 100;
            const combinedUe50MonthlyMap: Record<number, boolean[]> = {};
            for (const p of targetPersonnel) {
                const uArr = ue50MonthlyMap[p.id] || (p as any).ue50Monthly || [];
                const lArr = lpalMonthlyMap[p.id] || (p as any).lpalMonthly || [];
                combinedUe50MonthlyMap[p.id] = Array.from({ length: 12 }, (_, idx) => Boolean(uArr[idx] || lArr[idx]));
            }
            const targetsByPersonId = calculateTargets(
                year,
                flattenedRoster,
                targetPersonnel,
                azubis,
                combinedUe50MonthlyMap,
                auswertungByType,
                {
                    rtw: rtwVehicles,
                    nef: nefVehicles.map(n => ({ ...n, occupancyMode: n.occupancy_mode }))
                },
                { rtwActs: rtwActivations, nefActs: nefActivations },
                department,
                deptPatternSeqs || [],
                hlfbPeriodsByPerson,
                shiftTransfers, // <-- Pass loaded transfers here
                { rtwPeriods: rtwVehiclePeriods, nefPeriods: nefVehiclePeriods },
                hlfbFactor,
                featureAutoUe50
            );

            // 3. Map Targets to MonthTabs format
            const targetYearMap: Record<string, number> = {};
            const allocTargetsInMonth: Record<string, number> = {};

            for (const p of targetPersonnel) {
                const key = `p_${p.id}`;
                const t = targetsByPersonId[p.id] || Array(12).fill(0);
                targetYearMap[key] = t.reduce((a, b) => a + b, 0);
                allocTargetsInMonth[key] = t[currentMonth];
            }

            // 4. Calculate Driven/Assigned Stats (Local Logic preserved)
            const drivenYearMap: Record<string, number> = {};
            const effectiveYearSollMap: Record<string, number> = {};
            const oldRtwProgressMap: Record<string, OldRtwShiftProgress> = {};
            const oldRtwTagNightMap: Record<string, { tag: number; nacht: number }> = {};
            const effectiveOldInitialMap: Record<string, number> = {};
            const yearCarryoversMap: Record<string, { shifts: number; tag: number; nacht: number; weekend: number }> = {};
            const perPersonAssignedWeightedInMonth: Record<string, number> = {};
            const perPersonNefInMonth: Record<string, number> = {};
            const perPersonItwInMonth: Record<string, number> = {};
            const perPersonRtwTagNightYear: Record<string, { tag: number; nacht: number }> = {};
            const perPersonRdTagNightYear: Record<string, { tag: number; nacht: number }> = {};
            let dynamicNightQuota: number | null = null;
            if (featureDynamicNightQuota) {
                const deptShiftsForQuota = computeDeptShiftsPerMonth(year, department, deptPatternSeqs || []);
                const quotaRes = computeDynamicNightQuota(
                    year,
                    deptShiftsForQuota,
                    {
                        rtw: rtwVehicles,
                        nef: nefVehicles.map(n => ({ ...n, occupancyMode: n.occupancy_mode }))
                    },
                    { rtwActs: rtwActivations, nefActs: nefActivations },
                    { rtwPeriods: rtwVehiclePeriods, nefPeriods: nefVehiclePeriods }
                );
                dynamicNightQuota = quotaRes.nightQuota;
            }
            const perPersonRtwTagNightInMonth: Record<string, { tag: number; nacht: number }> = {};
            const perPersonWeekendInYear: Record<string, number> = {};

            const daysInMonth = new Date(year, currentMonth + 1, 0).getDate();
            const allMonthDays: string[] = [];
            for (let i = 1; i <= daysInMonth; i++) {
                allMonthDays.push(new Date(Date.UTC(year, currentMonth, i)).toISOString().slice(0, 10));
            }

            // Helper to get cell from local or global roster
            const getCell = (key: string, iso: string) => (localRoster as any)?.[key]?.[iso] || (roster as any)?.[key]?.[iso];

            // Berechne kumulative Soll/Ist-Werte bis zum aktuellen Monat (einschließlich)
            const targetCumulativeMap: Record<string, number> = {};
            const drivenCumulativeMap: Record<string, number> = {};

            for (const p of targetPersonnel) {
                const key = `p_${p.id}`;
                const t = targetsByPersonId[p.id] || Array(12).fill(0);

                // Summiere Soll-Schichten von Januar bis aktuellen Monat (einschließlich)
                let cumTarget = 0;
                for (let m = 0; m <= currentMonth; m++) {
                    cumTarget += t[m];
                }
                targetCumulativeMap[key] = cumTarget;

                // Summiere Ist-Schichten von Januar bis aktuellen Monat (einschließlich)
                // Verwende die gleiche Logik wie bei der monatlichen Zählung (RTW/NEF nur an Abteilungstagen)
                let cumDriven = 0;
                for (let mIdx = 0; mIdx <= currentMonth; mIdx++) {
                    const rd = (p as any).rettungsdienstMonthly;
                    const dept = (p as any).deptActiveMonthly;
                    if (rd && !rd[mIdx]) continue;
                    if (dept && !dept[mIdx]) continue;

                    const dim = new Date(year, mIdx + 1, 0).getDate();

                    // Ermittle Abteilungstage für diesen Monat
                    const deptDays: string[] = [];
                    for (let i = 1; i <= dim; i++) {
                        const iso = new Date(Date.UTC(year, mIdx, i)).toISOString().slice(0, 10);
                        const seqs = [...(deptPatternSeqs || [])].sort((a, b) => a.startDate.localeCompare(b.startDate));
                        let active = seqs[0];
                        for (const s of seqs) { if (s.startDate <= iso) active = s; else break; }
                        const start = new Date((active?.startDate || '1970-01-01') + 'T00:00:00Z');
                        const cur = new Date(iso + 'T00:00:00Z');
                        const diffDays = Math.floor((cur.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
                        const pat = active?.pattern || [];
                        const depDay = pat.length ? pat[((diffDays % 21) + 21) % 21] : '';
                        if (depDay && String(department) === depDay) deptDays.push(iso);
                    }

                    // Zähle RTW/NEF nur an Abteilungstagen
                    for (const iso of deptDays) {
                        const cell = getCell(key, iso);
                        const t = String(cell?.type || '');
                        if (/^rtw\d+_(tag|nacht)_(1|2)$/.test(t)) cumDriven += 1;
                        else if (/^nef(\d+)?_assist$/.test(t)) cumDriven += getNefAssistWeight(t);
                    }

                    // ITW zählt an allen Tagen des Monats
                    for (let i = 1; i <= dim; i++) {
                        const iso = new Date(Date.UTC(year, mIdx, i)).toISOString().slice(0, 10);
                        const cell = getCell(key, iso);
                        const t = String(cell?.type || '');
                        if (t.startsWith('itw_row_')) {
                            cumDriven += 1;
                        }
                    }
                }
                drivenCumulativeMap[key] = cumDriven;
            }

            for (const p of (targetPersonnel || [])) {
                const key = `p_${p.id}`;

                // Yearly Stats
                let sumDrivenY = 0;
                let tagCntY = 0;
                let nachtCntY = 0;
                let rdTagCntY = 0;
                let rdNachtCntY = 0;
                let weekendCntY = 0;
                const monthlyIst = Array(12).fill(0);
                const personDrivenShifts: Array<{ date: string; isTag: boolean; isNacht: boolean }> = [];
                for (let mIdx = 0; mIdx < 12; mIdx++) {
                    const rd = (p as any).rettungsdienstMonthly;
                    const dept = (p as any).deptActiveMonthly;
                    if (rd && !rd[mIdx]) continue;
                    if (dept && !dept[mIdx]) continue;

                    const dim = new Date(year, mIdx + 1, 0).getDate();
                    const deptDaysSet = new Set<string>();
                    const seqsSorted = [...(deptPatternSeqs || [])].sort((a, b) => a.startDate.localeCompare(b.startDate));
                    for (let i = 1; i <= dim; i++) {
                        const iso = new Date(Date.UTC(year, mIdx, i)).toISOString().slice(0, 10);
                        let active = seqsSorted[0];
                        for (const s of seqsSorted) { if (s.startDate <= iso) active = s; else break; }
                        const start = new Date((active?.startDate || '1970-01-01') + 'T00:00:00Z');
                        const cur = new Date(iso + 'T00:00:00Z');
                        const diffDays = Math.floor((cur.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
                        const pat = active?.pattern || [];
                        const depDay = pat.length ? pat[((diffDays % 21) + 21) % 21] : '';
                        if (depDay && String(department) === depDay) deptDaysSet.add(iso);
                    }

                    for (let i = 1; i <= dim; i++) {
                        const iso = new Date(Date.UTC(year, mIdx, i)).toISOString().slice(0, 10);
                        const cell = getCell(key, iso);
                        const t = String(cell?.type || '');
                        const isDeptDay = deptDaysSet.has(iso);
                        let isShift = false;
                        if (isDeptDay && /^rtw\d+_(tag|nacht)_(1|2)$/.test(t)) { sumDrivenY += 1; monthlyIst[mIdx] += 1; isShift = true; }
                        else if (t.startsWith('itw_row_')) { sumDrivenY += 1; monthlyIst[mIdx] += 1; isShift = true; }
                        else if (isDeptDay && /^nef(\d+)?_assist$/.test(t)) { const w = getNefAssistWeight(t); sumDrivenY += w; monthlyIst[mIdx] += w; isShift = true; }

                        if ((isDeptDay && /^rtw\d+_tag_(1|2)$/.test(t)) || (featureItwCountAsTag && t.startsWith('itw_row_'))) tagCntY += 1;
                        if (isDeptDay && /^rtw\d+_nacht_(1|2)$/.test(t)) nachtCntY += 1;
                        // Für die dynamische Nachtdienstquote zählen RTW + NEF ohne ITW
                        if (isDeptDay && /^rtw\d+_tag_(1|2)$/.test(t)) rdTagCntY += 1;
                        if (isDeptDay && /^rtw\d+_nacht_(1|2)$/.test(t)) rdNachtCntY += 1;
                        if (isDeptDay && /^nef(\d+)?_assist$/.test(t)) {
                            const nefMatchQ = t.match(/^nef(\d+)?_assist$/);
                            const idxQ = nefMatchQ && nefMatchQ[1] ? Math.max(0, Number(nefMatchQ[1]) - 1) : 0;
                            const modeQ = nefVehicles[idxQ]?.occupancy_mode || '24h';
                            rdTagCntY += 1;
                            if (modeQ !== 'tag') rdNachtCntY += 1;
                        }

                        if (isShift) {
                            const dow = new Date(iso).getDay();
                            let isTag = false;
                            let isNacht = false;
                            if (t.includes('_tag_')) {
                                isTag = true;
                            } else if (t.includes('_nacht_')) {
                                isNacht = true;
                            } else if (t.startsWith('itw_row_')) {
                                isTag = true;
                            } else if (/^nef(\d+)?_assist$/.test(t)) {
                                const nefMatch = t.match(/^nef(\d+)?_assist$/);
                                const idx = nefMatch && nefMatch[1] ? Math.max(0, Number(nefMatch[1]) - 1) : 0;
                                const mode = nefVehicles[idx]?.occupancy_mode || '24h';
                                if (mode === 'tag') {
                                    isTag = true;
                                } else {
                                    isTag = true;
                                    isNacht = true;
                                }
                            }

                            if (isTag && isNacht) {
                                personDrivenShifts.push({ date: iso, isTag: true, isNacht: false });
                                personDrivenShifts.push({ date: iso, isTag: false, isNacht: true });
                            } else {
                                personDrivenShifts.push({ date: iso, isTag, isNacht });
                            }

                            let matchesWeekend = false;
                            const isHolidayDate = holidays.has(iso);

                            if (isHolidayDate) {
                                if ((isTag && weekendHolidayDay) || (isNacht && weekendHolidayNight)) {
                                    matchesWeekend = true;
                                }
                            }

                            if (!matchesWeekend) {
                                if (dow === 5) { // Freitag
                                    if ((isTag && weekendFridayDay) || (isNacht && weekendFridayNight)) {
                                        matchesWeekend = true;
                                    }
                                } else if (dow === 6) { // Samstag
                                    if ((isTag && weekendSaturdayDay) || (isNacht && weekendSaturdayNight)) {
                                        matchesWeekend = true;
                                    }
                                } else if (dow === 0) { // Sonntag
                                    if ((isTag && weekendSundayDay) || (isNacht && weekendSundayNight)) {
                                        matchesWeekend = true;
                                    }
                                }
                            }

                            if (matchesWeekend) {
                                weekendCntY += 1;
                            }
                        }
                    }
                }
                // Sortiere gefahrene Schichten chronologisch für alte RTW-Schichten Berechnung
                personDrivenShifts.sort((a, b) => a.date.localeCompare(b.date));
                const baseYearSoll = targetYearMap[key] || 0;
                const carryoverObj = featureYearCarryover
                    ? (yearCarryovers[p.id] || { shifts: 0, tag: 0, nacht: 0, weekend: 0, oldShifts: null, oldTag: 0, oldNacht: 0 })
                    : { shifts: 0, tag: 0, nacht: 0, weekend: 0, oldShifts: null, oldTag: 0, oldNacht: 0 };

                // Wenn für dieses Jahr bereits ein Jahresübertrag mit Rest-Altschichten existiert,
                // gelten die aus dem Vorjahr fortgeführten Rest-Altschichten (strikt getrennt vom regulären Übertrag).
                const minPlanningYear = availableYears.length > 0 ? Math.min(...availableYears) : year;
                const isSubsequentYear = year > minPlanningYear;
                const hasYearOldOverride = carryoverObj.oldShifts !== null && carryoverObj.oldShifts !== undefined;
                const fallbackPrevOld = prevYearOldRemainingMap[p.id];
                const firstYearShare = resolveOldRtwShareForYear(p as any, year, minPlanningYear, oldRtwDefaultYears);
                const effectiveOldPerson = hasYearOldOverride
                    ? {
                        ...(p as any),
                        old_rtw_shifts: carryoverObj.oldShifts,
                        old_rtw_shifts_tag: carryoverObj.oldTag || 0,
                        old_rtw_shifts_nacht: carryoverObj.oldNacht || 0,
                    }
                    : (isSubsequentYear
                        ? (fallbackPrevOld && featureYearCarryover
                            ? {
                                ...(p as any),
                                old_rtw_shifts: fallbackPrevOld.oldShifts,
                                old_rtw_shifts_tag: fallbackPrevOld.oldTag,
                                old_rtw_shifts_nacht: fallbackPrevOld.oldNacht,
                            }
                            : {
                                ...(p as any),
                                old_rtw_shifts: 0,
                                old_rtw_shifts_tag: 0,
                                old_rtw_shifts_nacht: 0,
                            })
                        : {
                            ...(p as any),
                            old_rtw_shifts: firstYearShare.total,
                            old_rtw_shifts_tag: firstYearShare.tag,
                            old_rtw_shifts_nacht: firstYearShare.nacht,
                        });
                effectiveOldInitialMap[key] = Number(effectiveOldPerson.old_rtw_shifts) || 0;

                const isOldRtwCalcActive = featureOldRtwCalc && featureYearCarryover;
                let oldRtwProgress: MonthlyOldRtwShiftProgress | undefined = undefined;
                if (isOldRtwCalcActive) {
                    const monthlySoll = targetsByPersonId[p.id] || Array(12).fill(0);
                    oldRtwProgress = calcMonthlyOldRtwShiftProgress(effectiveOldPerson, monthlySoll, monthlyIst, personDrivenShifts, carryoverObj.shifts, currentMonth);
                    oldRtwProgressMap[key] = oldRtwProgress;
                }

                // Altschichten Tag/Nacht-Überhang (nur bei aktiver Berechnung)
                const rawOldTag = isOldRtwCalcActive
                    ? (oldRtwProgress ? oldRtwProgress.initialTag : (Number(effectiveOldPerson.old_rtw_shifts_tag) || 0))
                    : 0;
                const rawOldNacht = isOldRtwCalcActive
                    ? (oldRtwProgress ? oldRtwProgress.initialNacht : (Number(effectiveOldPerson.old_rtw_shifts_nacht) || 0))
                    : 0;
                const oldDiff = rawOldTag - rawOldNacht;
                const oldTag = oldDiff > 0 ? oldDiff : 0;
                const oldNacht = oldDiff < 0 ? Math.abs(oldDiff) : 0;
                oldRtwTagNightMap[key] = { tag: oldTag, nacht: oldNacht };

                drivenYearMap[key] = sumDrivenY;
                // Tag/Nacht-Wippe bezieht Vorjahres-Übertrag UND (bei aktiver Berechnung) Altschichten-Überhang mit ein
                perPersonRtwTagNightYear[key] = {
                    tag: tagCntY + carryoverObj.tag + oldTag,
                    nacht: nachtCntY + carryoverObj.nacht + oldNacht
                };
                perPersonRdTagNightYear[key] = {
                    tag: rdTagCntY + carryoverObj.tag + oldTag,
                    nacht: rdNachtCntY + carryoverObj.nacht + oldNacht
                };
                perPersonWeekendInYear[key] = weekendCntY + carryoverObj.weekend;

                // Altschichten Gesamtzahl nur bei aktiver Berechnung im Jahres-Soll und Jahressaldo berücksichtigen
                const totalOldShifts = oldRtwProgress ? oldRtwProgress.initialTotal : (Number(effectiveOldPerson.old_rtw_shifts) || 0);
                const effectiveYearSoll = baseYearSoll + (isOldRtwCalcActive ? totalOldShifts : 0);
                effectiveYearSollMap[key] = effectiveYearSoll;
                yearCarryoversMap[key] = carryoverObj;

                // Monthly Stats (aktueller Monat für Soll/Ist)
                let cntM = 0;
                let tagCntM = 0;
                let nachtCntM = 0;

                // NEF und ITW Stats für das GESAMTE JAHR
                let nefCntYear = 0;
                let itwCntYear = 0;

                // Filter days where department is active (aktueller Monat)
                const monthDeptIsos: string[] = (() => {
                    const list: string[] = [];
                    for (let i = 1; i <= daysInMonth; i++) {
                        const iso = new Date(Date.UTC(year, currentMonth, i)).toISOString().slice(0, 10);
                        const seqs = [...(deptPatternSeqs || [])].sort((a, b) => a.startDate.localeCompare(b.startDate));
                        let active = seqs[0];
                        for (const s of seqs) { if (s.startDate <= iso) active = s; else break; }
                        const start = new Date((active?.startDate || '1970-01-01') + 'T00:00:00Z');
                        const cur = new Date(iso + 'T00:00:00Z');
                        const diffDays = Math.floor((cur.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
                        const pat = active?.pattern || [];
                        const depDay = pat.length ? pat[((diffDays % 21) + 21) % 21] : '';
                        if (depDay && String(department) === depDay) list.push(iso);
                    }
                    return list;
                })();

                for (const iso of monthDeptIsos) {
                    const cell = getCell(key, iso);
                    const t = String(cell?.type || '');
                    if (/^rtw\d+_(tag|nacht)_(1|2)$/.test(t)) cntM += 1;
                    if (/^rtw\d+_tag_(1|2)$/.test(t)) tagCntM += 1;
                    if (/^rtw\d+_nacht_(1|2)$/.test(t)) nachtCntM += 1;
                    else if (/^nef(\d+)?_assist$/.test(t)) cntM += getNefAssistWeight(t);
                }
                // ITW counts (aktueller Monat) - zählt für cntM
                for (const iso of allMonthDays) {
                    const cell = getCell(key, iso);
                    const t = String(cell?.type || '');
                    if (t.startsWith('itw_row_')) {
                        cntM += 1;
                    }
                }

                // NEF und ITW für GESAMTES JAHR zählen
                for (let mIdx = 0; mIdx < 12; mIdx++) {
                    const dim = new Date(year, mIdx + 1, 0).getDate();

                    // NEF an Abteilungstagen
                    for (let i = 1; i <= dim; i++) {
                        const iso = new Date(Date.UTC(year, mIdx, i)).toISOString().slice(0, 10);
                        // Prüfe ob Abteilungstag
                        const seqs = [...(deptPatternSeqs || [])].sort((a, b) => a.startDate.localeCompare(b.startDate));
                        let active = seqs[0];
                        for (const s of seqs) { if (s.startDate <= iso) active = s; else break; }
                        const start = new Date((active?.startDate || '1970-01-01') + 'T00:00:00Z');
                        const cur = new Date(iso + 'T00:00:00Z');
                        const diffDays = Math.floor((cur.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
                        const pat = active?.pattern || [];
                        const depDay = pat.length ? pat[((diffDays % 21) + 21) % 21] : '';

                        if (depDay && String(department) === depDay) {
                            const cell = getCell(key, iso);
                            const t = String(cell?.type || '');
                            if (/^nef(\d+)?_assist$/.test(t)) nefCntYear += getNefAssistWeight(t);
                        }
                    }

                    // ITW an allen Tagen
                    for (let i = 1; i <= dim; i++) {
                        const iso = new Date(Date.UTC(year, mIdx, i)).toISOString().slice(0, 10);
                        const cell = getCell(key, iso);
                        const t = String(cell?.type || '');
                        if (t.startsWith('itw_row_')) itwCntYear += 1;
                    }
                }

                perPersonAssignedWeightedInMonth[key] = cntM;
                perPersonRtwTagNightInMonth[key] = { tag: tagCntM, nacht: nachtCntM };
                perPersonNefInMonth[key] = nefCntYear;  // Jetzt Jahressumme
                perPersonItwInMonth[key] = itwCntYear;  // Jetzt Jahressumme
            }

            return {
                targetYearMap,
                effectiveYearSollMap,
                oldRtwProgressMap,
                oldRtwTagNightMap,
                effectiveOldInitialMap,
                yearCarryoversMap,
                drivenYearMap,
                allocTargetsInMonth,
                perPersonAssignedWeightedInMonth,
                perPersonNefInMonth,
                perPersonItwInMonth,
                perPersonRtwTagNightYear,
                perPersonRdTagNightYear,
                dynamicNightQuota,
                perPersonWeekendInYear,
                targetCumulativeMap,
                drivenCumulativeMap
            };
        };

        const result = computeSharedTargets();
        (window as any).__sharedTargets = result;
        return result;

    }, [year, roster, localRoster, personnel, allPersonnel, azubis, ue50Ids, ue50MonthlyMap, lpalMonthlyMap, taucherMonthlyMap, hlfbMonthlyMap, auswertungByType,
        rtwVehicles, nefVehicles, rtwActivations, nefActivations, rtwVehiclePeriods, nefVehiclePeriods, department,
        deptPatternSeqs, hlfbPeriodsByPerson, hlfbPercentage, shiftTransfers, currentMonth, holidays,
        weekendFridayDay, weekendFridayNight, weekendSaturdayDay, weekendSaturdayNight, weekendSundayDay, weekendSundayNight,
        weekendHolidayDay, weekendHolidayNight, itwEnabled, featureItwCountAsTag, featureDynamicNightQuota, featureTaucher, featureAutoUe50, featureOldRtwCalc, featureOldRtwShifts, oldRtwDefaultYears, featureYearCarryover, yearCarryovers, availableYears, prevYearOldRemainingMap, getNefAssistWeight]);

    // "Wer ist dran?" – Öffnet das Nachrücker-Modal für den gewählten Slot
    const handleOpenWhoIsNext = useCallback(async (slotId: string, dateStr: string, dayOfYear: number, vehicleName: string, currentValue: string, nefShiftMode?: 'tag' | 'nacht' | '24h') => {
        let currentName: string | undefined = undefined;
        if (currentValue) {
            currentName = findPersonLabelByValue(currentValue);
        }
        const activePersonnel = (allPersonnel && allPersonnel.length > 0) ? allPersonnel : personnel;

        // Erstelle persönliches Soll-Ist-Saldo für jeden Mitarbeiter aus sharedTargets (oberste Priorität!)
        const personalBalances: Record<number, {
            soll: number;
            ist: number;
            deficit: number;
            yearSoll: number;
            yearIst: number;
            yearRest: number;
        }> = {};

        const {
            targetCumulativeMap = {},
            drivenCumulativeMap = {},
            targetYearMap = {},
            effectiveYearSollMap = {},
            oldRtwProgressMap = {},
            effectiveOldInitialMap = {},
            yearCarryoversMap = {},
            drivenYearMap = {}
        } = sharedTargets || {};

        activePersonnel.forEach(p => {
            const key = `p_${p.id}`;
            const cumTarget = targetCumulativeMap[key] || 0;
            const cumDriven = drivenCumulativeMap[key] || 0;
            const carryoverObj = yearCarryoversMap[key] || { shifts: 0, tag: 0, nacht: 0, weekend: 0 };
            const carryover = typeof carryoverObj === 'object' ? carryoverObj.shifts : (Number(carryoverObj) || 0);
            const oldProg = oldRtwProgressMap[key];
            const remainingOld = (featureOldRtwCalc && featureYearCarryover)
                ? (oldProg ? oldProg.remainingTotal : (effectiveOldInitialMap[key] ?? 0))
                : 0;
            const deficit = cumTarget - cumDriven - carryover + remainingOld;
            const yearSoll = effectiveYearSollMap[key] ?? (targetYearMap[key] || 0);
            const yearIst = drivenYearMap[key] || 0;
            const yearRest = yearIst - yearSoll + carryover;
            personalBalances[p.id] = {
                soll: cumTarget,
                ist: cumDriven,
                deficit,
                yearSoll,
                yearIst,
                yearRest
            };
        });

        // Lade persönliche Tages-Einschränkungen (im Dienstplan vermerkt: heute kein Tag / heute keine Nacht)
        const dayRestrictionsMap: Record<number, { noTag?: boolean; noNacht?: boolean }> = {};
        try {
            const raw = await (window as any).api?.getDayRestrictionsForDate?.(dateStr);
            if (Array.isArray(raw)) {
                raw.forEach((r: any) => {
                    dayRestrictionsMap[Number(r.person_id)] = {
                        noTag: Boolean(r.no_tag),
                        noNacht: Boolean(r.no_nacht)
                    };
                });
            }
        } catch (e) {
            console.warn('[MonthTabs] Tages-Einschränkungen konnten nicht geladen werden:', e);
        }

        const enrichedActivePersonnel = activePersonnel.map(p => ({
            ...p,
            ue50Monthly: ue50MonthlyMap[p.id] || (p as any).ue50Monthly,
            lpalMonthly: lpalMonthlyMap[p.id] || (p as any).lpalMonthly,
        }));

        const result = findReplacementsForSlot({
            slotId,
            date: dateStr,
            vehicleName,
            targetYear: year,
            personnel: enrichedActivePersonnel,
            autoUe50Enabled: featureAutoUe50,
            roster,
            localRoster,
            holidays,
            currentAssignedValue: currentValue,
            strictPreviousNightExclusion: whoIsNextConfig.strictPreviousNightExclusion,
            weights: whoIsNextConfig.weights,
            personalBalances,
            nefShiftMode,
            dynamicNightQuota: sharedTargets?.dynamicNightQuota ?? undefined,
            dayRestrictions: dayRestrictionsMap
        });
        setWhoIsNextResult(result);
        setWhoIsNextDayOfYear(dayOfYear);
        setWhoIsNextCurrentName(currentName);
    }, [year, allPersonnel, personnel, roster, localRoster, holidays, findPersonLabelByValue, whoIsNextConfig, sharedTargets, featureAutoUe50, ue50MonthlyMap, lpalMonthlyMap]);

    // "Wer ist dran?" – Bestätigt die Zuweisung des gewählten Nachrückers
    const handleConfirmWhoIsNext = useCallback(async (personId: number) => {
        if (!whoIsNextResult || whoIsNextDayOfYear === null) return;
        const { date, slotId } = whoIsNextResult;
        const value = `p:${personId}`;
        await handleAssign(date, whoIsNextDayOfYear, value, slotId);
        setWhoIsNextResult(null);
        setWhoIsNextDayOfYear(null);
        setWhoIsNextCurrentName(undefined);
    }, [whoIsNextResult, whoIsNextDayOfYear, handleAssign]);

    const availablePersonKeys = React.useMemo(() => {
        if (!selectedAvailDate) return undefined;
        const keys = new Set<string>();

        const DateStr = selectedAvailDate;
        
        const isAssigned = (key: string) => {
           const type = String((localRoster as any)?.[key]?.[DateStr]?.type ?? (roster as any)?.[key]?.[DateStr]?.type ?? '');
           return type.startsWith('rtw') || type.startsWith('nef') || type.startsWith('itw');
        };

        (personnel || []).forEach(p => {
            const key = `p_${p.id}`;
            if (isAssigned(key)) return; 
            
            const dutyCode = getDutyCodeForDate(key, DateStr);
            if (dutyCode && dutyCode.trim() !== '') {
                const evalMode = auswertungByType[dutyCode];
                if (viewMode === 'itw') {
                    if (evalMode === 'itw') {
                        keys.add(key);
                    }
                } else {
                    if (evalMode && evalMode !== 'off' && evalMode !== 'itw') {
                        keys.add(key);
                    }
                }
            }
        });
        
        return keys;
    }, [selectedAvailDate, roster, localRoster, personnel, auswertungByType, getDutyCodeForDate, viewMode]);

    return (
        <div key={forceUpdateCounter}>
            {/* Top Full Width Header Container */}
            <div
                ref={fullWidthHeaderRef}
                style={{
                    position: 'fixed',
                    top: 'clamp(56px, 6.5vw, 90px)',
                    left: sidebarCollapsed ? 56 : 200,
                    right: 24, // Full width above the right sidebar
                    zIndex: 105,
                    background: 'var(--bg)',
                    paddingLeft: 24,
                    paddingRight: 0,
                    transition: 'left 0.15s'
                }}
            >
                <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 16,
                    paddingTop: 12,
                    paddingBottom: 16,
                    width: '100%',
                    boxSizing: 'border-box'
                }}>
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'flex-start',
                        gap: 12
                    }}>
                        <style>{`
                            @keyframes rdplanSpin {
                                from { transform: rotate(0deg); }
                                to { transform: rotate(360deg); }
                            }
                        `}</style>
                        <h2 style={{ margin: 0 }}>Einteilung</h2>
                        <span style={{ fontSize: 22, fontWeight: 700, whiteSpace: 'nowrap' }}>
                            {viewMode === 'rtwnef' ? 'RTW Einteilung' : 'ITW Einteilung'} ({months[currentMonth]})
                        </span>
                        {isBusy && (
                            <div style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '4px 12px',
                                borderRadius: 16,
                                fontSize: '13px',
                                fontWeight: 500,
                                background: isUpdating ? 'rgba(234, 88, 12, 0.08)' : 'rgba(37, 99, 235, 0.08)',
                                color: isUpdating ? '#c2410c' : '#1d4ed8',
                                border: isUpdating ? '1px solid rgba(234, 88, 12, 0.2)' : '1px solid rgba(37, 99, 235, 0.2)',
                                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                                userSelect: 'none',
                                marginLeft: 8
                            }}>
                                <svg
                                    style={{
                                        width: 14,
                                        height: 14,
                                        animation: 'rdplanSpin 1s linear infinite'
                                    }}
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                >
                                    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                                </svg>
                                <span>{isUpdating ? 'Speichere in Datenbank...' : 'Daten werden geladen...'}</span>
                            </div>
                        )}
                    </div>
                    <div style={{
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background: 'transparent',
                        padding: '4px 0',
                        borderBottom: '1px solid var(--line)',
                        width: '100%',
                        boxSizing: 'border-box'
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 500 }}>Jahr:</span>
                            <select
                                value={year}
                                onChange={e => onYearChange?.(Number(e.target.value))}
                                disabled={isBusy}
                                style={{
                                    padding: '4px 8px',
                                    fontSize: 13,
                                    borderRadius: 6,
                                    border: '1px solid #ddd',
                                    background: '#fff',
                                    cursor: isBusy ? 'not-allowed' : 'pointer',
                                    color: 'var(--text)'
                                }}
                            >
                                {(availableYears.length > 0 ? availableYears : [year]).map(y => (
                                    <option key={y} value={y}>{y}</option>
                                ))}
                            </select>
                        </div>
                        <label style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            cursor: (!canWrite || isBusy) ? 'not-allowed' : 'pointer',
                            userSelect: 'none',
                            flexShrink: 0
                        }}>
                        <span style={{ fontSize: 14, fontWeight: 500, color: '#4b5563' }}>Status:</span>
                        {(() => {
                            const isReleased = releasedMonths[currentMonth];
                            const hasGaps = isReleased && monthsWithEmptySlots[currentMonth];
                            const statusColor = !isReleased ? '#dc3545' : (hasGaps ? '#f59e0b' : '#28a745');
                            return (
                                <>
                        <div style={{
                            position: 'relative',
                            width: 40,
                            height: 20,
                            background: statusColor,
                            borderRadius: 10,
                            transition: 'background 0.3s'
                        }}>
                            <div style={{
                                position: 'absolute',
                                top: 2,
                                left: isReleased ? 22 : 2,
                                width: 16,
                                height: 16,
                                background: 'white',
                                borderRadius: '50%',
                                transition: 'left 0.3s',
                                boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
                            }} />
                        </div>
                        <input
                            type="checkbox"
                            checked={isReleased}
                            onChange={toggleReleased}
                            disabled={!canWrite || isBusy}
                            style={{ display: 'none' }}
                        />
                        <span style={{ fontSize: 14, fontWeight: 600, color: statusColor, minWidth: 110, whiteSpace: 'nowrap' }}>
                            {!isReleased ? 'In Bearbeitung' : (hasGaps ? 'Freigegeben (Lücken)' : 'Freigegeben')}
                        </span>
                                </>
                            );
                        })()}
                    </label>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <button
                            type="button"
                            onClick={() => {
                                const d = new Date();
                                d.setFullYear(year, currentMonth, 1);
                                setNewGuestDate(d.toISOString().slice(0, 10));
                                setNewGuestEndDate('');
                                setNewGuestName('');
                                setNewGuestRemark('');
                                setShowGuestModal(true);
                            }}
                            disabled={!canWrite || isBusy}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '8px 16px',
                                background: 'transparent',
                                border: 'none',
                                borderBottom: '3px solid transparent',
                                fontSize: '14px',
                                fontWeight: 500,
                                color: (canWrite && !isBusy) ? '#6b7280' : '#9ca3af',
                                cursor: (canWrite && !isBusy) ? 'pointer' : 'not-allowed',
                                transition: 'all 0.2s ease'
                            }}
                            onMouseEnter={(e) => {
                                if (!canWrite || isBusy) return;
                                e.currentTarget.style.color = 'var(--text)';
                                e.currentTarget.style.borderBottomColor = 'var(--accent)';
                                e.currentTarget.style.background = '#f8f9fa';
                            }}
                            onMouseLeave={(e) => {
                                e.currentTarget.style.color = (canWrite && !isBusy) ? '#6b7280' : '#9ca3af';
                                e.currentTarget.style.borderBottomColor = 'transparent';
                                e.currentTarget.style.background = 'transparent';
                            }}
                        >
                            <svg aria-hidden width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                                <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                                <circle cx="8.5" cy="7" r="4" />
                                <line x1="20" y1="8" x2="20" y2="14" />
                                <line x1="23" y1="11" x2="17" y2="11" />
                            </svg>
                            Gast hinzufügen
                        </button>
                        <button
                            type="button"
                            onClick={handleAutoAssignAzubis}
                            disabled={!canWrite || isBusy}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '8px 16px',
                                background: 'transparent',
                                border: 'none',
                                borderBottom: '3px solid transparent',
                                fontSize: '14px',
                                fontWeight: 500,
                                color: (canWrite && !isBusy) ? '#6b7280' : '#9ca3af',
                                cursor: (canWrite && !isBusy) ? 'pointer' : 'not-allowed',
                                transition: 'all 0.2s ease'
                            }}
                            onMouseEnter={(e) => {
                                if (!canWrite || isBusy) return;
                                e.currentTarget.style.color = 'var(--text)';
                                e.currentTarget.style.borderBottomColor = 'var(--accent)';
                                e.currentTarget.style.background = '#f8f9fa';
                            }}
                            onMouseLeave={(e) => {
                                e.currentTarget.style.color = (canWrite && !isBusy) ? '#6b7280' : '#9ca3af';
                                e.currentTarget.style.borderBottomColor = 'transparent';
                                e.currentTarget.style.background = 'transparent';
                            }}
                            title="Azubis automatisch auf freie Plätze verteilen"
                        >
                            <svg aria-hidden width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                                <circle cx="9" cy="7" r="4" />
                                <polyline points="16 11 18 13 22 9" />
                            </svg>
                            Azubis Automatik
                        </button>
                        {itwEnabled && viewMode === 'itw' && (
                            <button
                                type="button"
                                onClick={handleOpenItwAutoAssign}
                                disabled={!canWrite || isBusy}
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    padding: '8px 16px',
                                    background: 'transparent',
                                    border: 'none',
                                    borderBottom: '3px solid transparent',
                                    fontSize: '14px',
                                    fontWeight: 500,
                                    color: (canWrite && !isBusy) ? '#6b7280' : '#9ca3af',
                                    cursor: (canWrite && !isBusy) ? 'pointer' : 'not-allowed',
                                    transition: 'all 0.2s ease'
                                }}
                                onMouseEnter={(e) => {
                                    if (!canWrite || isBusy) return;
                                    e.currentTarget.style.color = '#b45309';
                                    e.currentTarget.style.borderBottomColor = '#f59e0b';
                                    e.currentTarget.style.background = '#fefce8';
                                }}
                                onMouseLeave={(e) => {
                                    e.currentTarget.style.color = (canWrite && !isBusy) ? '#6b7280' : '#9ca3af';
                                    e.currentTarget.style.borderBottomColor = 'transparent';
                                    e.currentTarget.style.background = 'transparent';
                                }}
                                title="Automatische ITW-Einteilung anhand Vorplanung und IW-Diensten"
                            >
                                <svg aria-hidden width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#d97706" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                                    <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                                    <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
                                </svg>
                                ITW Automatik
                            </button>
                        )}
                        {itwEnabled && viewMode === 'itw' && (
                            <button
                                type="button"
                                onClick={handleRefreshItwDoctors}
                                disabled={!canWrite || isBusy}
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    padding: '8px 16px',
                                    background: 'transparent',
                                    border: 'none',
                                    borderBottom: '3px solid transparent',
                                    fontSize: '14px',
                                    fontWeight: 500,
                                    color: (canWrite && !isBusy) ? '#6b7280' : '#9ca3af',
                                    cursor: (canWrite && !isBusy) ? 'pointer' : 'not-allowed',
                                    transition: 'all 0.2s ease'
                                }}
                                onMouseEnter={(e) => {
                                    if (!canWrite || isBusy) return;
                                    e.currentTarget.style.color = '#6d28d9';
                                    e.currentTarget.style.borderBottomColor = '#7c3aed';
                                    e.currentTarget.style.background = '#f5f3ff';
                                }}
                                onMouseLeave={(e) => {
                                    e.currentTarget.style.color = (canWrite && !isBusy) ? '#6b7280' : '#9ca3af';
                                    e.currentTarget.style.borderBottomColor = 'transparent';
                                    e.currentTarget.style.background = 'transparent';
                                }}
                                title="ITW-Ärztezeile anhand des aktuellen ITW-Dienstplans aktualisieren (ohne FzF/Ma zu verändern)"
                            >
                                <svg aria-hidden width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#7c3aed" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                                    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                                    <polyline points="21 3 21 9 15 9" />
                                </svg>
                                Ärzte aktualisieren
                            </button>
                        )}
                        
                        {featureWhoIsNext && (
                            <button
                                type="button"
                                onClick={() => {
                                    if (days.length > 0 && !selectedWhoIsNextDate) {
                                        setSelectedWhoIsNextDate(days[0].date);
                                    }
                                    setShowWhoIsNextSelector(true);
                                }}
                                disabled={!canWrite || isBusy}
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    padding: '8px 16px',
                                    background: 'transparent',
                                    border: 'none',
                                    borderBottom: '3px solid transparent',
                                    fontSize: '14px',
                                    fontWeight: 500,
                                    color: (canWrite && !isBusy) ? '#6b7280' : '#9ca3af',
                                    cursor: (canWrite && !isBusy) ? 'pointer' : 'not-allowed',
                                    transition: 'all 0.2s ease'
                                }}
                                onMouseEnter={(e) => {
                                    if (!canWrite || isBusy) return;
                                    e.currentTarget.style.color = '#1d4ed8';
                                    e.currentTarget.style.borderBottomColor = '#2563eb';
                                    e.currentTarget.style.background = '#eff6ff';
                                }}
                                onMouseLeave={(e) => {
                                    e.currentTarget.style.color = (canWrite && !isBusy) ? '#6b7280' : '#9ca3af';
                                    e.currentTarget.style.borderBottomColor = 'transparent';
                                    e.currentTarget.style.background = 'transparent';
                                }}
                                title="Wer ist dran? (Intelligente Nachbesetzung bei RTW- & NEF-Ausfall)"
                            >
                                <span style={{ fontSize: 16 }}>🔍</span>
                                Wer ist dran?
                            </button>
                        )}
                        
                        <div style={{ width: '1px', height: '24px', background: 'var(--line)', margin: '0 4px' }} />
                        
                        <button
                            type="button"
                            onClick={undoLastAssignmentChange}
                            disabled={!canWrite || undoStack.length === 0 || isBusy}
                            title={undoStack.length > 0 ? `Zurück (${undoStack.length})` : 'Keine Änderung zum Rückgängigmachen'}
                            aria-label="Zurück"
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '8px 12px',
                                background: 'transparent',
                                border: 'none',
                                borderBottom: '3px solid transparent',
                                fontSize: '14px',
                                fontWeight: 500,
                                color: (!canWrite || undoStack.length === 0 || isBusy) ? '#9ca3af' : '#6b7280',
                                cursor: (!canWrite || undoStack.length === 0 || isBusy) ? 'not-allowed' : 'pointer',
                                transition: 'all 0.2s ease'
                            }}
                            onMouseEnter={(e) => {
                                if (!canWrite || undoStack.length === 0 || isBusy) return;
                                e.currentTarget.style.color = 'var(--text)';
                                e.currentTarget.style.borderBottomColor = 'var(--accent)';
                                e.currentTarget.style.background = '#f8f9fa';
                            }}
                            onMouseLeave={(e) => {
                                if (!canWrite || undoStack.length === 0 || isBusy) return;
                                e.currentTarget.style.color = '#6b7280';
                                e.currentTarget.style.borderBottomColor = 'transparent';
                                e.currentTarget.style.background = 'transparent';
                            }}
                        >
                            <svg aria-hidden width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                                <polyline points="9 14 4 9 9 4" />
                                <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
                            </svg>
                        </button>
                        <button
                            type="button"
                            onClick={redoLastAssignmentChange}
                            disabled={!canWrite || redoStack.length === 0 || isBusy}
                            title={redoStack.length > 0 ? `Wiederherstellen (${redoStack.length})` : 'Keine Änderung zum Wiederherstellen'}
                            aria-label="Wiederherstellen"
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '8px 12px',
                                background: 'transparent',
                                border: 'none',
                                borderBottom: '3px solid transparent',
                                fontSize: '14px',
                                fontWeight: 500,
                                color: (!canWrite || redoStack.length === 0 || isBusy) ? '#9ca3af' : '#6b7280',
                                cursor: (!canWrite || redoStack.length === 0 || isBusy) ? 'not-allowed' : 'pointer',
                                transition: 'all 0.2s ease'
                            }}
                            onMouseEnter={(e) => {
                                if (!canWrite || redoStack.length === 0 || isBusy) return;
                                e.currentTarget.style.color = 'var(--text)';
                                e.currentTarget.style.borderBottomColor = 'var(--accent)';
                                e.currentTarget.style.background = '#f8f9fa';
                            }}
                            onMouseLeave={(e) => {
                                if (!canWrite || redoStack.length === 0 || isBusy) return;
                                e.currentTarget.style.color = '#6b7280';
                                e.currentTarget.style.borderBottomColor = 'transparent';
                                e.currentTarget.style.background = 'transparent';
                            }}
                        >
                            <svg aria-hidden width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                                <polyline points="15 14 20 9 15 4" />
                                <path d="M4 20v-7a4 4 0 0 1 4-4h12" />
                            </svg>
                        </button>

                        <div style={{ width: '1px', height: '24px', background: 'var(--line)', margin: '0 4px' }} />

                        <div
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 2,
                                border: '1px solid var(--line)',
                                borderRadius: 6,
                                padding: '2px 4px',
                                background: '#fff'
                            }}
                            title="Ansicht zoomen / verkleinern"
                        >
                            <button
                                type="button"
                                onClick={() => updateRosterZoom(rosterZoom - 0.1)}
                                disabled={rosterZoom <= 0.6}
                                aria-label="Verkleinern"
                                title="Verkleinern (-10%)"
                                style={{
                                    width: 24,
                                    height: 24,
                                    border: 'none',
                                    background: 'transparent',
                                    borderRadius: 4,
                                    cursor: rosterZoom <= 0.6 ? 'not-allowed' : 'pointer',
                                    color: rosterZoom <= 0.6 ? '#9ca3af' : '#374151',
                                    fontSize: 16,
                                    fontWeight: 600,
                                    lineHeight: 1
                                }}
                            >
                                −
                            </button>
                            <button
                                type="button"
                                onClick={() => updateRosterZoom(1)}
                                aria-label="Zoom zurücksetzen"
                                title="Auf 100% zurücksetzen"
                                style={{
                                    minWidth: 44,
                                    height: 24,
                                    border: 'none',
                                    background: 'transparent',
                                    borderRadius: 4,
                                    cursor: 'pointer',
                                    color: '#374151',
                                    fontSize: 12,
                                    fontWeight: 600,
                                    padding: '0 4px'
                                }}
                            >
                                {Math.round(rosterZoom * 100)}%
                            </button>
                            <button
                                type="button"
                                onClick={() => updateRosterZoom(rosterZoom + 0.1)}
                                disabled={rosterZoom >= 1.3}
                                aria-label="Vergrößern"
                                title="Vergrößern (+10%)"
                                style={{
                                    width: 24,
                                    height: 24,
                                    border: 'none',
                                    background: 'transparent',
                                    borderRadius: 4,
                                    cursor: rosterZoom >= 1.3 ? 'not-allowed' : 'pointer',
                                    color: rosterZoom >= 1.3 ? '#9ca3af' : '#374151',
                                    fontSize: 16,
                                    fontWeight: 600,
                                    lineHeight: 1
                                }}
                            >
                                +
                            </button>
                        </div>
                    </div>
                    </div>
                </div>
            </div>

            {/* Gemeinsamer Fixed Header Container für Monats-Tabs & Fahrzeug-Header */}
            <div
                ref={fixedHeaderContainerRef}
                style={{
                    position: 'fixed',
                    top: `calc(clamp(56px, 6.5vw, 90px) + ${topHeight}px)`,
                    left: sidebarCollapsed ? 56 : 200,
                    right: sidebarWidth + 16,
                    zIndex: 100,
                    background: 'var(--bg)',
                    paddingLeft: 24,
                    paddingRight: 24,
                    transition: 'left 0.15s'
                }}
            >
                {/* Monats-Tabs */}
                <div style={{
                    display: 'flex',
                    gap: '4px',
                    borderBottom: '1px solid #e5e7eb',
                    flexWrap: 'wrap',
                    paddingTop: 4,
                    paddingBottom: 20
                }}>
                    {months.map((m, i) => {
                        // Status-Farbe: Rot = in Bearbeitung, Grün = freigegeben vollständig, Gelb = freigegeben mit Lücken
                        const isReleased = releasedMonths[i];
                        const hasGaps = isReleased && monthsWithEmptySlots[i];
                        const stripeColor = !isReleased ? '#dc3545' : (hasGaps ? '#f59e0b' : '#28a745');

                        return (
                            <button
                                key={i}
                                disabled={isBusy}
                                onClick={() => {
                                    if (isBusy) return;
                                    onMonthChange(i);
                                    // Informiere andere Komponenten über Monatsänderung
                                    (window as any).rdPlanMonth = i;
                                    window.dispatchEvent(new CustomEvent('rdplan-month-changed', { detail: { month: i } }));
                                }}
                                style={{
                                    padding: '8px 16px',
                                    background: currentMonth === i ? '#f8f9fa' : 'transparent',
                                    border: 'none',
                                    borderBottom: `3px solid ${stripeColor}`,
                                    cursor: isBusy ? 'not-allowed' : 'pointer',
                                    fontWeight: currentMonth === i ? 600 : 400,
                                    color: currentMonth === i ? '#374151' : '#6b7280',
                                    transition: 'all 0.2s',
                                    fontSize: '14px',
                                    opacity: isBusy ? 0.6 : 1
                                }}
                                onMouseEnter={(e) => {
                                    if (isBusy) return;
                                    if (currentMonth !== i) {
                                        e.currentTarget.style.background = '#f3f4f6';
                                        e.currentTarget.style.color = '#374151';
                                    }
                                }}
                                onMouseLeave={(e) => {
                                    if (currentMonth !== i) {
                                        e.currentTarget.style.background = 'transparent';
                                        e.currentTarget.style.color = '#6b7280';
                                    }
                                }}
                            >
                                {m}
                            </button>
                        );
                    })}
                </div>
                {/* Ansichts-Umschalter (RTW/NEF + ITW) */}
                <div style={{
                    display: 'flex',
                    gap: '4px',
                    borderBottom: '1px solid #e5e7eb',
                    paddingTop: 12,
                    paddingBottom: 20
                }}>
                    {(() => {
                        // Prüfe ob die hervorgehobene Person im jeweils anderen Tab Einteilungen hat
                        let hasRtwNefAssignments = false;
                        let hasItwAssignments = false;

                        if (highlightedPersonKey) {
                            // Hole die Daten der hervorgehobenen Person
                            const personData = (localRoster as any)?.[highlightedPersonKey] || (roster as any)?.[highlightedPersonKey];

                            if (personData) {
                                // Durchsuche ALLE Tage im aktuellen Monat
                                const daysInMonth = new Date(year, currentMonth + 1, 0).getDate();
                                for (let d = 1; d <= daysInMonth; ++d) {
                                    const date = new Date(Date.UTC(year, currentMonth, d)).toISOString().slice(0, 10);
                                    const entry = personData[date];

                                    if (entry && entry.type) {
                                        const type = entry.type;

                                        // Prüfe ob RTW/NEF Einteilung
                                        if (type.startsWith('rtw') || type.startsWith('nef')) {
                                            hasRtwNefAssignments = true;
                                        }

                                        // Prüfe ob ITW Einteilung
                                        if (type.startsWith('itw_row_')) {
                                            hasItwAssignments = true;
                                        }
                                    }
                                }
                            }
                        }

                        const showRtwNefIndicator = viewMode === 'itw' && hasRtwNefAssignments;
                        const showItwIndicator = itwEnabled && viewMode === 'rtwnef' && hasItwAssignments;

                        return (
                            <>
                                <button
                                    disabled={isBusy}
                                    onClick={() => { if (!isBusy) setViewMode('rtwnef'); }}
                                    style={{
                                        padding: '8px 16px',
                                        background: viewMode === 'rtwnef' ? '#f8f9fa' : (showRtwNefIndicator ? '#fef2f2' : 'transparent'),
                                        border: 'none',
                                        borderBottom: viewMode === 'rtwnef' ? '3px solid #dc3545' : '3px solid transparent',
                                        cursor: isBusy ? 'not-allowed' : 'pointer',
                                        fontWeight: viewMode === 'rtwnef' ? 600 : (showRtwNefIndicator ? 600 : 400),
                                        color: viewMode === 'rtwnef' ? '#dc3545' : (showRtwNefIndicator ? '#dc2626' : '#6b7280'),
                                        transition: 'all 0.2s',
                                        fontSize: '14px',
                                        position: 'relative',
                                        opacity: isBusy ? 0.6 : 1
                                    }}
                                    onMouseEnter={(e) => {
                                        if (isBusy) return;
                                        if (viewMode !== 'rtwnef') {
                                            e.currentTarget.style.background = '#f3f4f6';
                                            e.currentTarget.style.color = '#374151';
                                        }
                                    }}
                                    onMouseLeave={(e) => {
                                        if (viewMode !== 'rtwnef') {
                                            e.currentTarget.style.background = showRtwNefIndicator ? '#fef2f2' : 'transparent';
                                            e.currentTarget.style.color = showRtwNefIndicator ? '#dc2626' : '#6b7280';
                                        }
                                    }}
                                >
                                    RTW/NEF
                                </button>
                                {itwEnabled && (
                                    <button
                                        disabled={isBusy}
                                        onClick={() => { if (!isBusy) setViewMode('itw'); }}
                                        style={{
                                            padding: '8px 16px',
                                            background: viewMode === 'itw' ? '#f8f9fa' : (showItwIndicator ? '#fefce8' : 'transparent'),
                                            border: 'none',
                                            borderBottom: viewMode === 'itw' ? '3px solid #ffc107' : '3px solid transparent',
                                            cursor: isBusy ? 'not-allowed' : 'pointer',
                                            fontWeight: viewMode === 'itw' ? 600 : (showItwIndicator ? 600 : 400),
                                            color: viewMode === 'itw' ? '#ffc107' : (showItwIndicator ? '#ca8a04' : '#6b7280'),
                                            transition: 'all 0.2s',
                                            fontSize: '14px',
                                            position: 'relative',
                                            opacity: isBusy ? 0.6 : 1
                                        }}
                                        onMouseEnter={(e) => {
                                            if (isBusy) return;
                                            if (viewMode !== 'itw') {
                                                e.currentTarget.style.background = '#f3f4f6';
                                                e.currentTarget.style.color = '#374151';
                                            }
                                        }}
                                        onMouseLeave={(e) => {
                                            if (viewMode !== 'itw') {
                                                e.currentTarget.style.background = showItwIndicator ? '#fefce8' : 'transparent';
                                                e.currentTarget.style.color = showItwIndicator ? '#ca8a04' : '#6b7280';
                                            }
                                        }}
                                    >
                                        ITW
                                    </button>
                                )}
                            </>
                        );
                    })()}
                </div>

                {/* Fahrzeug-Header (RTW/NEF) im Fixed Container */}
                {viewMode === 'rtwnef' && (
                    <div
                        ref={vehicleHeaderRef}
                        style={{ overflowX: 'auto', overflowY: 'hidden', background: 'var(--bg)' }}
                        onScroll={(e) => {
                            // Synchronisiere zurück zum Content wenn Header gescrollt wird
                            if (contentRef.current && isScrollSyncingRef.current !== 'content') {
                                isScrollSyncingRef.current = 'header';
                                contentRef.current.scrollLeft = e.currentTarget.scrollLeft;
                                requestAnimationFrame(() => {
                                    if (isScrollSyncingRef.current === 'header') {
                                        isScrollSyncingRef.current = null;
                                    }
                                });
                            }
                        }}
                    >
                        <div className={styles.container} style={{ zoom: rosterZoom } as React.CSSProperties}>
                            {/* 1. REGEL-RTWS */}
                            {(rtwVehicles || []).map((v, rIdx) => ({ v, rIdx })).filter(item => item.v.category !== 'reserve').map(({ v, rIdx }) => {
                                const monthDays = buildDepartmentDaysForMonth(currentMonth);
                                const periods = rtwVehiclePeriods[v.id] || [];
                                const specialDays = (vehicleSpecialDays || []).filter((s: any) => (s.vehicleType || 'rtw') === 'rtw' && Number(s.vehicleId) === Number(v.id));
                                const isActiveInMonth = monthDays.some(dateStr => isVehicleActiveOnDate(dateStr, periods, specialDays, false).active);
                                if (!isActiveInMonth) return null;

                                return (
                                    <div key={`rtw_header_${rIdx}`} style={{
                                        marginRight: 8,
                                        marginBottom: 4,
                                        width: 'var(--vehicle-card-width)',
                                        minWidth: 'var(--vehicle-card-width)',
                                        maxWidth: 'var(--vehicle-card-width)',
                                        height: 58,
                                        padding: '6px 8px 4px 8px',
                                        boxSizing: 'border-box',
                                        background: '#ffffff',
                                        borderRadius: '8px 8px 0 0',
                                        border: '1px solid transparent',
                                        position: 'relative',
                                        overflow: 'hidden'
                                    }}>
                                        <div style={{
                                            display: 'grid',
                                            gridTemplateColumns: '60px minmax(0, 1fr) minmax(0, 1fr)',
                                            gap: '6px',
                                            alignItems: 'center'
                                        }}>
                                            <div style={{
                                                gridColumn: '2 / span 2',
                                                textAlign: 'center',
                                                fontWeight: 700,
                                                fontSize: 14,
                                                lineHeight: '1.2',
                                                color: 'var(--text)',
                                                whiteSpace: 'nowrap',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                marginBottom: 3
                                            }}>
                                                {v.name || rtwNames[rIdx] || ''}
                                            </div>
                                            <div></div>
                                            <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600, textAlign: 'center', lineHeight: '1.2' }}>Tag</div>
                                            <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600, textAlign: 'center', lineHeight: '1.2' }}>Nacht</div>
                                        </div>
                                        <div style={{
                                            position: 'absolute',
                                            bottom: 0,
                                            left: 0,
                                            right: 0,
                                            height: '3px',
                                            background: '#ef4444',
                                            borderRadius: '3px 3px 0 0'
                                        }} />
                                    </div>
                                );
                            })}
                            {/* 2. REGEL-NEFS */}
                            {(nefVehicles || []).map((v, nIdx) => ({ v, nIdx })).filter(item => item.v.category !== 'reserve').map(({ v, nIdx }) => {
                                const monthDays = buildDepartmentDaysForMonth(currentMonth);
                                const periods = nefVehiclePeriods[v.id] || [];
                                const specialDays = (vehicleSpecialDays || []).filter((s: any) => (s.vehicleType || 'nef') === 'nef' && Number(s.vehicleId) === Number(v.id));
                                const isActiveInMonth = monthDays.some(dateStr => isVehicleActiveOnDate(dateStr, periods, specialDays, false).active);
                                if (!isActiveInMonth) return null;

                                const nefLabel = v.occupancy_mode === '24h' ? '24h' : 'Tag';
                                return (
                                    <div key={`nef_header_${nIdx}`} style={{
                                        marginRight: 8,
                                        marginBottom: 4,
                                        width: 'var(--vehicle-card-width)',
                                        minWidth: 'var(--vehicle-card-width)',
                                        maxWidth: 'var(--vehicle-card-width)',
                                        height: 58,
                                        padding: '6px 8px 4px 8px',
                                        boxSizing: 'border-box',
                                        background: '#ffffff',
                                        borderRadius: '8px 8px 0 0',
                                        border: '1px solid transparent',
                                        position: 'relative',
                                        overflow: 'hidden'
                                    }}>
                                        <div style={{
                                            display: 'grid',
                                            gridTemplateColumns: '60px minmax(0, 1fr)',
                                            gap: '6px',
                                            alignItems: 'center'
                                        }}>
                                            <div style={{
                                                gridColumn: '2 / span 1',
                                                textAlign: 'center',
                                                fontWeight: 700,
                                                fontSize: 14,
                                                lineHeight: '1.2',
                                                color: 'var(--text)',
                                                whiteSpace: 'nowrap',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                marginBottom: 3
                                            }}>
                                                {v.name || nefName || ''}
                                            </div>
                                            <div></div>
                                            <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600, textAlign: 'center', lineHeight: '1.2' }}>{nefLabel}</div>
                                        </div>
                                        <div style={{
                                            position: 'absolute',
                                            bottom: 0,
                                            left: 0,
                                            right: 0,
                                            height: '3px',
                                            background: '#ef4444',
                                            borderRadius: '3px 3px 0 0'
                                        }} />
                                    </div>
                                );
                            })}
                            {/* 3. RESERVE-RTWS (GANZ RECHTS) */}
                            {(rtwVehicles || []).map((v, rIdx) => ({ v, rIdx })).filter(item => item.v.category === 'reserve').map(({ v, rIdx }) => {
                                const monthDays = buildDepartmentDaysForMonth(currentMonth);
                                const periods = rtwVehiclePeriods[v.id] || [];
                                const specialDays = (vehicleSpecialDays || []).filter((s: any) => (s.vehicleType || 'rtw') === 'rtw' && Number(s.vehicleId) === Number(v.id));
                                const isActiveInMonth = monthDays.some(dateStr => isVehicleActiveOnDate(dateStr, periods, specialDays, true).active);
                                if (!isActiveInMonth) return null;

                                return (
                                    <div key={`rtw_header_${rIdx}`} style={{
                                        marginRight: 8,
                                        marginBottom: 4,
                                        width: 'var(--vehicle-card-width)',
                                        minWidth: 'var(--vehicle-card-width)',
                                        maxWidth: 'var(--vehicle-card-width)',
                                        height: 58,
                                        padding: '6px 8px 4px 8px',
                                        boxSizing: 'border-box',
                                        background: '#ffffff',
                                        borderRadius: '8px 8px 0 0',
                                        border: '1px solid transparent',
                                        position: 'relative',
                                        overflow: 'hidden'
                                    }}>
                                        <div style={{
                                            display: 'grid',
                                            gridTemplateColumns: '60px minmax(0, 1fr) minmax(0, 1fr)',
                                            gap: '6px',
                                            alignItems: 'center'
                                        }}>
                                            <div style={{
                                                gridColumn: '2 / span 2',
                                                textAlign: 'center',
                                                fontWeight: 700,
                                                fontSize: 14,
                                                lineHeight: '1.2',
                                                color: '#b91c1c',
                                                whiteSpace: 'nowrap',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                marginBottom: 3
                                            }}>
                                                {v.name || rtwNames[rIdx] || ''} <span style={{ fontSize: 11, fontWeight: 500, color: '#ef4444' }}>(Reserve)</span>
                                            </div>
                                            <div></div>
                                            <div style={{ fontSize: 11, color: '#b91c1c', fontWeight: 600, textAlign: 'center', lineHeight: '1.2' }}>Tag</div>
                                            <div style={{ fontSize: 11, color: '#b91c1c', fontWeight: 600, textAlign: 'center', lineHeight: '1.2' }}>Nacht</div>
                                        </div>
                                        <div style={{
                                            position: 'absolute',
                                            bottom: 0,
                                            left: 0,
                                            right: 0,
                                            height: '3px',
                                            background: '#fca5a5',
                                            borderRadius: '3px 3px 0 0'
                                        }} />
                                    </div>
                                );
                            })}
                            {/* 4. RESERVE-NEFS (GANZ RECHTS) */}
                            {(nefVehicles || []).map((v, nIdx) => ({ v, nIdx })).filter(item => item.v.category === 'reserve').map(({ v, nIdx }) => {
                                const monthDays = buildDepartmentDaysForMonth(currentMonth);
                                const periods = nefVehiclePeriods[v.id] || [];
                                const specialDays = (vehicleSpecialDays || []).filter((s: any) => (s.vehicleType || 'nef') === 'nef' && Number(s.vehicleId) === Number(v.id));
                                const isActiveInMonth = monthDays.some(dateStr => isVehicleActiveOnDate(dateStr, periods, specialDays, true).active);
                                if (!isActiveInMonth) return null;

                                const nefLabel = v.occupancy_mode === '24h' ? '24h' : 'Tag';

                                return (
                                    <div key={`nef_header_${nIdx}`} style={{
                                        marginRight: 8,
                                        marginBottom: 4,
                                        width: 'var(--vehicle-card-width)',
                                        minWidth: 'var(--vehicle-card-width)',
                                        maxWidth: 'var(--vehicle-card-width)',
                                        height: 58,
                                        padding: '6px 8px 4px 8px',
                                        boxSizing: 'border-box',
                                        background: '#ffffff',
                                        borderRadius: '8px 8px 0 0',
                                        border: '1px solid transparent',
                                        position: 'relative',
                                        overflow: 'hidden'
                                    }}>
                                        <div style={{
                                            display: 'grid',
                                            gridTemplateColumns: '60px minmax(0, 1fr)',
                                            gap: '6px',
                                            alignItems: 'center'
                                        }}>
                                            <div style={{
                                                gridColumn: '2 / span 1',
                                                textAlign: 'center',
                                                fontWeight: 700,
                                                fontSize: 14,
                                                lineHeight: '1.2',
                                                color: '#b91c1c',
                                                whiteSpace: 'nowrap',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                marginBottom: 3
                                            }}>
                                                {v.name || nefName || ''} <span style={{ fontSize: 11, fontWeight: 500, color: '#ef4444' }}>(Reserve)</span>
                                            </div>
                                            <div></div>
                                            <div style={{ fontSize: 11, color: '#b91c1c', fontWeight: 600, textAlign: 'center', lineHeight: '1.2' }}>{nefLabel}</div>
                                        </div>
                                        <div style={{
                                            position: 'absolute',
                                            bottom: 0,
                                            left: 0,
                                            right: 0,
                                            height: '3px',
                                            background: '#fca5a5',
                                            borderRadius: '3px 3px 0 0'
                                        }} />
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Fahrzeug-Header (ITW) im Fixed Container */}
                {viewMode === 'itw' && itwEnabled && (
                    <div style={{ padding: '8px 12px', borderBottom: '2px solid #f59e0b' }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', textAlign: 'left' }}>ITW</div>
                    </div>
                )}

            </div>
            {/* Ende Fixed Header Container */}

            {/* Content-Bereich mit padding-top um Platz für fixed Header zu schaffen */}
            <div
                ref={contentRef}
                style={{
                    paddingTop: headerHeight,
                    paddingBottom: 12,
                    paddingLeft: 24,
                    paddingRight: 24,
                    overflowX: 'auto',
                    overflowY: 'visible',
                    transition: 'padding-left 0.15s, opacity 0.25s ease',
                    boxSizing: 'border-box',
                    pointerEvents: isBusy ? 'none' : 'auto',
                    opacity: isBusy ? 0.72 : 1,
                    cursor: isBusy ? 'wait' : 'default'
                }}
                onScroll={handleContentScroll}
            >

                {/* View Protection: Hide content if read-only and not released */}
                {!canWrite && !releasedMonths[currentMonth] ? (
                    <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: '400px',
                        color: '#6b7280',
                        background: '#f9fafb',
                        borderRadius: '8px',
                        border: '1px dashed #d1d5db',
                        margin: '20px'
                    }}>
                        <div style={{ fontSize: '48px', marginBottom: '16px' }}>🔒</div>
                        <div style={{ fontSize: '20px', fontWeight: 600, marginBottom: '8px' }}>Einteilung noch nicht freigegeben</div>
                        <div style={{ fontSize: '14px' }}>Die Einteilung für diesen Monat ist derzeit nur für Administratoren sichtbar.</div>
                    </div>
                ) : (
                    <div style={{ zoom: rosterZoom } as React.CSSProperties}>



                        {viewMode === 'rtwnef' && (
                            <>
                                {days.map(d => {
                                    const getDutyCodeFor = (key: string) => getDutyCodeForDate(key, d.date);
                                    const getAssignedValue = (slotId: string) => getAssignedValueFor(d.date, slotId);
                                    const clearAssignedForSlot = async (slotId: string) => clearAssignedForDate(slotId, d.date);
                                    const isFirstDay = days.length > 0 && days[0].date === d.date;

                                    // Prüfe ob hervorgehobene Person an diesem Tag eingeteilt oder verfügbar ist
                                    let dayHighlightColor: string | undefined = undefined;
                                    if (selectedAvailDate === d.date) {
                                        dayHighlightColor = '#e8f5e9';
                                    } else if (highlightedPersonKey) {
                                        const personValue = highlightedPersonKey.startsWith('p_')
                                            ? `p:${highlightedPersonKey.slice(2)}`
                                            : highlightedPersonKey.startsWith('a_')
                                            ? `a:${highlightedPersonKey.slice(2)}`
                                            : highlightedPersonKey;

                                        // Prüfe alle Slots an diesem Tag
                                        let isAssigned = false;
                                        let isAvailable = false;

                                        // 1. RTW Slots prüfen
                                        for (let rIdx = 0; rIdx < (rtwVehicles || []).length; rIdx++) {
                                            const slots = [
                                                `rtw${rIdx + 1}_tag_1`, `rtw${rIdx + 1}_nacht_1`,
                                                `rtw${rIdx + 1}_tag_2`, `rtw${rIdx + 1}_nacht_2`,
                                                `rtw${rIdx + 1}_tag_3`, `rtw${rIdx + 1}_nacht_3`
                                            ];
                                            for (const slotId of slots) {
                                                const value = getAssignedValueFor(d.date, slotId);
                                                if (value === personValue) {
                                                    isAssigned = true;
                                                    break;
                                                }
                                            }
                                            if (isAssigned) break;
                                        }

                                        // 2. NEF Slots prüfen
                                        if (!isAssigned) {
                                            for (let nIdx = 0; nIdx < (nefVehicles || []).length; nIdx++) {
                                                const nefSlots = [`nef${nIdx + 1}_assist`, `nef${nIdx + 1}_azubi`];
                                                for (const slotId of nefSlots) {
                                                    const value = getAssignedValueFor(d.date, slotId);
                                                    if (value === personValue) {
                                                        isAssigned = true;
                                                        break;
                                                    }
                                                }
                                                if (isAssigned) break;
                                            }
                                        }

                                        // 3. ITW Slots prüfen (FzF, Ma, Azubi)
                                        if (!isAssigned) {
                                            const itwSlots = ['itw_row_1', 'itw_row_2', 'itw_row_3'];
                                            for (const slotId of itwSlots) {
                                                const value = getAssignedValueFor(d.date, slotId);
                                                if (value === personValue) {
                                                    isAssigned = true;
                                                    break;
                                                }
                                            }
                                        }

                                        // 4. Roster-Eintrag der Person direkt prüfen (falls Slot als type vorliegt)
                                        if (!isAssigned) {
                                            const personEntry = ((localRoster as any)?.[highlightedPersonKey]?.[d.date]) || ((roster as any)?.[highlightedPersonKey]?.[d.date]);
                                            const assignedType = String(personEntry?.type || '');
                                            if (assignedType.startsWith('itw_row_') || assignedType.startsWith('rtw') || assignedType.startsWith('nef')) {
                                                isAssigned = true;
                                            }
                                        }

                                        // Wenn nicht eingeteilt, prüfe ob verfügbar für RTW (nicht 'off' und NICHT 'itw')
                                        if (!isAssigned) {
                                            const dutyCode = getDutyCodeFor(highlightedPersonKey);
                                            if (dutyCode && dutyCode.trim() !== '') {
                                                const evalMode = auswertungByType[dutyCode];
                                                if (evalMode && evalMode !== 'off' && evalMode !== 'itw') {
                                                    isAvailable = true;
                                                }
                                            }
                                        }

                                        // Nur grün markieren wenn verfügbar (nicht eingeteilt)
                                        if (isAvailable) {
                                            dayHighlightColor = '#e8f5e9'; // Grün: verfügbar
                                        }
                                    }

                                    return (
                                        <div key={d.date} style={{ marginBottom: 12, width: 'max-content', minWidth: '100%' }}>
                                            {(() => {
                                                const dt = new Date(d.date + 'T00:00:00');
                                                const label = dt.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }); // DD.MM

                                                const tooltipParts = getCommentLinesForDate(d.date);
                                                const commentCount = tooltipParts.length;

                                                const tooltipText = tooltipParts.join('\n');

                                                return (
                                                    <div
                                                        onClick={() => setSelectedAvailDate(selectedAvailDate === d.date ? null : d.date)}
                                                        style={{
                                                        position: 'sticky',
                                                        top: 0,
                                                        background: dayHighlightColor || 'var(--bg)',
                                                        zIndex: 2,
                                                        textAlign: 'left',
                                                        fontWeight: 600,
                                                        marginBottom: 6,
                                                        padding: '2px 0',
                                                        borderRadius: dayHighlightColor ? 4 : 0,
                                                        paddingLeft: dayHighlightColor ? 6 : 0,
                                                        paddingRight: dayHighlightColor ? 6 : 0,
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        gap: '6px',
                                                        cursor: 'pointer'
                                                    }}>
                                                        <span>{label} <small style={{ fontWeight: 400 }}>({d.weekday})</small></span>
                                                        {commentCount > 0 && (
                                                            <div
                                                                title={tooltipText || 'Kommentare anzeigen'}
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setActiveCommentsData({ dateStr: label, comments: tooltipParts });
                                                                }}
                                                                style={{
                                                                    display: 'inline-flex',
                                                                    alignItems: 'center',
                                                                    justifyContent: 'center',
                                                                    minWidth: '18px',
                                                                    height: '18px',
                                                                    padding: '0 5px',
                                                                    background: '#dc3545',
                                                                    color: 'white',
                                                                    borderRadius: '999px',
                                                                    fontSize: '11px',
                                                                    fontWeight: 700,
                                                                    lineHeight: 1,
                                                                    cursor: 'pointer'
                                                                }}
                                                            >
                                                                {commentCount > 99 ? '99+' : commentCount}
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })()}
                                            {viewMode === 'rtwnef' && <div className={styles.dayDivider} style={{ width: '100%' }} />}
                                            <div>
                                                <div className={styles.container}>
                                                    {(() => {
                                                        const formatSameDaySlotLabel = (slotType: string): string => {
                                                            const rtwMatch = slotType.match(/^rtw(\d+)_(tag|nacht)_(\d+)$/);
                                                            if (rtwMatch) {
                                                                const idx = Math.max(0, Number(rtwMatch[1]) - 1);
                                                                const vehName = rtwVehicles?.[idx]?.name?.trim() || `RTW ${rtwMatch[1]}`;
                                                                return `${vehName} (${rtwMatch[2] === 'tag' ? 'Tag' : 'Nacht'})`;
                                                            }
                                                            const nefMatch = slotType.match(/^nef(\d+)?_(assist|azubi)$/);
                                                            if (nefMatch) {
                                                                const idx = nefMatch[1] ? Math.max(0, Number(nefMatch[1]) - 1) : 0;
                                                                const vehName = nefVehicles?.[idx]?.name?.trim() || `NEF ${idx + 1}`;
                                                                return vehName;
                                                            }
                                                            if (/^itw_row_/.test(slotType)) return 'ITW';
                                                            return slotType;
                                                        };

                                                        const dayAssignmentsMap = new Map<string, Array<{ slotId: string; label: string }>>();
                                                        {
                                                            const mergedKeys = new Set<string>([
                                                                ...Object.keys(localRoster || {}),
                                                                ...Object.keys(roster || {}),
                                                            ]);
                                                            for (const key of mergedKeys) {
                                                                const entry = ((localRoster as any)?.[key]?.[d.date]) || ((roster as any)?.[key]?.[d.date]);
                                                                const slotType = String(entry?.type || '').trim();
                                                                if (!slotType || slotType === 'text') continue;
                                                                const optVal = key.startsWith('p_') ? `p:${key.slice(2)}`
                                                                    : key.startsWith('a_') ? `a:${key.slice(2)}`
                                                                    : key.startsWith('g_') ? `g:${key.slice(2)}`
                                                                    : key.startsWith('d_') ? `d:${key.slice(2)}`
                                                                    : `p:${key}`;
                                                                const list = dayAssignmentsMap.get(optVal) || [];
                                                                list.push({ slotId: slotType, label: formatSameDaySlotLabel(slotType) });
                                                                dayAssignmentsMap.set(optVal, list);
                                                            }
                                                        }

                                                        const getPersonDropdownFlags = (optValue: string) => {
                                                            if (!optValue || !optValue.startsWith('p:')) {
                                                                return { isFachgruppe: false, isUe50: false, isLpal: false };
                                                            }
                                                            const pid = Number(optValue.slice(2));
                                                            if (!Number.isFinite(pid)) {
                                                                return { isFachgruppe: false, isUe50: false, isLpal: false };
                                                            }
                                                            const pObj = personnel.find(x => x.id === pid) || allPersonnel?.find(x => x.id === pid);
                                                            const isFachgruppe = featureTaucher
                                                                ? ((pObj as any)?.taucherMonthly ? !!(pObj as any).taucherMonthly[currentMonth] : !!taucherMonthlyMap[pid]?.[currentMonth])
                                                                : false;
                                                            const isUe50 = (pObj as any)?.ue50Monthly ? !!(pObj as any).ue50Monthly[currentMonth] : !!ue50MonthlyMap[pid]?.[currentMonth];
                                                            const isLpal = (pObj as any)?.lpalMonthly ? !!(pObj as any).lpalMonthly[currentMonth] : !!lpalMonthlyMap[pid]?.[currentMonth];
                                                            return { isFachgruppe, isUe50, isLpal };
                                                        };

                                                        const getSlotSelectStyle = (optValue: string, baseStyle?: React.CSSProperties): React.CSSProperties | undefined => {
                                                            const { isFachgruppe } = getPersonDropdownFlags(optValue);
                                                            if (!isFachgruppe) return baseStyle;
                                                            return { ...(baseStyle || {}), borderRight: '3.5px solid #1976d2' };
                                                        };

                                                        const renderSlotOptionList = (
                                                            slotId: string,
                                                            opts: Array<{ value: string; label: string; title?: string; isPrevShiftWarn?: boolean }>
                                                        ) => opts.map(o => {
                                                            const assigned = dayAssignmentsMap.get(o.value) || [];
                                                            const otherSlots = assigned.filter(s =>
                                                                s.slotId !== slotId &&
                                                                !(slotId === 'nef1_assist' && s.slotId === 'nef_assist') &&
                                                                !(slotId === 'nef1_azubi' && s.slotId === 'nef_azubi')
                                                            );
                                                            const isAssignedElsewhere = otherSlots.length > 0;
                                                            const { isFachgruppe, isUe50, isLpal } = getPersonDropdownFlags(o.value);
                                                            // Vorschicht-Warnung: nur Warndreieck, keine eigene Farbe
                                                            const prefix = `${isAssignedElsewhere ? '✓ ' : ''}${o.isPrevShiftWarn ? '⚠ ' : ''}`;
                                                            const tooltipParts: string[] = [];
                                                            if (isAssignedElsewhere) {
                                                                tooltipParts.push(`Bereits eingeteilt auf: ${otherSlots.map(s => s.label).join(', ')}`);
                                                            }
                                                            if (isLpal) {
                                                                tooltipParts.push('LPAL');
                                                            } else if (isUe50) {
                                                                tooltipParts.push('Ü50');
                                                            }
                                                            if (isFachgruppe) {
                                                                tooltipParts.push('Fachgruppe');
                                                            }
                                                            if (o.title) {
                                                                tooltipParts.push(o.title);
                                                            }
                                                            const color = isLpal
                                                                ? '#fd7e14'
                                                                : isUe50
                                                                    ? '#dc3545'
                                                                    : isFachgruppe
                                                                        ? '#1976d2'
                                                                        : isAssignedElsewhere
                                                                            ? '#64748b'
                                                                            : undefined;
                                                            const fontWeight = (isLpal || isUe50 || isFachgruppe) ? 600 : undefined;
                                                            const style: React.CSSProperties | undefined =
                                                                (color || fontWeight || isFachgruppe)
                                                                    ? {
                                                                        ...(color ? { color } : {}),
                                                                        ...(fontWeight ? { fontWeight } : {}),
                                                                        ...(isFachgruppe ? { borderRight: '3.5px solid #1976d2' } : {}),
                                                                    }
                                                                    : undefined;
                                                            return (
                                                                <option
                                                                    key={o.value}
                                                                    value={o.value}
                                                                    title={tooltipParts.length ? tooltipParts.join('\n') : undefined}
                                                                    style={style}
                                                                >
                                                                    {prefix}{o.label}
                                                                </option>
                                                            );
                                                        });

                                                        const renderRtwCard = (v: typeof rtwVehicles[0], rIdx: number) => {
                                                            const isReserve = v.category === 'reserve';
                                                            const dayStatus = isVehicleActiveOnDate(
                                                                d.date,
                                                                rtwVehiclePeriods[v.id] || [],
                                                                (vehicleSpecialDays || []).filter((s: any) => (s.vehicleType || 'rtw') === 'rtw' && Number(s.vehicleId) === Number(v.id)),
                                                                isReserve
                                                            );
                                                            if (!dayStatus.active) return null;

                                                            const showTag = dayStatus.shiftMode !== 'nacht';
                                                            const showNacht = dayStatus.shiftMode !== 'tag';
                                                            const gridCols = (showTag && showNacht) ? '60px minmax(0, 1fr) minmax(0, 1fr)' : '60px minmax(0, 1fr)';

                                                            const prevDeptDateForDay = prevShiftWarningRules?.enabled
                                                                ? findPrevDepartmentDutyDate({
                                                                    date: d.date,
                                                                    department,
                                                                    shiftPattern,
                                                                    deptPatternSeqs,
                                                                })
                                                                : null;

                                                            const mapRtwPersonOption = (p: { id: number; name: string }, slotId: string) => {
                                                                if (!prevShiftWarningRules?.enabled) {
                                                                    return { value: `p:${p.id}`, label: `${p.name}`, title: undefined as string | undefined, isPrevShiftWarn: false };
                                                                }
                                                                const warn = checkPrevRtwShiftWarning({
                                                                    personKey: `p_${p.id}`,
                                                                    personLabel: p.name,
                                                                    date: d.date,
                                                                    targetSlotId: slotId,
                                                                    roster,
                                                                    localRoster,
                                                                    rules: prevShiftWarningRules,
                                                                    rtwVehicles,
                                                                    prevDepartmentDate: prevDeptDateForDay,
                                                                });
                                                                if (!warn) {
                                                                    return { value: `p:${p.id}`, label: `${p.name}`, title: undefined as string | undefined, isPrevShiftWarn: false };
                                                                }
                                                                const tooltip = warn.message.replace(/\n\nTrotzdem einteilen\?$/, '');
                                                                return {
                                                                    value: `p:${p.id}`,
                                                                    label: `${p.name}`,
                                                                    title: tooltip,
                                                                    isPrevShiftWarn: true,
                                                                };
                                                            };

                                                            return (
                                                                <div key={`rtw_${rIdx}`} className={styles.rtwTable} style={{ gridTemplateColumns: gridCols }}>
                                                                    <div className={styles.rowLabel}>FzF</div>
                                                                    {showTag && (() => {
                                                                        const slotId = `rtw${rIdx + 1}_tag_1`;
                                                                        const value = getAssignedValue(slotId);

                                                                        const optionsP = personnel
                                                                            .filter(p => {
                                                                                const hasQual = p.fahrzeugfuehrer;
                                                                                const dutyCode = getDutyCodeFor(`p_${p.id}`);
                                                                                const allowed = allowedByAuswertung(dutyCode, 'tag');
                                                                                return allowed && hasQual && isEligibleOnDate(p, d.date);
                                                                            })
                                                                            .map(p => mapRtwPersonOption(p, slotId));
                                                                        const guestsForDate = guests.filter(g => isGuestActiveOnDate(g, d.date)).map(g => ({ value: `g:${g.id}`, label: `(Gast) ${g.name}` }));
                                                                        const allOptionsP = [...optionsP, ...guestsForDate];
                                                                        const renderOptions = value && !allOptionsP.some(o => o.value === value)
                                                                            ? [{ value, label: findPersonLabelByValue(value) }, ...allOptionsP] : allOptionsP;

                                                                        const isAssigned = highlightedPersonKey && value && value.startsWith('p:') && value === `p:${highlightedPersonKey.replace('p_', '')}`;
                                                                        const highlightStyle = getSlotSelectStyle(value, isAssigned ? { background: '#ffebee', fontWeight: 600 } : undefined);

                                                                        return (
                                                                            <select
                                                                                className={styles.select}
                                                                                value={value}
                                                                                disabled={!canWrite || isBusy}
                                                                                style={highlightStyle}
                                                                                onChange={e => { const v = e.target.value; if (v === '') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForSlot(slotId); } else { handleAssign(d.date, d.dayOfYear, v, slotId); } }}
                                                                                onKeyDown={e => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForSlot(slotId); } }}>
                                                                                <option value=""></option>
                                                                                {renderSlotOptionList(slotId, renderOptions)}
                                                                            </select>
                                                                        );
                                                                    })()}
                                                                    {showNacht && (() => {
                                                                        const slotId = `rtw${rIdx + 1}_nacht_1`;
                                                                        const value = getAssignedValue(slotId);
                                                                        const optionsP = personnel
                                                                            .filter(p => allowedByAuswertung(getDutyCodeFor(`p_${p.id}`), 'nacht') && p.fahrzeugfuehrer && isEligibleOnDate(p, d.date))
                                                                            .map(p => mapRtwPersonOption(p, slotId));
                                                                        const guestsForDate = guests.filter(g => isGuestActiveOnDate(g, d.date)).map(g => ({ value: `g:${g.id}`, label: `(Gast) ${g.name}` }));
                                                                        const allOptionsP = [...optionsP, ...guestsForDate];
                                                                        const renderOptions = value && !allOptionsP.some(o => o.value === value)
                                                                            ? [{ value, label: findPersonLabelByValue(value) }, ...allOptionsP] : allOptionsP;

                                                                        const isAssigned = highlightedPersonKey && value && value.startsWith('p:') && value === `p:${highlightedPersonKey.replace('p_', '')}`;
                                                                        const highlightStyle = getSlotSelectStyle(value, isAssigned ? { background: '#e3f2fd', fontWeight: 600 } : undefined);

                                                                        return (
                                                                            <select
                                                                                className={styles.select}
                                                                                value={value}
                                                                                disabled={!canWrite || isBusy}
                                                                                style={highlightStyle}
                                                                                onChange={e => { const v = e.target.value; if (v === '') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForSlot(slotId); } else { handleAssign(d.date, d.dayOfYear, v, slotId); } }}
                                                                                onKeyDown={e => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForSlot(slotId); } }}>
                                                                                <option value=""></option>
                                                                                {renderSlotOptionList(slotId, renderOptions)}
                                                                            </select>
                                                                        );
                                                                    })()}
                                                                    <div className={styles.rowLabel}>Ma</div>
                                                                    {showTag && (() => {
                                                                        const slotId = `rtw${rIdx + 1}_tag_2`;
                                                                        const value = getAssignedValue(slotId);
                                                                        const optionsP = personnel
                                                                            .filter(p => allowedByAuswertung(getDutyCodeFor(`p_${p.id}`), 'tag') && isEligibleOnDate(p, d.date))
                                                                            .map(p => mapRtwPersonOption(p, slotId));
                                                                        const optionsA = azubis
                                                                            .filter(a => allowedByAuswertung(getDutyCodeFor(`a_${a.id}`), 'tag'))
                                                                            .map(a => ({ value: `a:${a.id}`, label: `${a.name}` }));
                                                                        const options = [...optionsP, ...optionsA];
                                                                        const guestsForDate = guests.filter(g => isGuestActiveOnDate(g, d.date)).map(g => ({ value: `g:${g.id}`, label: `(Gast) ${g.name}` }));
                                                                        const allOptions = [...options, ...guestsForDate];
                                                                        const renderOptions = value && !allOptions.some(o => o.value === value)
                                                                            ? [{ value, label: findPersonLabelByValue(value) }, ...allOptions] : allOptions;

                                                                        const isAssigned = highlightedPersonKey && value && value.startsWith('p:') && value === `p:${highlightedPersonKey.replace('p_', '')}`;
                                                                        const highlightStyle = getSlotSelectStyle(value, isAssigned ? { background: '#ffebee', fontWeight: 600 } : undefined);

                                                                        return (
                                                                            <select className={styles.select} value={value}
                                                                                disabled={!canWrite || isBusy}
                                                                                style={highlightStyle}
                                                                                onChange={e => { const v = e.target.value; if (v === '') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForSlot(slotId); } else { handleAssign(d.date, d.dayOfYear, v, slotId); } }}
                                                                                onKeyDown={e => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForSlot(slotId); } }}>
                                                                                <option value=""></option>
                                                                                {renderSlotOptionList(slotId, renderOptions)}
                                                                            </select>
                                                                        );
                                                                    })()}
                                                                    {showNacht && (() => {
                                                                        const slotId = `rtw${rIdx + 1}_nacht_2`;
                                                                        const value = getAssignedValue(slotId);
                                                                        const optionsP = personnel
                                                                            .filter(p => allowedByAuswertung(getDutyCodeFor(`p_${p.id}`), 'nacht') && isEligibleOnDate(p, d.date))
                                                                            .map(p => mapRtwPersonOption(p, slotId));
                                                                        const optionsA = azubis
                                                                            .filter(a => allowedByAuswertung(getDutyCodeFor(`a_${a.id}`), 'nacht'))
                                                                            .map(a => ({ value: `a:${a.id}`, label: `${a.name}` }));
                                                                        const options = [...optionsP, ...optionsA];
                                                                        const guestsForDate = guests.filter(g => isGuestActiveOnDate(g, d.date)).map(g => ({ value: `g:${g.id}`, label: `(Gast) ${g.name}` }));
                                                                        const allOptions = [...options, ...guestsForDate];
                                                                        const renderOptions = value && !allOptions.some(o => o.value === value)
                                                                            ? [{ value, label: findPersonLabelByValue(value) }, ...allOptions] : allOptions;

                                                                        const isAssigned = highlightedPersonKey && value && value.startsWith('p:') && value === `p:${highlightedPersonKey.replace('p_', '')}`;
                                                                        const highlightStyle = getSlotSelectStyle(value, isAssigned ? { background: '#e3f2fd', fontWeight: 600 } : undefined);

                                                                        return (
                                                                            <select className={styles.select} value={value}
                                                                                disabled={!canWrite || isBusy}
                                                                                style={highlightStyle}
                                                                                onChange={e => { const v = e.target.value; if (v === '') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForSlot(slotId); } else { handleAssign(d.date, d.dayOfYear, v, slotId); } }}
                                                                                onKeyDown={e => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForSlot(slotId); } }}>
                                                                                <option value=""></option>
                                                                                {renderSlotOptionList(slotId, renderOptions)}
                                                                            </select>
                                                                        );
                                                                    })()}
                                                                    <div className={styles.rowLabel}>Azubi</div>
                                                                    {showTag && (() => {
                                                                        const slotId = `rtw${rIdx + 1}_tag_3`;
                                                                        const value = getAssignedValue(slotId);
                                                                        const optionsA = azubis
                                                                            .filter(a => allowedByAuswertung(getDutyCodeFor(`a_${a.id}`), 'tag'))
                                                                            .map(a => ({ value: `a:${a.id}`, label: `${a.name}` }));
                                                                        const guestsForDate = guests.filter(g => isGuestActiveOnDate(g, d.date)).map(g => ({ value: `g:${g.id}`, label: `(Gast) ${g.name}` }));
                                                                        const allOptionsA = [...optionsA, ...guestsForDate];
                                                                        const renderOptions = value && !allOptionsA.some(o => o.value === value)
                                                                            ? [{ value, label: findPersonLabelByValue(value) }, ...allOptionsA] : allOptionsA;
                                                                        return (
                                                                            <select className={styles.select} value={value}
                                                                                disabled={!canWrite || isBusy}
                                                                                onChange={e => { const v = e.target.value; if (v === '') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForSlot(slotId); } else { handleAssign(d.date, d.dayOfYear, v, slotId); } }}
                                                                                onKeyDown={e => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForSlot(slotId); } }}>
                                                                                <option value=""></option>
                                                                                {renderSlotOptionList(slotId, renderOptions)}
                                                                            </select>
                                                                        );
                                                                    })()}
                                                                    {showNacht && (() => {
                                                                        const slotId = `rtw${rIdx + 1}_nacht_3`;
                                                                        const value = getAssignedValue(slotId);
                                                                        const optionsA = azubis
                                                                            .filter(a => allowedByAuswertung(getDutyCodeFor(`a_${a.id}`), 'nacht'))
                                                                            .map(a => ({ value: `a:${a.id}`, label: `${a.name}` }));
                                                                        const guestsForDate = guests.filter(g => isGuestActiveOnDate(g, d.date)).map(g => ({ value: `g:${g.id}`, label: `(Gast) ${g.name}` }));
                                                                        const allOptionsA = [...optionsA, ...guestsForDate];
                                                                        const renderOptions = value && !allOptionsA.some(o => o.value === value)
                                                                            ? [{ value, label: findPersonLabelByValue(value) }, ...allOptionsA] : allOptionsA;
                                                                        return (
                                                                            <select className={styles.select} value={value}
                                                                                disabled={!canWrite || isBusy}
                                                                                onChange={e => handleAssign(d.date, d.dayOfYear, e.target.value, slotId)}
                                                                                onKeyDown={e => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); clearAssignedForSlot(slotId); } }}>
                                                                                <option value=""></option>
                                                                                {renderSlotOptionList(slotId, renderOptions)}
                                                                            </select>
                                                                        );
                                                                    })()}
                                                                </div>
                                                            );
                                                        };

                                                        const renderNefCard = (v: typeof nefVehicles[0], nefIdx: number) => {
                                                            const isReserve = v.category === 'reserve';
                                                            const dayStatus = isVehicleActiveOnDate(
                                                                d.date,
                                                                nefVehiclePeriods[v.id] || [],
                                                                (vehicleSpecialDays || []).filter((s: any) => (s.vehicleType || 'nef') === 'nef' && Number(s.vehicleId) === Number(v.id)),
                                                                isReserve
                                                            );
                                                            if (!dayStatus.active) return null;
                                                            const nefLabel = dayStatus.shiftMode === 'tag' ? 'Tag' : (dayStatus.shiftMode === 'nacht' ? 'Nacht' : (v.occupancy_mode === 'tag' ? 'Tag' : '24h'));
                                                            return (
                                                                <div key={`nef_${nefIdx}`} className={styles.nefTable}>
                                                                    {isReserve && (
                                                                        <>
                                                                            <div></div>
                                                                            <div style={{ fontSize: 11, color: '#b91c1c', fontWeight: 600, textAlign: 'center' }}>{nefLabel}</div>
                                                                        </>
                                                                    )}
                                                                    <div className={styles.rowLabel}>FzF</div>
                                                                    {(() => {
                                                                        const slotId = `nef${nefIdx + 1}_assist`;
                                                                        const value = (() => {
                                                                            let v = getAssignedValue(slotId);
                                                                            if (!v && nefIdx === 0) v = getAssignedValue('nef_assist');
                                                                            return v;
                                                                        })();
                                                                        const optionsP = personnel
                                                                            .filter(p => {
                                                                                if (!p.nef) return false;
                                                                                const dutyCode = getDutyCodeFor(`p_${p.id}`);
                                                                                const evalMode = auswertungByType[dutyCode];
                                                                                if (!dutyCode || dutyCode.trim() === '') return false;
                                                                                if (!evalMode || evalMode === 'off' || evalMode === 'itw') return false;
                                                                                if (!isEligibleOnDate(p, d.date)) return false;
                                                                                return true;
                                                                            })
                                                                            .map(p => ({ value: `p:${p.id}`, label: `${p.name}` }));
                                                                        const guestsForDate = guests.filter(g => isGuestActiveOnDate(g, d.date)).map(g => ({ value: `g:${g.id}`, label: `(Gast) ${g.name}` }));
                                                                        const allOptionsP = [...optionsP, ...guestsForDate];
                                                                        const renderOptions = value && !allOptionsP.some(o => o.value === value)
                                                                            ? [{ value, label: findPersonLabelByValue(value) }, ...allOptionsP] : allOptionsP;

                                                                        const isAssigned = highlightedPersonKey && value && value.startsWith('p:') && value === `p:${highlightedPersonKey.replace('p_', '')}`;
                                                                        const highlightStyle = getSlotSelectStyle(value, isAssigned ? { background: '#ffebee', fontWeight: 600 } : undefined);

                                                                        return (
                                                                            <select className={styles.select} value={value}
                                                                                disabled={!canWrite || isBusy}
                                                                                style={highlightStyle}
                                                                                onChange={e => { const v = e.target.value; if (v === '') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForSlot(slotId); if (nefIdx === 0) clearAssignedForSlot('nef_assist'); } else { handleAssign(d.date, d.dayOfYear, v, slotId); } }}
                                                                                onKeyDown={e => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForSlot(slotId); if (nefIdx === 0) clearAssignedForSlot('nef_assist'); } }}>
                                                                                <option value=""></option>
                                                                                {renderSlotOptionList(slotId, renderOptions)}
                                                                            </select>
                                                                        );
                                                                    })()}
                                                                    <div className={styles.rowLabel}>Azubi</div>
                                                                    {(() => {
                                                                        const slotId = `nef${nefIdx + 1}_azubi`;
                                                                        const value = (() => {
                                                                            let v = getAssignedValue(slotId);
                                                                            if (!v && nefIdx === 0) v = getAssignedValue('nef_azubi');
                                                                            return v;
                                                                        })();
                                                                        const optionsA = azubis
                                                                            .filter(a => {
                                                                                const dutyCode = getDutyCodeFor(`a_${a.id}`);
                                                                                const evalMode = auswertungByType[dutyCode];
                                                                                if (!dutyCode || dutyCode.trim() === '') return false;
                                                                                if (!evalMode || evalMode === 'off' || evalMode === 'itw') return false;
                                                                                return true;
                                                                            })
                                                                            .map(a => ({ value: `a:${a.id}`, label: `${a.name}` }));
                                                                        const guestsForDate = guests.filter(g => isGuestActiveOnDate(g, d.date)).map(g => ({ value: `g:${g.id}`, label: `(Gast) ${g.name}` }));
                                                                        const allOptionsA = [...optionsA, ...guestsForDate];
                                                                        const renderOptions = value && !allOptionsA.some(o => o.value === value)
                                                                            ? [{ value, label: findPersonLabelByValue(value) }, ...allOptionsA] : allOptionsA;
                                                                        return (
                                                                            <select className={styles.select} value={value}
                                                                                disabled={!canWrite || isBusy}
                                                                                onChange={e => handleAssign(d.date, d.dayOfYear, e.target.value, slotId)}
                                                                                onKeyDown={e => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForSlot(slotId); if (nefIdx === 0) clearAssignedForSlot('nef_azubi'); } }}>
                                                                                <option value=""></option>
                                                                                {renderSlotOptionList(slotId, renderOptions)}
                                                                            </select>
                                                                        );
                                                                    })()}
                                                                </div>
                                                            );
                                                        };

                                                        const indexedRtw = (rtwVehicles || []).map((v, rIdx) => ({ v, rIdx }));
                                                        const indexedNef = (nefVehicles || []).map((v, nefIdx) => ({ v, nefIdx }));

                                                        return (
                                                            <>
                                                                {/* 1. REGEL-RTWS */}
                                                                {indexedRtw.filter(item => item.v.category !== 'reserve').map(item => renderRtwCard(item.v, item.rIdx))}
                                                                {/* 2. REGEL-NEFS */}
                                                                {indexedNef.filter(item => item.v.category !== 'reserve').map(item => renderNefCard(item.v, item.nefIdx))}
                                                                {/* 3. RESERVE-RTWS (GANZ RECHTS) */}
                                                                {indexedRtw.filter(item => item.v.category === 'reserve').map(item => renderRtwCard(item.v, item.rIdx))}
                                                                {/* 4. RESERVE-NEFS (GANZ RECHTS) */}
                                                                {indexedNef.filter(item => item.v.category === 'reserve').map(item => renderNefCard(item.v, item.nefIdx))}
                                                            </>
                                                        );
                                                    })()}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                                {(() => {
                                    // Kontrollkasten-Berechnungen (Monatsbasis) - jetzt zentralisiert
                                    const {
                                        targetYearMap = {},
                                        effectiveYearSollMap = {},
                                        oldRtwProgressMap = {},
                                        oldRtwTagNightMap = {},
                                        effectiveOldInitialMap = {},
                                        yearCarryoversMap = {},
                                        drivenYearMap = {},
                                        allocTargetsInMonth = {},
                                        perPersonAssignedWeightedInMonth = {},
                                        perPersonNefInMonth = {},
                                        perPersonItwInMonth = {},
                                        perPersonRtwTagNightYear = {},
                                        perPersonRdTagNightYear = {},
                                        dynamicNightQuota = null,
                                        perPersonWeekendInYear = {},
                                        targetCumulativeMap = {},
                                        drivenCumulativeMap = {}
                                    } = sharedTargets || {};

                                    const items = (personnel || []).map(p => {
                                        const key = `p_${p.id}`;
                                        // Anzeige-Ziel aus Hamilton-Allokation
                                        const target = (allocTargetsInMonth[key] ?? 0) || '';
                                        const count = perPersonAssignedWeightedInMonth[key] || 0;
                                        const tn = perPersonRtwTagNightYear[key] || { tag: 0, nacht: 0 };
                                        const nef = perPersonNefInMonth[key] || 0;
                                        const itw = itwEnabled ? (perPersonItwInMonth[key] || 0) : 0;
                                        const baseYearSoll = targetYearMap[key] || 0;
                                        const effectiveYearSoll = effectiveYearSollMap[key] ?? baseYearSoll;
                                        const carryoverObj = yearCarryoversMap[key] || { shifts: 0, tag: 0, nacht: 0, weekend: 0 };
                                        const carryover = typeof carryoverObj === 'object' ? carryoverObj.shifts : (Number(carryoverObj) || 0);
                                        const carryoverTag = typeof carryoverObj === 'object' ? carryoverObj.tag : 0;
                                        const carryoverNacht = typeof carryoverObj === 'object' ? carryoverObj.nacht : 0;
                                        const carryoverWeekend = typeof carryoverObj === 'object' ? carryoverObj.weekend : 0;
                                        const oldRtwProg = oldRtwProgressMap[key];
                                        const oldTn = oldRtwTagNightMap[key] || { tag: 0, nacht: 0 };
                                        const rest = (() => {
                                            const dy = drivenYearMap[key] || 0;
                                            return dy - effectiveYearSoll + carryover;
                                        })();
                                        const teilzeit = Number((p as any).teilzeit ?? 100) || 100;
                                        const hlfb = hlfbMonthlyMap[p.id] ? !!hlfbMonthlyMap[p.id][currentMonth] : ((p as any).hlfbMonthly ? !!(p as any).hlfbMonthly[currentMonth] : (p as any).fahrzeugfuehrerHLFB === 1);
                                        const ue50 = (p as any).ue50Monthly ? !!(p as any).ue50Monthly[currentMonth] : !!ue50MonthlyMap[p.id]?.[currentMonth];
                                        const lpal = (p as any).lpalMonthly ? !!(p as any).lpalMonthly[currentMonth] : !!lpalMonthlyMap[p.id]?.[currentMonth];
                                        const taucher = featureTaucher ? ((p as any).taucherMonthly ? !!(p as any).taucherMonthly[currentMonth] : !!taucherMonthlyMap[p.id]?.[currentMonth]) : false;
                                        const oldRtwShifts = oldRtwProg ? (oldRtwProg.initialTotal < 0 ? oldRtwProg.initialTotal : oldRtwProg.remainingTotal) : (effectiveOldInitialMap[key] ?? 0);
                                        const remainingOldShifts = (featureOldRtwCalc && featureYearCarryover && !ue50 && !lpal) ? oldRtwShifts : 0;
                                        // Kumulative Differenz bis aktuellen Monat inkl. Altschichten-Nachholbedarf
                                        const cumTarget = targetCumulativeMap?.[key] || 0;
                                        const cumDriven = drivenCumulativeMap?.[key] || 0;
                                        const cumDiff = cumTarget - cumDriven - carryover + remainingOldShifts;
                                        const total = tn.tag + tn.nacht + nef + (featureItwCountAsTag ? 0 : itw);
                                        const weekend = perPersonWeekendInYear[key] || 0;

                                        // Prüfe ob für diesen Monat eine Übernahme vorliegt
                                        const hasTransfer = (shiftTransfers || []).some((t: any) => {
                                            if (t.to_person_id !== p.id) return false;
                                            const [ty, tm] = (t.month || '').split('-').map(Number);
                                            return ty === year && tm === (currentMonth + 1);
                                        });

                                        return {
                                            key,
                                            name: p.name,
                                            target,
                                            count,
                                            tag: tn.tag,
                                            nacht: tn.nacht,
                                            rdTag: (perPersonRdTagNightYear[key] || tn).tag,
                                            rdNacht: (perPersonRdTagNightYear[key] || tn).nacht,
                                            nef,
                                            itw,
                                            weekend,
                                            rest,
                                            cumDiff,
                                            teilzeit,
                                            hlfb,
                                            ue50,
                                            lpal,
                                            taucher,
                                            total,
                                            drivenYear: drivenYearMap[key] || 0,
                                            oldRtwShifts,
                                            oldRtwTag: oldTn.tag,
                                            oldRtwNacht: oldTn.nacht,
                                            hasTransfer,
                                            oldRtwProgress: oldRtwProg,
                                            carryover,
                                            carryoverTag,
                                            carryoverNacht,
                                            carryoverWeekend,
                                            effectiveYearSoll,
                                            baseYearSoll
                                        } as any;
                                    });
                                    // Farbliche Hervorhebung: nur Personen mit Monats-Soll > 0 berücksichtigen, Rest (Jahr) auf 100%-Äquivalent normalisieren
                                    const itemsWithIndex = items.map((it, idx) => ({ ...it, idx }));
                                    const eligible = itemsWithIndex.filter(it => !it.ue50 && !it.lpal && !it.isItwExternal && typeof it.rest === 'number' && Number.isFinite(it.rest));
                                    const normRests = eligible.map(it => {
                                        const fte = Math.max(0.01, (it.teilzeit || 100) / 100);
                                        return it.rest / fte;
                                    });
                                    const minNR = normRests.length ? Math.min(...normRests) : 0;
                                    const maxNR = normRests.length ? Math.max(...normRests) : 0;
                                    const mixColor = (t: number) => {
                                        // t in [0,1]: 0 = rot (negativ/noch nicht genug gefahren), 0.5 = gelb (ausgeglichen), 1 = grün (positiv/mehr gefahren als Soll)
                                        const clamp = (x: number) => Math.max(0, Math.min(1, x));
                                        const tt = clamp(t);
                                        const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
                                        if (tt < 0.5) {
                                            // Rot -> Gelb (0 bis 0.5)
                                            const factor = tt * 2;
                                            const r = 239; // ef4444 rot konstant
                                            const g = Math.round(lerp(68, 234, factor)); // ef4444 -> eab308 (gelb)
                                            const b = Math.round(lerp(68, 8, factor));
                                            return { r, g, b };
                                        } else {
                                            // Gelb -> Grün (0.5 bis 1)
                                            const factor = (tt - 0.5) * 2;
                                            const r = Math.round(lerp(234, 34, factor)); // eab308 -> 34c55e (grün)
                                            const g = Math.round(lerp(179, 197, factor));
                                            const b = Math.round(lerp(8, 94, factor));
                                            return { r, g, b };
                                        }
                                    };
                                    // Restliches Jahr: ISO-Daten sammeln (ab aktuellem Monat bis Dezember)
                                    const restYearIsos: string[] = (() => {
                                        const list: string[] = [];
                                        for (let mIdx = currentMonth; mIdx < 12; mIdx++) {
                                            const dim = new Date(year, mIdx + 1, 0).getDate();
                                            for (let d = 1; d <= dim; d++) {
                                                list.push(new Date(Date.UTC(year, mIdx, d)).toISOString().slice(0, 10));
                                            }
                                        }
                                        return list;
                                    })();
                                    // Verbleibende Anwesenheitsschichten (Auswertung != 'off') im restlichen Jahr je Person
                                    const presenceRemainingByPerson: Record<string, number> = (() => {
                                        const map: Record<string, number> = {};
                                        for (const p of (personnel || [])) {
                                            const key = `p_${p.id}`;
                                            let cnt = 0;
                                            const rd = (p as any).rettungsdienstMonthly;
                                            const dept = (p as any).deptActiveMonthly;

                                            for (let mIdx = currentMonth; mIdx < 12; mIdx++) {
                                                if (rd && !rd[mIdx]) continue;
                                                if (dept && !dept[mIdx]) continue;

                                                const dim = new Date(year, mIdx + 1, 0).getDate();
                                                const isUe50InMonth = (p as any).ue50Monthly ? !!(p as any).ue50Monthly[mIdx] : !!ue50MonthlyMap[p.id]?.[mIdx];
                                                for (let d = 1; d <= dim; d++) {
                                                    const iso = new Date(Date.UTC(year, mIdx, d)).toISOString().slice(0, 10);
                                                    if (featureAutoUe50 && p.birthDate && !isUe50InMonth && isTurnedFiftyOnDate(p.birthDate, iso)) {
                                                        continue;
                                                    }
                                                    const cell = (localRoster as any)?.[key]?.[iso] || (roster as any)?.[key]?.[iso];
                                                    const raw = String(cell?.value || '').trim();
                                                    if (raw && (auswertungByType[raw] || 'off') !== 'off') cnt++;
                                                }
                                            }
                                            map[key] = cnt;
                                        }
                                        return map;
                                    })();
                                    // Bereits eingeteilte Schichten im restlichen Jahr (RTW/ITW/NEF) je Person
                                    const assignedRemainingByPerson: Record<string, number> = (() => {
                                        const map: Record<string, number> = {};
                                        for (const p of (personnel || [])) {
                                            const key = `p_${p.id}`;
                                            let sum = 0;
                                            const rd = (p as any).rettungsdienstMonthly;
                                            const dept = (p as any).deptActiveMonthly;

                                            for (let mIdx = currentMonth; mIdx < 12; mIdx++) {
                                                if (rd && !rd[mIdx]) continue;
                                                if (dept && !dept[mIdx]) continue;

                                                const dim = new Date(year, mIdx + 1, 0).getDate();
                                                for (let d = 1; d <= dim; d++) {
                                                    const iso = new Date(Date.UTC(year, mIdx, d)).toISOString().slice(0, 10);
                                                    const cell = (localRoster as any)?.[key]?.[iso] || (roster as any)?.[key]?.[iso];
                                                    const t = String(cell?.type || '');
                                                    if (/^rtw\d+_(tag|nacht)_(1|2)$/.test(t)) sum += 1;
                                                    else if (itwEnabled && /^itw_row_[12]$/.test(t)) sum += 1;
                                                    else if (/^nef(\d+)?_assist$/.test(t)) sum += getNefAssistWeight(t);
                                                }
                                            }
                                            map[key] = sum;
                                        }
                                        return map;
                                    })();

                                    const sidebar = (
                                        <aside className={styles.sidebar}>
                                            <div className={styles.sidebarTitle}>Kontrolle</div>
                                            <div className={styles.sidebarSub}></div>
                                            <Kontrollkasten
                                                items={items}
                                                showOldRtwShifts={featureOldRtwShifts && items.some((it: any) => (it.oldRtwShifts || 0) !== 0 || (it.oldRtwTag || 0) > 0 || (it.oldRtwNacht || 0) > 0 || (it.oldRtwProgress?.initialTotal || 0) !== 0)}
                                                showWeekendShifts={showWeekendShifts}
                                                showItw={itwEnabled}
                                                dynamicNightQuota={dynamicNightQuota}
                                                availablePersonKeys={availablePersonKeys}
                                                highlightedPersonKey={highlightedPersonKey}
                                                setHighlightedPersonKey={setHighlightedPersonKey}
                                                mixColor={mixColor}
                                                minNR={minNR}
                                                maxNR={maxNR}
                                                presenceRemainingByPerson={presenceRemainingByPerson}
                                                assignedRemainingByPerson={assignedRemainingByPerson}
                                                currentMonth={currentMonth}
                                                renderPresenceMeter={(value: number, height: number) => (
                                                    <div style={{ position: 'relative', width: 45, height, background: '#eef2f7', borderRadius: 3 }}>
                                                        <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: '#cbd5e1', zIndex: 1 }} />
                                                        {(() => {
                                                            const diff = value;
                                                            const absVal = Math.abs(diff);
                                                            const maxVal = 5;
                                                            const percentage = Math.min(1, absVal / maxVal);
                                                            const width = percentage * 50;

                                                            if (diff > 0) {
                                                                return (
                                                                    <div style={{
                                                                        position: 'absolute',
                                                                        right: '50%',
                                                                        width: `${width}%`,
                                                                        top: 0,
                                                                        bottom: 0,
                                                                        background: '#ef4444',
                                                                        borderTopLeftRadius: 3,
                                                                        borderBottomLeftRadius: 3
                                                                    }} />
                                                                );
                                                            } else if (diff < 0) {
                                                                return (
                                                                    <div style={{
                                                                        position: 'absolute',
                                                                        left: '50%',
                                                                        width: `${width}%`,
                                                                        top: 0,
                                                                        bottom: 0,
                                                                        background: '#34c759',
                                                                        borderTopRightRadius: 3,
                                                                        borderBottomRightRadius: 3
                                                                    }} />
                                                                );
                                                            }
                                                            return null;
                                                        })()}
                                                    </div>
                                                )}
                                            />
                                        </aside>
                                    );
                                    const target = (typeof document !== 'undefined') ? document.getElementById('einteilung-right-sidebar') : null;
                                    return target ? createPortal(sidebar, target) : sidebar;
                                })()}
                            </>
                        )}

                        {viewMode === 'itw' && itwEnabled && (
                            <>
                                <div className={styles.itwRacks}>
                                    {(() => {
                                        // Baue alle Tage des Monats (ohne Abteilungs-/Schichtfolge-Filter)
                                        const daysInMonth = new Date(year, currentMonth + 1, 0).getDate();
                                        let base = 0;
                                        for (let m = 0; m < currentMonth; ++m) base += new Date(year, m + 1, 0).getDate();
                                        const allMonthDays: { date: string; weekday: string; day: number; dayOfYear: number }[] = [];
                                        for (let d = 1; d <= daysInMonth; ++d) {
                                            const idx = base + (d - 1);
                                            const local = new Date(year, currentMonth, d);
                                            const iso = new Date(Date.UTC(year, currentMonth, d)).toISOString().slice(0, 10);
                                            const weekday = local.toLocaleDateString('de-DE', { weekday: 'short' });
                                            allMonthDays.push({ date: iso, weekday, day: d, dayOfYear: idx });
                                        }
                                        // Tage ermitteln: 1. Aus Musterfolge, 2. Aus tatsächlichen Einträgen (Slot/Auswertung), 3. Manuelle Extras
                                        const assignedItwDates = new Set<string>();

                                        // 1. Musterfolge (Deaktiviert: ITW-Spalten nur anzeigen, wenn tatsächlich Einträge im Dienstplan existieren)
                                        // 1. Musterfolge (Loop-Vorschau für die aktuelle Abteilung)
                                        const myDeptCode = String(department);
                                        for (let i = 1; i <= daysInMonth; i++) {
                                            const iso = new Date(Date.UTC(year, currentMonth, i)).toISOString().slice(0, 10);
                                            if (holidays.has(iso)) continue;

                                            const seqs = [...(itwPatternSeqs || [])]
                                                .sort((a, b) => a.startDate.localeCompare(b.startDate));
                                            if (seqs.length === 0) continue;

                                            let active = seqs[0];
                                            for (const s of seqs) { if (s.startDate <= iso) active = s; else break; }

                                            const start = new Date((active?.startDate || '1970-01-01') + 'T00:00:00Z');
                                            const cur = new Date(iso + 'T00:00:00Z');
                                            const diffDays = Math.floor((cur.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
                                            const pat = active?.pattern || [];
                                            if (pat.length === 0) continue;

                                            const val = pat[((diffDays % pat.length) + pat.length) % pat.length];
                                            const slot = parseItwDay(val);
                                            if (slot.fzf === myDeptCode || slot.maschinist === myDeptCode || val === 'IW') {
                                                assignedItwDates.add(iso);
                                            }
                                        }

                                        // 2. Tatsächliche Einträge
                                        try {
                                            const mergedKeys = Array.from(new Set([...(Object.keys(localRoster || {})), ...(Object.keys(roster || {}))]));
                                            for (const key of mergedKeys) {
                                                const rec = (localRoster as any)?.[key] || (roster as any)?.[key] || {};
                                                for (const iso of Object.keys(rec)) {
                                                    const entry = rec[iso];
                                                    if (!entry) continue;
                                                    const t = String(entry.type || '');
                                                    const raw = String(entry.value || '').trim();
                                                    const isItw = t.startsWith('itw_') || (raw && auswertungByType[raw] === 'itw');
                                                    if (!isItw) continue;
                                                    const dt = new Date(iso + 'T00:00:00Z');
                                                    if (dt.getUTCFullYear() === year && dt.getUTCMonth() === currentMonth) {
                                                        if (!holidays.has(iso)) assignedItwDates.add(iso);
                                                    }
                                                }
                                            }
                                        } catch { }
                                        // Union aus tatsächlichen ITW-Tagen bilden und aufsteigend sortieren
                                        const daysSet = new Map<string, { date: string; weekday: string; day: number; dayOfYear: number }>();
                                        for (const iso of assignedItwDates) {
                                            if (!daysSet.has(iso)) {
                                                const local = new Date(year, currentMonth, Number(iso.slice(8, 10)));
                                                const weekday = local.toLocaleDateString('de-DE', { weekday: 'short' });
                                                daysSet.set(iso, { date: iso, weekday, day: Number(iso.slice(8, 10)), dayOfYear: 0 });
                                            }
                                        }
                                        const allItwDays = Array.from(daysSet.values()).sort((a, b) => a.date.localeCompare(b.date));
                                        const isOnItwDuty = (key: string, date: string) => {
                                            const code = getDutyCodeForDate(key, date);
                                            return !!code && (auswertungByType[code] === 'itw');
                                        };
                                        const renderItwSelect = (date: string, role: 1 | 2 | 3 | 4) => {
                                            const slotId = role === 1 ? 'itw_row_1' : role === 2 ? 'itw_row_2' : role === 3 ? 'itw_row_3' : 'itw_row_4';
                                            const value = getAssignedValueFor(date, slotId);
                                            let options: { value: string, label: string }[] = [];
                                            if (role === 1 || role === 2) {
                                                options = personnel
                                                    .filter(p => {
                                                        const key = `p_${p.id}`;
                                                        // Qualifikation: Rolle 1 benötigt Fahrzeuführer, Rolle 2 allgemeines Personal
                                                        const qualified = (role === 1) ? p.fahrzeugfuehrer : true;
                                                        // Dienstplan: Nur mit ITW-Schichtcode am Tag zulassen
                                                        const onItw = isOnItwDuty(key, date);
                                                        return qualified && onItw;
                                                    })
                                                    .map(p => ({ value: `p:${p.id}`, label: `${p.name}` }));
                                            } else if (role === 3) {
                                                options = azubis
                                                    .filter(a => {
                                                        const code = getDutyCodeForDate(`a_${a.id}`, date);
                                                        if (!code || code.trim() === '') return false;
                                                        const evalMode = auswertungByType[code];
                                                        return !!evalMode && evalMode !== 'off';
                                                    })
                                                    .map(a => ({ value: `a:${a.id}`, label: `${a.name}` }));
                                            } else if (role === 4) {
                                                const isDoctorActiveOnShiftDate = (docId: number) => {
                                                    const periods = doctorPeriods[docId] || [];
                                                    if (periods.length === 0) return true; // Keine Perioden definiert => dauerhaft aktiv
                                                    const dIso = date.slice(0, 10);
                                                    return periods.some(p => {
                                                        const s = String(p.start_date || '').slice(0, 10);
                                                        const e = String(p.end_date || '').slice(0, 10);
                                                        return s <= dIso && e >= dIso;
                                                    });
                                                };

                                                options = (itwDoctors || [])
                                                    .filter(d => {
                                                        const hasQual = d.is_itw === 1 || d.is_itw === true || String(d.is_itw) === '1' || (d.is_itw === undefined && !d.is_nef);
                                                        if (!hasQual) return false;
                                                        return isDoctorActiveOnShiftDate(d.id);
                                                    })
                                                    .map(d => {
                                                        const label = [d.title, d.vorname, d.name].filter(Boolean).join(' ') || d.name;
                                                        return { value: `d:${d.id}`, label };
                                                    });
                                            }
                                            if (value && !options.some(o => o.value === value)) {
                                                const label = findPersonLabelByValue(value);
                                                options = [{ value, label }, ...options];
                                            }

                                            const isAssigned = highlightedPersonKey && value && value.startsWith('p:') && value === `p:${highlightedPersonKey.replace('p_', '')}`;
                                            const highlightStyle = isAssigned ? { background: '#ffebee', fontWeight: 600 } : undefined;

                                            const isExternal = Boolean(
                                                value &&
                                                value.startsWith('p:') &&
                                                !personnel.some(p => p.id === Number(value.split(':')[1]))
                                            );
                                            const isDoctorAssigned = role === 4 && Boolean(value && value.startsWith('d:'));

                                            let extDeptCode = '';
                                            if (isExternal) {
                                                const pid = Number(value.split(':')[1]);
                                                const personObj = allCombinedPersonnel.find(p => p.id === pid);
                                                extDeptCode = personObj?.department ? normalizeDeptCode(personObj.department) : '';
                                            }
                                            const extScheme = isExternal ? getDeptColorScheme(extDeptCode) : null;
                                            const myDeptCode = normalizeDeptCode(departmentName || department);
                                            const myDeptScheme = getDeptColorScheme(myDeptCode);

                                            let appliedStyle: React.CSSProperties | undefined = highlightStyle;
                                            if (!appliedStyle) {
                                                if (isExternal && extScheme) {
                                                    appliedStyle = {
                                                        background: extScheme.selectBg,
                                                        color: extScheme.selectColor,
                                                        borderColor: extScheme.selectBorder.replace('1.5px dashed ', ''),
                                                        borderStyle: 'dashed',
                                                        borderWidth: '1.5px',
                                                        fontStyle: 'italic',
                                                        fontWeight: 600
                                                    };
                                                } else if (isDoctorAssigned) {
                                                    appliedStyle = {
                                                        background: '#faf5ff',
                                                        color: '#7e22ce',
                                                        borderColor: '#e9d5ff',
                                                        fontWeight: 500
                                                    };
                                                } else if (value && (value.startsWith('p:') || value.startsWith('a:'))) {
                                                    appliedStyle = {
                                                        background: myDeptScheme.selectBg,
                                                        color: myDeptScheme.selectColor,
                                                        borderColor: myDeptScheme.badgeBorder,
                                                        borderStyle: 'solid',
                                                        borderWidth: '1px',
                                                        fontWeight: 600
                                                    };
                                                }
                                            }

                                            return (
                                                <select className={styles.select} value={value}
                                                    style={appliedStyle}
                                                    disabled={!canWrite || isBusy}
                                                    title={isExternal ? (extDeptCode ? `Kollege der ${extDeptCode}. Abt. (Vorplanung, nur Info - zählt nicht in RTW-Soll)` : 'Externer Kollege (Vorplanung, nur Info - zählt nicht in RTW-Soll)') : (isDoctorAssigned ? 'ITW-Arzt (nur Info)' : undefined)}
                                                    onChange={e => { const v = e.target.value; if (v === '') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForDate(slotId, date); } else { handleAssign(date, 0, v, slotId); } }}
                                                    onKeyDown={e => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLSelectElement).blur(); clearAssignedForDate(slotId, date); } }}>
                                                    <option value=""></option>
                                                    {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                                </select>
                                            );
                                        };
                                        const racks: typeof days[] = [] as any;
                                        for (let i = 0; i < allItwDays.length; i += 15) racks.push(allItwDays.slice(i, i + 15));
                                        return (
                                            <>
                                                {racks.map((rackDays, rackIdx) => (
                                                    <div key={`itw_rack_${rackIdx}`} className={styles.itwRack}>
                                                {rackDays.map((d2) => {
                                                    const dd = new Date(d2.date + 'T00:00:00Z');
                                                    const label = dd.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });

                                                    // Prüfe ob hervorgehobene Person an diesem ITW-Tag eingeteilt oder verfügbar ist
                                                    let dayHighlightColor: string | undefined = undefined;
                                                    if (selectedAvailDate === d2.date) {
                                                        dayHighlightColor = '#e8f5e9';
                                                    } else if (highlightedPersonKey) {
                                                        const personValue = highlightedPersonKey.startsWith('p_')
                                                            ? `p:${highlightedPersonKey.slice(2)}`
                                                            : highlightedPersonKey.startsWith('a_')
                                                            ? `a:${highlightedPersonKey.slice(2)}`
                                                            : highlightedPersonKey;

                                                        let isAssigned = false;
                                                        // 1. ITW Slots (FzF, Ma, Azubi)
                                                        const itwSlots = ['itw_row_1', 'itw_row_2', 'itw_row_3'];
                                                        for (const slotId of itwSlots) {
                                                            const value = getAssignedValueFor(d2.date, slotId);
                                                            if (value === personValue) {
                                                                isAssigned = true;
                                                                break;
                                                            }
                                                        }

                                                        // 2. RTW Slots prüfen
                                                        if (!isAssigned) {
                                                            for (let rIdx = 0; rIdx < (rtwVehicles || []).length; rIdx++) {
                                                                const slots = [
                                                                    `rtw${rIdx + 1}_tag_1`, `rtw${rIdx + 1}_nacht_1`,
                                                                    `rtw${rIdx + 1}_tag_2`, `rtw${rIdx + 1}_nacht_2`,
                                                                    `rtw${rIdx + 1}_tag_3`, `rtw${rIdx + 1}_nacht_3`
                                                                ];
                                                                for (const slotId of slots) {
                                                                    const value = getAssignedValueFor(d2.date, slotId);
                                                                    if (value === personValue) {
                                                                        isAssigned = true;
                                                                        break;
                                                                    }
                                                                }
                                                                if (isAssigned) break;
                                                            }
                                                        }

                                                        // 3. NEF Slots prüfen
                                                        if (!isAssigned) {
                                                            for (let nIdx = 0; nIdx < (nefVehicles || []).length; nIdx++) {
                                                                const nefSlots = [`nef${nIdx + 1}_assist`, `nef${nIdx + 1}_azubi`];
                                                                for (const slotId of nefSlots) {
                                                                    const value = getAssignedValueFor(d2.date, slotId);
                                                                    if (value === personValue) {
                                                                        isAssigned = true;
                                                                        break;
                                                                    }
                                                                }
                                                                if (isAssigned) break;
                                                            }
                                                        }

                                                        // 4. Roster-Eintrag der Person direkt prüfen
                                                        if (!isAssigned) {
                                                            const personEntry = ((localRoster as any)?.[highlightedPersonKey]?.[d2.date]) || ((roster as any)?.[highlightedPersonKey]?.[d2.date]);
                                                            const assignedType = String(personEntry?.type || '');
                                                            if (assignedType.startsWith('itw_row_') || assignedType.startsWith('rtw') || assignedType.startsWith('nef')) {
                                                                isAssigned = true;
                                                            }
                                                        }

                                                        // Wenn nicht eingeteilt, prüfe ob verfügbar (ITW-Dienst)
                                                        if (!isAssigned) {
                                                            const dutyCode = getDutyCodeForDate(highlightedPersonKey, d2.date);
                                                            if (dutyCode && auswertungByType[dutyCode] === 'itw') {
                                                                dayHighlightColor = '#e8f5e9'; // Grün: verfügbar
                                                            }
                                                        }
                                                    }

                                                    return (
                                                        <div key={`itw_card_${d2.date}`} className={styles.itwCardWrap}>
                                                            {/* Datum (DD.MM) + Wochentag und gelbe Trennlinie über dem ITW-Kasten */}
                                                            <div
                                                                onClick={() => setSelectedAvailDate(selectedAvailDate === d2.date ? null : d2.date)}
                                                                className={styles.itwCardHeader} style={{
                                                                background: dayHighlightColor,
                                                                borderRadius: dayHighlightColor ? 4 : 0,
                                                                paddingLeft: dayHighlightColor ? 6 : undefined,
                                                                paddingRight: dayHighlightColor ? 6 : undefined,
                                                                cursor: 'pointer'
                                                            }}>{label} <small style={{ fontWeight: 400, color: 'var(--muted)' }}>({d2.weekday})</small></div>
                                                            <div className={styles.itwDivider} />
                                                            <div className={styles.itwCard}>
                                                                <div className={styles.itwRow}><div className={styles.itwRoleLabel}>FzF</div>{renderItwSelect(d2.date, 1)}</div>
                                                                <div className={styles.itwRow}><div className={styles.itwRoleLabel}>Ma</div>{renderItwSelect(d2.date, 2)}</div>
                                                                <div className={styles.itwRow}><div className={styles.itwRoleLabel}>Azubi</div>{renderItwSelect(d2.date, 3)}</div>
                                                                <div className={styles.itwRow}><div className={styles.itwRoleLabel}>Arzt</div>{renderItwSelect(d2.date, 4)}</div>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        ))}
                                    </>
                                );
                            })()}
                                </div>
                                {(() => {
                                    // Kontrollkasten-Berechnungen (Monatsbasis) – identisch wie in RTW/NEF-Ansicht (mit Präsenz & HLF‑B Gewichtung)
                                    // Verwende gemeinsame SOLL-Berechnung (ITW-Tab)
                                    const {
                                        targetYearMap = {},
                                        effectiveYearSollMap = {},
                                        oldRtwProgressMap = {},
                                        oldRtwTagNightMap = {},
                                        effectiveOldInitialMap = {},
                                        yearCarryoversMap = {},
                                        drivenYearMap = {},
                                        allocTargetsInMonth = {},
                                        perPersonAssignedWeightedInMonth = {},
                                        perPersonNefInMonth = {},
                                        perPersonItwInMonth = {},
                                        perPersonRtwTagNightYear = {},
                                        perPersonRdTagNightYear = {},
                                        dynamicNightQuota = null,
                                        perPersonWeekendInYear = {},
                                        targetCumulativeMap = {},
                                        drivenCumulativeMap = {}
                                    } = sharedTargets || {};
                                    const items = (personnel || []).map(p => {
                                        const key = `p_${p.id}`;
                                        const target = (allocTargetsInMonth[key] ?? 0) || '';
                                        const count = perPersonAssignedWeightedInMonth[key] || 0;
                                        const tn = perPersonRtwTagNightYear[key] || { tag: 0, nacht: 0 };
                                        const nef = perPersonNefInMonth[key] || 0;
                                        const itw = itwEnabled ? (perPersonItwInMonth[key] || 0) : 0;
                                        const baseYearSoll = targetYearMap[key] || 0;
                                        const effectiveYearSoll = effectiveYearSollMap[key] ?? baseYearSoll;
                                        const carryoverObj = yearCarryoversMap[key] || { shifts: 0, tag: 0, nacht: 0, weekend: 0 };
                                        const carryover = typeof carryoverObj === 'object' ? carryoverObj.shifts : (Number(carryoverObj) || 0);
                                        const carryoverTag = typeof carryoverObj === 'object' ? carryoverObj.tag : 0;
                                        const carryoverNacht = typeof carryoverObj === 'object' ? carryoverObj.nacht : 0;
                                        const carryoverWeekend = typeof carryoverObj === 'object' ? carryoverObj.weekend : 0;
                                        const oldRtwProg = oldRtwProgressMap[key];
                                        const oldTn = oldRtwTagNightMap[key] || { tag: 0, nacht: 0 };
                                        const rest = (() => {
                                            const dy = drivenYearMap[key] || 0;
                                            return dy - effectiveYearSoll + carryover;
                                        })();
                                        const teilzeit = Number((p as any).teilzeit ?? 100) || 100;
                                        const hlfb = hlfbMonthlyMap[p.id] ? !!hlfbMonthlyMap[p.id][currentMonth] : ((p as any).hlfbMonthly ? !!(p as any).hlfbMonthly[currentMonth] : (p as any).fahrzeugfuehrerHLFB === 1);
                                        const ue50 = (p as any).ue50Monthly ? !!(p as any).ue50Monthly[currentMonth] : !!ue50MonthlyMap[p.id]?.[currentMonth];
                                        const lpal = (p as any).lpalMonthly ? !!(p as any).lpalMonthly[currentMonth] : !!lpalMonthlyMap[p.id]?.[currentMonth];
                                        const taucher = featureTaucher ? ((p as any).taucherMonthly ? !!(p as any).taucherMonthly[currentMonth] : !!taucherMonthlyMap[p.id]?.[currentMonth]) : false;
                                        const oldRtwShifts = oldRtwProg ? (oldRtwProg.initialTotal < 0 ? oldRtwProg.initialTotal : oldRtwProg.remainingTotal) : (effectiveOldInitialMap[key] ?? 0);
                                        const remainingOldShifts = (featureOldRtwCalc && featureYearCarryover && !ue50 && !lpal) ? oldRtwShifts : 0;
                                        // Kumulative Differenz bis aktuellen Monat inkl. Altschichten-Nachholbedarf
                                        const cumTarget = targetCumulativeMap?.[key] || 0;
                                        const cumDriven = drivenCumulativeMap?.[key] || 0;
                                        const cumDiff = cumTarget - cumDriven - carryover + remainingOldShifts;
                                        const weekend = perPersonWeekendInYear[key] || 0;
                                        const total = tn.tag + tn.nacht + nef + (featureItwCountAsTag ? 0 : itw);
                                        return {
                                            key,
                                            name: p.name,
                                            target,
                                            count,
                                            tag: tn.tag,
                                            nacht: tn.nacht,
                                            rdTag: (perPersonRdTagNightYear[key] || tn).tag,
                                            rdNacht: (perPersonRdTagNightYear[key] || tn).nacht,
                                            nef,
                                            itw,
                                            weekend,
                                            rest,
                                            cumDiff,
                                            teilzeit,
                                            hlfb,
                                            ue50,
                                            lpal,
                                            taucher,
                                            total,
                                            drivenYear: drivenYearMap[key] || 0,
                                            oldRtwShifts,
                                            oldRtwTag: oldTn.tag,
                                            oldRtwNacht: oldTn.nacht,
                                            oldRtwProgress: oldRtwProg,
                                            carryover,
                                            carryoverTag,
                                            carryoverNacht,
                                            carryoverWeekend,
                                            effectiveYearSoll,
                                            baseYearSoll
                                        } as any;
                                    });
                                    const itemsWithIndex = items.map((it, idx) => ({ ...it, idx }));
                                    const eligible = itemsWithIndex.filter(it => !it.ue50 && !it.lpal && !it.isItwExternal && typeof it.rest === 'number' && Number.isFinite(it.rest));
                                    const normRests = eligible.map(it => {
                                        const fte = Math.max(0.01, (it.teilzeit || 100) / 100);
                                        return it.rest / fte;
                                    });
                                    const minNR = normRests.length ? Math.min(...normRests) : 0;
                                    const maxNR = normRests.length ? Math.max(...normRests) : 0;
                                    const mixColor = (t: number) => {
                                        // t in [0,1]: 0 = rot (negativ/noch nicht genug gefahren), 0.5 = gelb (ausgeglichen), 1 = grün (positiv/mehr gefahren als Soll)
                                        const clamp = (x: number) => Math.max(0, Math.min(1, x));
                                        const tt = clamp(t);
                                        const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
                                        if (tt < 0.5) {
                                            // Rot -> Gelb (0 bis 0.5)
                                            const factor = tt * 2;
                                            const r = 239; // ef4444 rot konstant
                                            const g = Math.round(lerp(68, 234, factor)); // ef4444 -> eab308 (gelb)
                                            const b = Math.round(lerp(68, 8, factor));
                                            return { r, g, b };
                                        } else {
                                            // Gelb -> Grün (0.5 bis 1)
                                            const factor = (tt - 0.5) * 2;
                                            const r = Math.round(lerp(234, 34, factor)); // eab308 -> 34c55e (grün)
                                            const g = Math.round(lerp(179, 197, factor));
                                            const b = Math.round(lerp(8, 94, factor));
                                            return { r, g, b };
                                        }
                                    };
                                    // Restliches Jahr (ab aktuellem Monat) berechnen – Anwesenheit und bereits eingeteilte Schichten
                                    const restYearIsos: string[] = (() => {
                                        const list: string[] = [];
                                        for (let mIdx = currentMonth; mIdx < 12; mIdx++) {
                                            const dim = new Date(year, mIdx + 1, 0).getDate();
                                            for (let d = 1; d <= dim; d++) {
                                                list.push(new Date(Date.UTC(year, mIdx, d)).toISOString().slice(0, 10));
                                            }
                                        }
                                        return list;
                                    })();
                                    const presenceRemainingByPerson: Record<string, number> = (() => {
                                        const map: Record<string, number> = {};
                                        for (const p of (personnel || [])) {
                                            const key = `p_${p.id}`;
                                            let cnt = 0;
                                            const rd = (p as any).rettungsdienstMonthly;
                                            const dept = (p as any).deptActiveMonthly;

                                            for (let mIdx = currentMonth; mIdx < 12; mIdx++) {
                                                if (rd && !rd[mIdx]) continue;
                                                if (dept && !dept[mIdx]) continue;

                                                const dim = new Date(year, mIdx + 1, 0).getDate();
                                                const isUe50InMonth = (p as any).ue50Monthly ? !!(p as any).ue50Monthly[mIdx] : !!ue50MonthlyMap[p.id]?.[mIdx];
                                                for (let d = 1; d <= dim; d++) {
                                                    const iso = new Date(Date.UTC(year, mIdx, d)).toISOString().slice(0, 10);
                                                    if (featureAutoUe50 && p.birthDate && !isUe50InMonth && isTurnedFiftyOnDate(p.birthDate, iso)) {
                                                        continue;
                                                    }
                                                    const cell = (localRoster as any)?.[key]?.[iso] || (roster as any)?.[key]?.[iso];
                                                    const raw = String(cell?.value || '').trim();
                                                    if (raw && (auswertungByType[raw] || 'off') !== 'off') cnt++;
                                                }
                                            }
                                            map[key] = cnt;
                                        }
                                        return map;
                                    })();
                                    const assignedRemainingByPerson: Record<string, number> = (() => {
                                        const map: Record<string, number> = {};
                                        for (const p of (personnel || [])) {
                                            const key = `p_${p.id}`;
                                            let sum = 0;
                                            const rd = (p as any).rettungsdienstMonthly;
                                            const dept = (p as any).deptActiveMonthly;

                                            for (let mIdx = currentMonth; mIdx < 12; mIdx++) {
                                                if (rd && !rd[mIdx]) continue;
                                                if (dept && !dept[mIdx]) continue;

                                                const dim = new Date(year, mIdx + 1, 0).getDate();
                                                for (let d = 1; d <= dim; d++) {
                                                    const iso = new Date(Date.UTC(year, mIdx, d)).toISOString().slice(0, 10);
                                                    const cell = (localRoster as any)?.[key]?.[iso] || (roster as any)?.[key]?.[iso];
                                                    const t = String(cell?.type || '');
                                                    if (/^rtw\d+_(tag|nacht)_(1|2)$/.test(t)) sum += 1;
                                                    else if (itwEnabled && /^itw_row_[12]$/.test(t)) sum += 1;
                                                    else if (/^nef(\d+)?_assist$/.test(t)) sum += getNefAssistWeight(t);
                                                }
                                            }
                                            map[key] = sum;
                                        }
                                        return map;
                                    })();
                                    const sidebar = (
                                        <aside className={styles.sidebar}>
                                            <div className={styles.sidebarTitle}>Kontrolle</div>
                                            <div className={styles.sidebarSub}></div>
                                            <Kontrollkasten
                                                items={items}
                                                showOldRtwShifts={featureOldRtwShifts && items.some((it: any) => (it.oldRtwShifts || 0) !== 0 || (it.oldRtwTag || 0) > 0 || (it.oldRtwNacht || 0) > 0 || (it.oldRtwProgress?.initialTotal || 0) !== 0)}
                                                showItw={itwEnabled}
                                                dynamicNightQuota={dynamicNightQuota}
                                                highlightedPersonKey={highlightedPersonKey}
                                                setHighlightedPersonKey={setHighlightedPersonKey}
                                                mixColor={mixColor}
                                                minNR={minNR}
                                                maxNR={maxNR}
                                                presenceRemainingByPerson={presenceRemainingByPerson}
                                                assignedRemainingByPerson={assignedRemainingByPerson}
                                                currentMonth={currentMonth}
                                                renderPresenceMeter={(value: number, height: number) => (
                                                    <div style={{ position: 'relative', width: 45, height, background: '#eef2f7', borderRadius: 3 }}>
                                                        <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: '#cbd5e1', zIndex: 1 }} />
                                                        {(() => {
                                                            const diff = value;
                                                            const absVal = Math.abs(diff);
                                                            const maxVal = 5;
                                                            const percentage = Math.min(1, absVal / maxVal);
                                                            const width = percentage * 50;

                                                            if (diff > 0) {
                                                                return (
                                                                    <div style={{
                                                                        position: 'absolute',
                                                                        right: '50%',
                                                                        width: `${width}%`,
                                                                        top: 0,
                                                                        bottom: 0,
                                                                        background: '#ef4444',
                                                                        borderTopLeftRadius: 3,
                                                                        borderBottomLeftRadius: 3
                                                                    }} />
                                                                );
                                                            } else if (diff < 0) {
                                                                return (
                                                                    <div style={{
                                                                        position: 'absolute',
                                                                        left: '50%',
                                                                        width: `${width}%`,
                                                                        top: 0,
                                                                        bottom: 0,
                                                                        background: '#34c759',
                                                                        borderTopRightRadius: 3,
                                                                        borderBottomRightRadius: 3
                                                                    }} />
                                                                );
                                                            }
                                                            return null;
                                                        })()}
                                                    </div>
                                                )}
                                            />
                                        </aside>
                                    );
                                    const target = (typeof document !== 'undefined') ? document.getElementById('einteilung-right-sidebar') : null;
                                    return target ? createPortal(sidebar, target) : sidebar;
                                })()}
                            </>
                        )}
                    </div>
                )}
            </div>
            {/* Ende Content-Bereich mit padding-top */}

            {/* Kommentar-Modal */}
            {activeCommentsData && (
                <div style={{
                    position: 'fixed',
                    top: 0, left: 0, right: 0, bottom: 0,
                    backgroundColor: 'rgba(0,0,0,0.5)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 9999
                }} onClick={() => { setActiveCommentsData(null); }}>
                    <div style={{
                        background: 'var(--bg)',
                        color: 'var(--fg)',
                        padding: '20px',
                        borderRadius: '8px',
                        minWidth: '300px',
                        maxWidth: '500px',
                        boxShadow: '0 4px 6px rgba(0,0,0,0.3)'
                    }} onClick={e => e.stopPropagation()}>
                        <h3 style={{ marginTop: 0, marginBottom: '15px' }}>Kommentare ({activeCommentsData.dateStr})</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '45vh', overflowY: 'auto' }}>
                            {activeCommentsData.comments.length === 0 && (
                                <div style={{ padding: '10px', color: 'var(--muted)' }}>Keine Kommentare vorhanden.</div>
                            )}
                            {activeCommentsData.comments.map((comment, idx) => (
                                <div key={idx} style={{
                                    padding: '10px',
                                    background: idx % 2 === 1 ? 'var(--hover, #f3f4f6)' : 'transparent',
                                    borderRadius: '6px',
                                    whiteSpace: 'pre-wrap'
                                }}>
                                    {comment}
                                </div>
                            ))}
                        </div>
                        <div style={{ marginTop: '20px', textAlign: 'right' }}>
                            <button onClick={() => { setActiveCommentsData(null); }} style={{
                                padding: '8px 16px',
                                background: '#dc3545',
                                color: 'white',
                                border: 'none',
                                borderRadius: '4px',
                                cursor: 'pointer'
                            }}>Schließen</button>
                        </div>
                    </div>
                </div>
            )}

            <AzubiAutoAssignDialog
                isOpen={azubiAutoState !== null}
                onClose={() => setAzubiAutoState(null)}
                onConfirm={handleConfirmAutoAssign}
                summaries={azubiAutoState || []}
            />
            {isItwAutoAssignOpen && (
                <ItwAutoAssignDialog
                    isOpen={isItwAutoAssignOpen}
                    onClose={() => setIsItwAutoAssignOpen(false)}
                    onConfirm={handleApplyItwAutoAssign}
                    monthName={months[currentMonth]}
                    year={year}
                    departmentName={departmentName}
                    departmentId={department}
                    initialPlans={itwAutoPlans}
                    crossDeptPersonnel={allCombinedPersonnel}
                    itwDoctors={itwDoctors}
                />
            )}
            {showGuestModal && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <div style={{ background: '#fff', padding: 24, borderRadius: 8, width: 400 }}>
                        <h3 style={{ marginTop: 0 }}>Gast hinzufügen</h3>
                        <label style={{ display: 'block', marginBottom: 12 }}>
                            Startdatum:
                            <input type="date" value={newGuestDate} onChange={e => setNewGuestDate(e.target.value)} style={{ width: '100%', padding: 8, marginTop: 4, boxSizing: 'border-box' }} />
                        </label>
                        <label style={{ display: 'block', marginBottom: 12 }}>
                            Enddatum (optional für Zeitraum):
                            <input type="date" value={newGuestEndDate} onChange={e => setNewGuestEndDate(e.target.value)} style={{ width: '100%', padding: 8, marginTop: 4, boxSizing: 'border-box' }} />
                        </label>
                        <label style={{ display: 'block', marginBottom: 12 }}>
                            Name:
                            <input type="text" value={newGuestName} onChange={e => setNewGuestName(e.target.value)} style={{ width: '100%', padding: 8, marginTop: 4, boxSizing: 'border-box' }} />
                        </label>
                        <label style={{ display: 'block', marginBottom: 12 }}>
                            Bemerkung:
                            <input type="text" value={newGuestRemark} onChange={e => setNewGuestRemark(e.target.value)} style={{ width: '100%', padding: 8, marginTop: 4, boxSizing: 'border-box' }} />
                        </label>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
                            <button onClick={() => setShowGuestModal(false)} style={{ padding: '8px 16px', borderRadius: 4, border: '1px solid #ccc', background: '#fff', cursor: 'pointer' }}>Abbrechen</button>
                            <button onClick={async () => {
                                if (!newGuestDate || !newGuestName) { alert('Bitte Datum und Name eingeben'); return; }
                                try {
                                    if (!(window as any).api.addGuest) {
                                        throw new Error("api.addGuest ist nicht definiert. Bitte starte die App komplett neu (nicht nur Reload), da preload.ts aktualisiert wurde.");
                                    }
                                    await (window as any).api.addGuest({ date: newGuestDate, endDate: newGuestEndDate, name: newGuestName, remark: newGuestRemark, department: departmentName || '1. Abteilung' });
                                    setShowGuestModal(false);
                                } catch (err: any) {
                                    alert('Fehler beim Speichern: ' + (err.message || err.toString()));
                                }
                            }} style={{ padding: '8px 16px', borderRadius: 4, border: 'none', background: '#007bff', color: '#fff', cursor: 'pointer' }}>Speichern</button>
                        </div>
                    </div>
                </div>
            )}
            {showWhoIsNextSelector && (() => {
                const effectiveDate = selectedWhoIsNextDate || (days.length > 0 ? days[0].date : '');
                const targetDay = days.find(d => d.date === effectiveDate) || days[0];

                const isNefSelected = selectedWhoIsNextVehicleKey.startsWith('nef_');
                const vehIdx = Number(selectedWhoIsNextVehicleKey.split('_')[1]) || 0;

                let v: any;
                let vehicleName: string;
                let slotId: string;
                let currentVal = '';
                let nefShiftMode: 'tag' | 'nacht' | '24h' | undefined = undefined;

                if (isNefSelected) {
                    v = nefVehicles[vehIdx] || nefVehicles[0];
                    vehicleName = v ? (v.name || nefName || `NEF ${vehIdx + 1}`) : 'NEF 1';
                    slotId = `nef${vehIdx + 1}_assist`;
                    currentVal = effectiveDate ? getAssignedValueFor(effectiveDate, slotId) : '';
                    if (!currentVal && vehIdx === 0 && effectiveDate) {
                        currentVal = getAssignedValueFor(effectiveDate, 'nef_assist');
                    }
                    const isReserve = v?.category === 'reserve';
                    const dayStatus = v ? isVehicleActiveOnDate(
                        effectiveDate,
                        nefVehiclePeriods[v.id] || [],
                        (vehicleSpecialDays || []).filter((s: any) => (s.vehicleType || 'nef') === 'nef' && Number(s.vehicleId) === Number(v.id)),
                        isReserve
                    ) : { active: true, shiftMode: '24h' };
                    nefShiftMode = dayStatus.shiftMode === 'tag' ? 'tag' : (dayStatus.shiftMode === 'nacht' ? 'nacht' : (v?.occupancy_mode === 'tag' ? 'tag' : '24h'));
                } else {
                    v = rtwVehicles[vehIdx] || rtwVehicles[0];
                    vehicleName = v ? (v.name || rtwNames[vehIdx] || `RTW ${vehIdx + 1}`) : 'RTW 1';
                    slotId = `rtw${vehIdx + 1}_${selectedWhoIsNextSlotType}`;
                    currentVal = effectiveDate ? getAssignedValueFor(effectiveDate, slotId) : '';
                }
                const currentName = currentVal ? findPersonLabelByValue(currentVal) : '';

                return (
                    <div style={{ position: 'fixed', inset: 0, zIndex: 9998, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
                        <div style={{ background: '#fff', padding: 24, borderRadius: 12, width: 440, maxWidth: '95vw', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, borderBottom: '1px solid #e2e8f0', paddingBottom: 12 }}>
                                <span style={{ fontSize: 22 }}>🔍</span>
                                <div>
                                    <h3 style={{ margin: 0, fontSize: 17, color: '#1e293b' }}>Wer ist dran? – Schicht wählen</h3>
                                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>Intelligente Nachrücker-Suche bei RTW- &amp; NEF-Ausfall</div>
                                </div>
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600, color: '#334155' }}>
                                    Datum:
                                    <select
                                        value={effectiveDate}
                                        onChange={e => setSelectedWhoIsNextDate(e.target.value)}
                                        style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13, fontWeight: 'normal' }}
                                    >
                                        {days.map(d => (
                                            <option key={d.date} value={d.date}>
                                                {d.day}. {d.weekday} ({d.date})
                                            </option>
                                        ))}
                                    </select>
                                </label>

                                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600, color: '#334155' }}>
                                    Fahrzeug:
                                    <select
                                        value={selectedWhoIsNextVehicleKey}
                                        onChange={e => {
                                            const newKey = e.target.value;
                                            setSelectedWhoIsNextVehicleKey(newKey);
                                            if (newKey.startsWith('nef_')) {
                                                setSelectedWhoIsNextSlotType('assist');
                                            } else if (selectedWhoIsNextSlotType === 'assist') {
                                                setSelectedWhoIsNextSlotType('tag_1');
                                            }
                                        }}
                                        style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13, fontWeight: 'normal' }}
                                    >
                                        <optgroup label="Rettungswagen (RTW)">
                                            {rtwVehicles.map((veh, idx) => (
                                                <option key={`rtw_${idx}`} value={`rtw_${idx}`}>
                                                    {veh.name || rtwNames[idx] || `RTW ${idx + 1}`}
                                                </option>
                                            ))}
                                        </optgroup>
                                        {nefVehicles.length > 0 && (
                                            <optgroup label="Notarzteinsatzfahrzeug (NEF)">
                                                {nefVehicles.map((veh, idx) => (
                                                    <option key={`nef_${idx}`} value={`nef_${idx}`}>
                                                        {veh.name || nefName || `NEF ${idx + 1}`}
                                                    </option>
                                                ))}
                                            </optgroup>
                                        )}
                                    </select>
                                </label>

                                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600, color: '#334155' }}>
                                    Position / Schichtart:
                                    <select
                                        value={selectedWhoIsNextSlotType}
                                        onChange={e => setSelectedWhoIsNextSlotType(e.target.value)}
                                        disabled={isNefSelected}
                                        style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13, fontWeight: 'normal', background: isNefSelected ? '#f1f5f9' : '#fff' }}
                                    >
                                        {isNefSelected ? (
                                            <option value="assist">
                                                Fahrzeugführer / NotSan (NEF – {nefShiftMode === 'tag' ? 'Tagdienst 07:00–19:00' : (nefShiftMode === 'nacht' ? 'Nachtdienst 19:00–07:00' : '24h Dienst')})
                                            </option>
                                        ) : (
                                            <>
                                                <option value="tag_1">Fahrzeugführer Tag (07:00 – 19:00 Uhr)</option>
                                                <option value="nacht_1">Fahrzeugführer Nacht (19:00 – 07:00 Uhr)</option>
                                                <option value="tag_2">Maschinist Tag (07:00 – 19:00 Uhr)</option>
                                                <option value="nacht_2">Maschinist Nacht (19:00 – 07:00 Uhr)</option>
                                            </>
                                        )}
                                    </select>
                                </label>

                                <div style={{ background: '#f8fafc', padding: 10, borderRadius: 6, border: '1px solid #e2e8f0', fontSize: 13 }}>
                                    <span style={{ color: '#64748b' }}>Aktuell eingeteilt: </span>
                                    <strong style={{ color: currentName ? '#b91c1c' : '#16a34a' }}>
                                        {currentName ? `${currentName} (wird direkt umbesetzt)` : 'Frei / Unbesetzt'}
                                    </strong>
                                </div>
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
                                <button
                                    type="button"
                                    onClick={() => setShowWhoIsNextSelector(false)}
                                    style={{ padding: '8px 16px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', color: '#475569', cursor: 'pointer', fontSize: 13 }}
                                >
                                    Abbrechen
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowWhoIsNextSelector(false);
                                        if (targetDay) {
                                            handleOpenWhoIsNext(slotId, targetDay.date, targetDay.dayOfYear, vehicleName, currentVal, nefShiftMode);
                                        }
                                    }}
                                    style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#2563eb', color: '#fff', cursor: 'pointer', fontWeight: 600, fontSize: 13 }}
                                >
                                    Nachrücker suchen 🔍
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })()}
            {whoIsNextResult && (
                <WhoIsNextModal
                    result={whoIsNextResult}
                    currentAssignedName={whoIsNextCurrentName}
                    onAssign={handleConfirmWhoIsNext}
                    onClose={() => {
                        setWhoIsNextResult(null);
                        setWhoIsNextDayOfYear(null);
                        setWhoIsNextCurrentName(undefined);
                    }}
                />
            )}
        </div>
    );
};

export default MonthTabs;