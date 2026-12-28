/// <reference path="../types/cssmodule.d.ts" />
import React, { useState, useEffect, useMemo, useRef } from 'react';
import ImportYearTable from './ImportYearTable';
import SettingsImportExport from './SettingsImportExport';
import { BUILD_INFO } from '../buildInfo';
import appVersionInfo from '../../version.json';
import { AuditLogViewer } from './AuditLogViewer';
import { YearCarryoverModal } from './YearCarryoverModal';
import './SettingsMenuTables.css';
import styles from './PersonnelOverview.module.css';
import {
  ItwDaySlot,
  parseItwDay,
  parseItwPatternString,
  serializeItwDaySlots,
  getDefault3WeekRotation,
  getDeptBadgeStyle,
  normalizeDeptCode,
  deptCodeToLabel
} from '../utils/itwPatternUtils';

interface SettingsMenuProps {
  onClose: () => void;
  setFooterActions?: (actions: React.ReactNode) => void;
  departmentName?: string;
  activeCategoryProp?: 'general' | 'roster' | 'features' | 'itw' | 'qualifications' | 'roles' | 'audit';
  onCategoryChange?: (category: 'general' | 'roster' | 'features' | 'itw' | 'qualifications' | 'roles' | 'audit') => void;
}

const getOffsetDateInfo = (startDateStr: string, offsetDays: number): { dateStr: string; weekdayStr: string; isWeekend: boolean } | null => {
  if (!startDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(startDateStr)) return null;
  const [yearStr, monthStr, dayStr] = startDateStr.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10) - 1;
  const day = parseInt(dayStr, 10);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return null;

  const d = new Date(Date.UTC(year, month, day + offsetDays));
  const dayOfWeek = d.getUTCDay();
  const weekdays = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const weekdayStr = weekdays[dayOfWeek];

  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dateStr = `${dd}.${mm}.`;

  return {
    dateStr,
    weekdayStr,
    isWeekend: dayOfWeek === 0 || dayOfWeek === 6
  };
};

const SettingsMenu: React.FC<SettingsMenuProps> = ({ onClose, setFooterActions, departmentName, activeCategoryProp, onCategoryChange }) => {
  const defaultQualificationCategories = ['Fahrzeugführung', 'Notfall', 'Transport', 'Ausbildung', 'Sonstiges'];
  const [rescueStation, setRescueStation] = useState('1');
  const [year, setYear] = useState(new Date().getFullYear());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [displayVersion] = useState<string>(String((appVersionInfo as any)?.version || BUILD_INFO.version));
  const [displayBuild, setDisplayBuild] = useState<number>(BUILD_INFO.build);
  const [shiftTypes, setShiftTypes] = useState<{ id: number, code: string, description: string; _isNew?: boolean }[]>([]);
  const [shiftTypesLoading, setShiftTypesLoading] = useState(true);
  // ShiftTypes: Auswahl + Editiermodus
  const [selectedShiftTypeId, setSelectedShiftTypeId] = useState<number | null>(null);
  const [editingShiftTypes, setEditingShiftTypes] = useState(false);
  const [originalShiftTypes, setOriginalShiftTypes] = useState<{ id: number, code: string, description: string }[] | null>(null);
  // Fahrzeuge wurden in einen separaten Menüpunkt ausgelagert
  // ITW-Option ins Fahrzeuge-Fenster verlagert
  const [departments, setDepartments] = useState<string[]>(['1. Abteilung', '2. Abteilung', '3. Abteilung']);
  const [selectedDepartment, setSelectedDepartment] = useState<string>(departmentName || '1. Abteilung');
  const [auswertungByType, setAuswertungByType] = useState<Record<string, 'off' | 'tag' | 'nacht' | '24h' | 'itw'>>({});
  const [colorByType, setColorByType] = useState<Record<string, string>>({});
  // ITW Schichtfolgen mit Gültig-ab (global)
  const [itwPatternSeqs, setItwPatternSeqs] = useState<{ startDate: string, pattern: ItwDaySlot[] }[]>([]);
  const [editingItwPatterns, setEditingItwPatterns] = useState(false);
  const [originalItwPatterns, setOriginalItwPatterns] = useState<{ startDate: string, pattern: ItwDaySlot[] }[] | null>(null);
  const [selectedItwPatternIndex, setSelectedItwPatternIndex] = useState<number | null>(null);
  // ITW Abteilungs-Rotation (Phasen-Loop)
  const [itwRotationPhases, setItwRotationPhases] = useState<{ fzf1: string; fzf2: string; maschinist: string }[]>([
    { fzf1: '1. Abteilung', fzf2: '2. Abteilung', maschinist: '3. Abteilung' },
    { fzf1: '3. Abteilung', fzf2: '1. Abteilung', maschinist: '2. Abteilung' },
    { fzf1: '2. Abteilung', fzf2: '3. Abteilung', maschinist: '1. Abteilung' },
  ]);
  // ITW Aktuelles Vorplanungsjahr
  const [itwVorplanungYear, setItwVorplanungYear] = useState<number>(2027);
  // Department (1/2/3) Schichtfolgen mit Gültig-ab
  const [deptPatternSeqs, setDeptPatternSeqs] = useState<{ startDate: string, pattern: string[] }[]>([]);
  const [editingDeptPatterns, setEditingDeptPatterns] = useState(false);
  const [originalDeptPatterns, setOriginalDeptPatterns] = useState<{ startDate: string, pattern: string[] }[] | null>(null);
  const [selectedDeptPatternIndex, setSelectedDeptPatternIndex] = useState<number | null>(null);
  // Feiertage des aktuellen Jahres
  const [holidays, setHolidays] = useState<{ date: string, name: string }[]>([]);
  const [editingHolidays, setEditingHolidays] = useState(false);
  const [originalHolidays, setOriginalHolidays] = useState<{ date: string, name: string }[] | null>(null);
  const [selectedHolidayIndex, setSelectedHolidayIndex] = useState<number | null>(null);
  const [holidaysYear, setHolidaysYear] = useState<number>(year);
  // Settings Import/Export UI State
  const [showSettingsImportExport, setShowSettingsImportExport] = useState(false);
  const [rosterImportPath, setRosterImportPath] = useState('');
  // Jahresspezifische Vorplanungsdateien
  const [yearPlannings, setYearPlannings] = useState<{ year: number; filePath: string; department?: string }[]>([]);
  const [editingYearPlannings, setEditingYearPlannings] = useState(false);
  const [originalYearPlannings, setOriginalYearPlannings] = useState<{ year: number; filePath: string; department?: string }[] | null>(null);
  const [selectedYearPlanningIndex, setSelectedYearPlanningIndex] = useState<number | null>(null);
  const [currentImportPath, setCurrentImportPath] = useState<string | null>(null); // Aktueller Import-Pfad für Retry-Logik
  const [showRestore, setShowRestore] = useState<boolean>(false);
  const [backups, setBackups] = useState<Array<{ path: string; year: string; ym: string; timestamp: string; label: string }>>([]);
  const [previewCounts, setPreviewCounts] = useState<Record<string, { personnel: number; azubis: number; dutyRoster: number }>>({});
  const [showImportPreview, setShowImportPreview] = useState<boolean>(false);
  const [importPreviewData, setImportPreviewData] = useState<{ total: number; matched: number; unmatchedNames: string[]; overwrites: number } | null>(null);
  const [nameMappings, setNameMappings] = useState<Record<string, number>>({}); // normalizedLastName -> personId
  const [peopleOptions, setPeopleOptions] = useState<Array<{ id: number; label: string; lastNameKey: string }>>([]);
  const [restoreFilterYear, setRestoreFilterYear] = useState<string>('Alle');
  const [restoreFilterMonth, setRestoreFilterMonth] = useState<string>('Alle'); // 'Alle' | 'ALL' | '01'..'12'
  const [restorePreviewYear, setRestorePreviewYear] = useState<number>(year);
  const [restorePreviewMonth, setRestorePreviewMonth] = useState<string>('Alle');
  // Diagnostics UI
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<any>(null);
  // DB path config UI
  const [dbConfig, setDbConfig] = useState<{ currentPath: string | null, configuredDir: string | null, defaults?: { appDir: string, userDataDir: string } } | null>(null);
  const [dbDirInput, setDbDirInput] = useState<string>('');
  // Qualification Types Management UI
  const [qualificationTypes, setQualificationTypes] = useState<{ id: number; name: string; description?: string; category?: string; active: boolean; sort: number; excludeFromStats?: boolean }[]>([]);
  const [qualificationCategories, setQualificationCategories] = useState<string[]>(defaultQualificationCategories);
  const [editingQualificationTypes, setEditingQualificationTypes] = useState(false);
  const [editingQualificationCategories, setEditingQualificationCategories] = useState(false);
  const [selectedQualificationTypeId, setSelectedQualificationTypeId] = useState<number | null>(null);
  const [newlyAddedQualId, setNewlyAddedQualId] = useState<number | null>(null);
  const [originalQualificationTypes, setOriginalQualificationTypes] = useState<any[] | null>(null);
  const [originalQualificationCategories, setOriginalQualificationCategories] = useState<string[] | null>(null);
  // HLFB Qualifikationszuordnung und Prozentzahl
  const [hlfbQualificationType, setHlfbQualificationType] = useState<string>('FzF HLF B');
  const [hlfbPercentage, setHlfbPercentage] = useState<number>(75);

  // Rollen und Rechte Management
  const [roles, setRoles] = useState<{ id: number; name: string; description?: string; permissions: Record<string, 'none' | 'read' | 'read_all' | 'write' | 'write_all'> }[]>([]);
  const [addedRoleIds, setAddedRoleIds] = useState<number[]>([]);
  // Ü50 Qualifikationszuordnung (keine Soll/Ist-Berechnung, rot im Kontrollfeld)
  const [ue50QualificationType, setUe50QualificationType] = useState<string>('Ü50');
  // LPAL Qualifikationszuordnung (wie Ü50, aber orange im Kontrollfeld)
  const [lpalQualificationType, setLpalQualificationType] = useState<string>('LPAL');
  // Taucher Qualifikationszuordnung (blauer Strich rechts am Namen)
  const [taucherQualificationType, setTaucherQualificationType] = useState<string>('Taucher');
  // Rettungsdienst Qualifikationszuordnung (Grundvoraussetzung)
  const [rettungsdienstQualificationType, setRettungsdienstQualificationType] = useState<string>('Rettungsdienst');
  // Year Import Dialog States
  const [showYearImportShiftTypeDialog, setShowYearImportShiftTypeDialog] = useState(false);
  const [yearImportUnknownShiftTypes, setYearImportUnknownShiftTypes] = useState<string[]>([]);
  const [yearImportPendingYear, setYearImportPendingYear] = useState<number>(0);
  const [showWeekendShifts, setShowWeekendShifts] = useState<boolean>(false);
  const [weekendFridayDay, setWeekendFridayDay] = useState<boolean>(false);
  const [weekendFridayNight, setWeekendFridayNight] = useState<boolean>(false);
  const [weekendSaturdayDay, setWeekendSaturdayDay] = useState<boolean>(true);
  const [weekendSaturdayNight, setWeekendSaturdayNight] = useState<boolean>(true);
  const [weekendSundayDay, setWeekendSundayDay] = useState<boolean>(true);
  const [weekendSundayNight, setWeekendSundayNight] = useState<boolean>(true);
  const [weekendHolidayDay, setWeekendHolidayDay] = useState<boolean>(false);
  const [weekendHolidayNight, setWeekendHolidayNight] = useState<boolean>(false);



  const [showYearImportAzubiDialog, setShowYearImportAzubiDialog] = useState(false);
  const [yearImportUnknownAzubiNames, setYearImportUnknownAzubiNames] = useState<string[]>([]);
  const [showYearImportAzubiPeriodDialog, setShowYearImportAzubiPeriodDialog] = useState(false);
  const [yearImportAzubisWithoutPeriod, setYearImportAzubisWithoutPeriod] = useState<Array<{ azubiId: number; azubiName: string; importDateRange: { start: string; end: string } }>>([]);
  // Feature toggles
  const [featureYearCarryover, setFeatureYearCarryover] = useState(false);
  const [showYearCarryoverModal, setShowYearCarryoverModal] = useState(false);
  const [carryoverTargetYear, setCarryoverTargetYear] = useState<number | null>(null);
  const [availableVorjahre, setAvailableVorjahre] = useState<Set<number>>(new Set());
  const [featureOldRtwShifts, setFeatureOldRtwShifts] = useState(false);
  const [featureOldRtwCalc, setFeatureOldRtwCalc] = useState(false);
  const [oldRtwDefaultYears, setOldRtwDefaultYears] = useState(1);
  const [featureShiftTransfers, setFeatureShiftTransfers] = useState(false);
  const [featureTaucher, setFeatureTaucher] = useState(true);
  const [featureAutoUe50, setFeatureAutoUe50] = useState(true);
  const [itwFeatureEnabled, setItwFeatureEnabled] = useState(false);
  const [featureItwCountAsTag, setFeatureItwCountAsTag] = useState(false);
  const [featureDynamicNightQuota, setFeatureDynamicNightQuota] = useState(false);
  const [featurePrevShiftWarning, setFeaturePrevShiftWarning] = useState(false);
  const [prevShiftWarnNachtTag, setPrevShiftWarnNachtTag] = useState(true);
  const [prevShiftWarnNachtNacht, setPrevShiftWarnNachtNacht] = useState(true);
  const [prevShiftWarnTagTag, setPrevShiftWarnTagTag] = useState(false);
  const [prevShiftWarnTagNacht, setPrevShiftWarnTagNacht] = useState(false);
  // "Wer ist dran?" Feature & Scoring Konfiguration
  const [featureWhoIsNext, setFeatureWhoIsNext] = useState<boolean>(true);
  const [whoIsNextStrictPrevNight, setWhoIsNextStrictPrevNight] = useState<boolean>(true);
  const [whoIsNextWeightBalance, setWhoIsNextWeightBalance] = useState<number>(25);
  const [whoIsNextWeightTypeFit, setWhoIsNextWeightTypeFit] = useState<number>(25);
  const [whoIsNextWeightPrevDuty, setWhoIsNextWeightPrevDuty] = useState<number>(20);
  const [whoIsNextWeightAbstinence, setWhoIsNextWeightAbstinence] = useState<number>(15);
  const [whoIsNextWeightWeekend, setWhoIsNextWeightWeekend] = useState<number>(15);
  const [activeCategory, setActiveCategory] = useState<'general' | 'roster' | 'features' | 'itw' | 'qualifications' | 'roles' | 'audit'>(activeCategoryProp || 'general');

  useEffect(() => {
    if (activeCategoryProp && activeCategoryProp !== activeCategory) {
      setActiveCategory(activeCategoryProp);
    }
  }, [activeCategoryProp]);

  const handleCategorySelect = (cat: 'general' | 'roster' | 'features' | 'itw' | 'qualifications' | 'roles' | 'audit') => {
    setActiveCategory(cat);
    onCategoryChange?.(cat);
  };
  // ITW Vorplanungen
  const [itwPlanningYear, setItwPlanningYear] = useState<number>(new Date().getFullYear());
  // System Info
  const [systemUsername, setSystemUsername] = useState<string>('Lädt...');
  const [initialSaveSnapshot, setInitialSaveSnapshot] = useState<string>('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const bypassNavigationGuardRef = useRef(false);

  const currentSaveSnapshot = useMemo(() => {
    const sortedAuswertung = Object.keys(auswertungByType || {}).sort().reduce((acc, key) => {
      acc[key] = auswertungByType[key];
      return acc;
    }, {} as Record<string, 'off' | 'tag' | 'nacht' | '24h' | 'itw'>);

    const sortedColors = Object.keys(colorByType || {}).sort().reduce((acc, key) => {
      acc[key] = colorByType[key] || '';
      return acc;
    }, {} as Record<string, string>);

    const normalizedItwPatterns = (itwPatternSeqs || [])
      .map(p => ({ startDate: p.startDate, pattern: serializeItwDaySlots(p.pattern || []) }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    const normalizedDeptPatterns = (deptPatternSeqs || [])
      .map(p => ({ startDate: p.startDate, pattern: [...(p.pattern || [])] }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    const normalizedHolidays = (holidays || [])
      .map(h => ({ date: h.date, name: h.name || '' }))
      .sort((a, b) => (a.date + a.name).localeCompare(b.date + b.name));

    const normalizedRoles = (roles || [])
      .map(r => ({
        id: r.id,
        name: r.name || '',
        description: r.description || '',
        permissions: Object.keys(r.permissions || {}).sort().reduce((acc, key) => {
          acc[key] = r.permissions[key];
          return acc;
        }, {} as Record<string, 'none' | 'read' | 'read_all' | 'write' | 'write_all'>)
      }))
      .sort((a, b) => a.id - b.id);

    return JSON.stringify({
      rescueStation,
      year,
      hlfbQualificationType,
      hlfbPercentage,
      ue50QualificationType,
      lpalQualificationType,
      taucherQualificationType,
      rettungsdienstQualificationType,
      showWeekendShifts,
      weekendFridayDay,
      weekendFridayNight,
      weekendSaturdayDay,
      weekendSaturdayNight,
      weekendSundayDay,
      weekendSundayNight,
      weekendHolidayDay,
      weekendHolidayNight,
      featureYearCarryover,
      featureOldRtwShifts,
      featureOldRtwCalc,
      oldRtwDefaultYears,
      featureShiftTransfers,
      featureTaucher,
      featureAutoUe50,
      itwFeatureEnabled,
      featureItwCountAsTag,
      featureDynamicNightQuota,
      featurePrevShiftWarning,
      prevShiftWarnNachtTag,
      prevShiftWarnNachtNacht,
      prevShiftWarnTagTag,
      prevShiftWarnTagNacht,
      featureWhoIsNext,
      whoIsNextStrictPrevNight,
      whoIsNextWeightBalance,
      whoIsNextWeightTypeFit,
      whoIsNextWeightPrevDuty,
      whoIsNextWeightAbstinence,
      whoIsNextWeightWeekend,
      roles: normalizedRoles,
      auswertungByType: sortedAuswertung,
      colorByType: sortedColors,
      itwPatternSeqs: normalizedItwPatterns,
      itwRotationPhases,
      itwVorplanungYear,
      deptPatternSeqs: normalizedDeptPatterns,
      holidays: normalizedHolidays
    });
  }, [
    rescueStation,
    year,
    hlfbQualificationType,
    hlfbPercentage,
    ue50QualificationType,
    lpalQualificationType,
    taucherQualificationType,
    rettungsdienstQualificationType,
    showWeekendShifts,
    weekendFridayDay,
    weekendFridayNight,
    weekendSaturdayDay,
    weekendSaturdayNight,
    weekendSundayDay,
    weekendSundayNight,
    weekendHolidayDay,
    weekendHolidayNight,
    featureYearCarryover,
    featureOldRtwShifts,
    featureOldRtwCalc,
    oldRtwDefaultYears,
    featureShiftTransfers,
    featureTaucher,
    featureAutoUe50,
    itwFeatureEnabled,
    featureItwCountAsTag,
    featureDynamicNightQuota,
    featurePrevShiftWarning,
    prevShiftWarnNachtTag,
    prevShiftWarnNachtNacht,
    prevShiftWarnTagTag,
    prevShiftWarnTagNacht,
    featureWhoIsNext,
    whoIsNextStrictPrevNight,
    whoIsNextWeightBalance,
    whoIsNextWeightTypeFit,
    whoIsNextWeightPrevDuty,
    whoIsNextWeightAbstinence,
    whoIsNextWeightWeekend,
    roles,
    auswertungByType,
    colorByType,
    itwPatternSeqs,
    itwRotationPhases,
    itwVorplanungYear,
    deptPatternSeqs,
    holidays,
    selectedDepartment
  ]);

  useEffect(() => {
    (async () => {
      const value = await (window as any).api.getSetting('rescueStation');
      if (value) {
        const v = String(value);
        setRescueStation(['1', '2', '3', '4', '5'].includes(v) ? v : '1');
      }
      // year bleibt auf aktuellem Jahr (für Feiertage-Anzeige)
      const rosterPath = await (window as any).api.getSetting('rosterImportPath');
      if (rosterPath) setRosterImportPath(rosterPath);

      // Benutzername laden
      try {
        const username = await (window as any).api.getSystemUsername();
        setSystemUsername(username || 'Unbekannt');
      } catch (e) {
        // console.error('Fehler beim Laden des Benutzernamens:', e);
        setSystemUsername('Fehler beim Laden');
      }

      // Abteilungen laden, aber mindestens 1./2./3. Abteilung sichtbar halten
      try {
        const apiDepts = await (window as any).api.getUniqueDepartments?.();
        if (apiDepts && Array.isArray(apiDepts)) {
          const defaultDepts = ['1. Abteilung', '2. Abteilung', '3. Abteilung'];
          const merged = [...defaultDepts, ...apiDepts.filter((d: string) => !defaultDepts.includes(d))];
          const finalDepartments = Array.from(new Set(merged));
          setDepartments(finalDepartments);
          setSelectedDepartment(prev => {
            if (finalDepartments.includes(prev)) return prev;
            if (departmentName && finalDepartments.includes(departmentName)) return departmentName;
            return finalDepartments[0] || prev;
          });
        }
      } catch { }

      // Lade jahresspezifische Vorplanungen
      try {
        const plannings = await (window as any).api.getYearPlannings?.();
        if (plannings && Array.isArray(plannings)) {
          setYearPlannings(plannings.map((p: any) => ({ year: Number(p.year), filePath: String(p.filePath), department: p.department })));
        }
      } catch (e) {
        // console.error('Failed to load year plannings:', e);
      }

      const types = await (window as any).api.getShiftTypes();
      setShiftTypes(types);
      // Fahrzeug-UI entfernt
      // ITW-Einstellung wird im Fahrzeuge-Bereich gepflegt
      // load per-shift-type auswertung settings
      const map: Record<string, 'off' | 'tag' | 'nacht' | '24h' | 'itw'> = {};
      const colorMap: Record<string, string> = {};
      for (const t of types) {
        try {
          const v = await (window as any).api.getSetting(`auswertung_${t.code}`);
          map[t.code] = (v || 'off') as any;
        } catch (e) {
          map[t.code] = 'off';
        }
        try {
          const c = await (window as any).api.getSetting(`color_${t.code}`);
          colorMap[t.code] = (typeof c === 'string' && /^#?[0-9a-fA-F]{6}$/.test(c)) ? (c.startsWith('#') ? c : `#${c}`) : '';
        } catch (e) {
          colorMap[t.code] = '';
        }
      }
      setAuswertungByType(map);
      setColorByType(colorMap);
      // Sequenzen laden
      try {
        const seqs = await (window as any).api.getItwPatterns?.();
        if (Array.isArray(seqs) && seqs.length > 0) {
          const parsed = seqs.map((s: any) => ({ 
            startDate: String(s.startDate), 
            pattern: parseItwPatternString(s.pattern)
          }));
          parsed.sort((a, b) => a.startDate.localeCompare(b.startDate));
          setItwPatternSeqs(parsed);
        }
      } catch { }
      // Dept Sequenzen laden
      try {
        const seqs = await (window as any).api.getDeptPatterns?.();
        const normDept = (arr: string[], len = 21) => (arr || []).slice(0, len).concat(Array(len).fill('')).slice(0, len).map(v => (v === '1' || v === '2' || v === '3') ? v : '');
        if (Array.isArray(seqs) && seqs.length > 0) {
          const parsed = seqs.map((s: any) => ({ startDate: String(s.startDate), pattern: normDept(String(s.pattern).split(',').map((x: string) => x.trim()), 21) }));
          parsed.sort((a, b) => a.startDate.localeCompare(b.startDate));
          setDeptPatternSeqs(parsed);
        }
      } catch { }
      // Feiertage laden
      try {
        const list = await (window as any).api.getHolidaysForYear?.(new Date().getFullYear());
        setHolidays((list || []).map((h: any) => ({ date: String(h.date), name: String(h.name || '') })));
      } catch { }

      // Load qualification types
      try {
        const qualTypes = await (window as any).api.getQualificationTypes();
        const normalizedTypes = (qualTypes || []).map((qt: any) => ({
          ...qt,
          category: (qt?.category && String(qt.category).trim()) ? String(qt.category).trim() : 'Sonstiges',
          active: true,
          excludeFromStats: false
        }));
        setQualificationTypes(normalizedTypes);
        const categories = Array.from(new Set([
          ...defaultQualificationCategories,
          ...normalizedTypes.map((qt: any) => String(qt.category || '').trim()).filter(Boolean)
        ]));
        setQualificationCategories(categories);
      } catch (e) {
        // console.error('Failed to load qualification types:', e);
      }

      // Load HLFB qualification type setting
      try {
        const hlfbQual = await (window as any).api.getSetting('hlfb_qualification_type');
        if (hlfbQual) setHlfbQualificationType(String(hlfbQual));
      } catch (e) {
        // console.error('Failed to load HLFB qualification type:', e);
      }

      // Load HLFB percentage setting
      try {
        const hlfbPerc = await (window as any).api.getSetting('hlfb_percentage');
        if (hlfbPerc !== null && hlfbPerc !== undefined && hlfbPerc !== '') {
          const parsed = Number(hlfbPerc);
          if (!isNaN(parsed) && parsed >= 0 && parsed <= 100) {
            setHlfbPercentage(parsed);
          }
        }
      } catch (e) { }

      // Load Ü50 qualification type setting
      try {
        const ue50Qual = await (window as any).api.getSetting('ue50_qualification_type');
        if (ue50Qual) setUe50QualificationType(String(ue50Qual));
      } catch (e) {
        // console.error('Failed to load Ü50 qualification type:', e);
      }

      // Load LPAL qualification type setting
      try {
        const lpalQual = await (window as any).api.getSetting('lpal_qualification_type');
        if (lpalQual) setLpalQualificationType(String(lpalQual));
      } catch (e) {
        // console.error('Failed to load LPAL qualification type:', e);
      }

      // Load Taucher qualification type setting
      try {
        const taucherQual = await (window as any).api.getSetting('taucher_qualification_type');
        if (taucherQual) setTaucherQualificationType(String(taucherQual));
      } catch (e) {
        // console.error('Failed to load Taucher qualification type:', e);
      }

      // Load Rettungsdienst qualification type setting
      try {
        const rdQual = await (window as any).api.getSetting('rettungsdienst_qualification_type');
        if (rdQual) setRettungsdienstQualificationType(String(rdQual));
      } catch (e) {
        // console.error('Failed to load Rettungsdienst qualification type:', e);
      }

      // Wochenend-Settings werden abteilungsabhängig im [selectedDepartment]-Effect geladen

      // Load ITW feature toggle (global) & rotation pattern
      try {
        const val = await (window as any).api.getSetting('itw');
        setItwFeatureEnabled(val === 'true' || val === '1');
      } catch { }
      try {
        const rotVal = await (window as any).api.getSetting('itw_rotation_pattern');
        if (rotVal) {
          const parsed = JSON.parse(rotVal);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setItwRotationPhases(parsed);
          }
        }
      } catch { }
      try {
        const vYear = await (window as any).api.getSetting('itw_vorplanung_year');
        if (vYear && !isNaN(Number(vYear))) {
          setItwVorplanungYear(Number(vYear));
        }
      } catch { }



      setShiftTypesLoading(false);
      setLoading(false);
      try {
        const cfg = await (window as any).api.getDbConfig?.();
        if (cfg?.success) {
          setDbConfig({ currentPath: cfg.currentPath || null, configuredDir: cfg.configuredDir || null, defaults: cfg.defaults });
          setDbDirInput((cfg.configuredDir || cfg.defaults?.appDir || ''));
        }
      } catch { }
    })();
  }, []);    // Fahrzeug-UI entfernt

  useEffect(() => {
    if (!loading && !initialSaveSnapshot) {
      setInitialSaveSnapshot(currentSaveSnapshot);
      setHasUnsavedChanges(false);
    }
  }, [loading, initialSaveSnapshot, currentSaveSnapshot]);

  useEffect(() => {
    if (!initialSaveSnapshot) return;
    setHasUnsavedChanges(currentSaveSnapshot !== initialSaveSnapshot);
  }, [currentSaveSnapshot, initialSaveSnapshot]);

  const handleSave = async () => {
    setSaving(true);
    try {
      // Offene Bearbeitungen im Dienstplan-Tab zentral persistieren
      if (editingShiftTypes || originalShiftTypes) {
        await saveEditingShiftTypes();
      }
      if (editingQualificationTypes || originalQualificationTypes || editingQualificationCategories || originalQualificationCategories) {
        const ok = await saveQualificationTypes(true);
        if (!ok) return;
      }
      try {
        await (window as any).api.saveYearPlannings?.(yearPlannings);
      } catch { }

      await (window as any).api.setSetting('rescueStation', rescueStation);
      // year wird nicht mehr als Setting gespeichert - direkt im Dienstplan/Werte gewählt
      await (window as any).api.setSetting('hlfb_qualification_type', hlfbQualificationType);
      await (window as any).api.setSetting('hlfb_percentage', String(hlfbPercentage));
      await (window as any).api.setSetting('ue50_qualification_type', ue50QualificationType);
      await (window as any).api.setSetting('lpal_qualification_type', lpalQualificationType);
      await (window as any).api.setSetting('taucher_qualification_type', taucherQualificationType);
      await (window as any).api.setSetting('rettungsdienst_qualification_type', rettungsdienstQualificationType);
      // Anzahl RTW/NEF leitet sich aus den Einträgen ab – keine separaten Settings mehr
      // ITW wird im Fahrzeuge-Menü gesetzt
      await (window as any).api.setSetting(`show_weekend_shifts_${selectedDepartment}`, showWeekendShifts ? 'true' : 'false');
      await (window as any).api.setSetting(`weekend_friday_day_${selectedDepartment}`, weekendFridayDay ? 'true' : 'false');
      await (window as any).api.setSetting(`weekend_friday_night_${selectedDepartment}`, weekendFridayNight ? 'true' : 'false');
      await (window as any).api.setSetting(`weekend_saturday_day_${selectedDepartment}`, weekendSaturdayDay ? 'true' : 'false');
      await (window as any).api.setSetting(`weekend_saturday_night_${selectedDepartment}`, weekendSaturdayNight ? 'true' : 'false');
      await (window as any).api.setSetting(`weekend_sunday_day_${selectedDepartment}`, weekendSundayDay ? 'true' : 'false');
      await (window as any).api.setSetting(`weekend_sunday_night_${selectedDepartment}`, weekendSundayNight ? 'true' : 'false');
      await (window as any).api.setSetting(`weekend_holiday_day_${selectedDepartment}`, weekendHolidayDay ? 'true' : 'false');
      await (window as any).api.setSetting(`weekend_holiday_night_${selectedDepartment}`, weekendHolidayNight ? 'true' : 'false');
      // Feature toggles pro Abteilung speichern
      await (window as any).api.setSetting(`feature_year_carryover_${selectedDepartment}`, featureYearCarryover ? 'true' : 'false');
      await (window as any).api.setSetting(`feature_old_rtw_shifts_${selectedDepartment}`, featureOldRtwShifts ? 'true' : 'false');
      await (window as any).api.setSetting(`feature_old_rtw_calc_${selectedDepartment}`, (featureOldRtwCalc && featureYearCarryover) ? 'true' : 'false');
      await (window as any).api.setSetting(`old_rtw_default_years_${selectedDepartment}`, String(Math.max(1, Number(oldRtwDefaultYears) || 1)));
      await (window as any).api.setSetting(`feature_shift_transfers_${selectedDepartment}`, featureShiftTransfers ? 'true' : 'false');
      await (window as any).api.setSetting(`feature_taucher_${selectedDepartment}`, featureTaucher ? 'true' : 'false');
      await (window as any).api.setSetting('feature_taucher', featureTaucher ? 'true' : 'false');
      await (window as any).api.setSetting(`feature_auto_ue50_${selectedDepartment}`, featureAutoUe50 ? 'true' : 'false');
      await (window as any).api.setSetting('feature_auto_ue50', featureAutoUe50 ? 'true' : 'false');
      // "Wer ist dran?" Feature und Scoring pro Abteilung speichern
      await (window as any).api.setSetting(`feature_who_is_next_${selectedDepartment}`, featureWhoIsNext ? 'true' : 'false');
      await (window as any).api.setSetting(`who_is_next_strict_prev_night_${selectedDepartment}`, whoIsNextStrictPrevNight ? 'true' : 'false');
      await (window as any).api.setSetting(`who_is_next_weights_${selectedDepartment}`, JSON.stringify({
        shiftBalance: Number(whoIsNextWeightBalance) || 0,
        shiftTypeFit: Number(whoIsNextWeightTypeFit) || 0,
        previousDuty: Number(whoIsNextWeightPrevDuty) || 0,
        abstinence: Number(whoIsNextWeightAbstinence) || 0,
        weekend: Number(whoIsNextWeightWeekend) || 0
      }));
      // ITW global & abteilungsspezifisch speichern
      await (window as any).api.setSetting(`feature_itw_count_as_tag_${selectedDepartment}`, featureItwCountAsTag ? 'true' : 'false');
      await (window as any).api.setSetting(`feature_dynamic_night_quota_${selectedDepartment}`, featureDynamicNightQuota ? 'true' : 'false');
      await (window as any).api.setSetting(`feature_prev_shift_warning_${selectedDepartment}`, featurePrevShiftWarning ? 'true' : 'false');
      await (window as any).api.setSetting(`prev_shift_warn_nacht_tag_${selectedDepartment}`, prevShiftWarnNachtTag ? 'true' : 'false');
      await (window as any).api.setSetting(`prev_shift_warn_nacht_nacht_${selectedDepartment}`, prevShiftWarnNachtNacht ? 'true' : 'false');
      await (window as any).api.setSetting(`prev_shift_warn_tag_tag_${selectedDepartment}`, prevShiftWarnTagTag ? 'true' : 'false');
      await (window as any).api.setSetting(`prev_shift_warn_tag_nacht_${selectedDepartment}`, prevShiftWarnTagNacht ? 'true' : 'false');
      await (window as any).api.setSetting('itw', itwFeatureEnabled ? 'true' : 'false');
      await (window as any).api.setSetting('itw_rotation_pattern', JSON.stringify(itwRotationPhases));
      await (window as any).api.setSetting('itw_vorplanung_year', String(itwVorplanungYear));
      // Rollen pro Abteilung speichern
      await saveRoles(true);
      setAddedRoleIds([]);
      // save per-shift-type auswertung settings
      for (const code of Object.keys(auswertungByType)) {
        await (window as any).api.setSetting(`auswertung_${code}`, auswertungByType[code]);
      }
      // save per-shift-type color settings
      for (const code of Object.keys(colorByType)) {
        const raw = colorByType[code] || '';
        const v = raw ? (raw.startsWith('#') ? raw : `#${raw}`) : '';
        await (window as any).api.setSetting(`color_${code}`, v);
      }
      // Sequenzen speichern
      try {
        const payload = (itwPatternSeqs || []).map(s => ({ 
          startDate: s.startDate, 
          department: 'global', 
          pattern: serializeItwDaySlots(s.pattern || [])
        }));
        await (window as any).api.setItwPatterns?.(payload);
        window.dispatchEvent(new CustomEvent('itw-patterns-updated'));
      } catch { }
      // Dept Sequenzen speichern
      try {
        const payloadDept = (deptPatternSeqs || []).map(s => ({ startDate: s.startDate, pattern: (s.pattern || []).map(v => (v === '1' || v === '2' || v === '3') ? v : '').join(',') }));
        await (window as any).api.setDeptPatterns?.(payloadDept);
      } catch { }
      // Feiertage speichern (überschreibt Jahr komplett). Danach Liste für Zieljahr neu laden
      try {
        await (window as any).api.setHolidaysForYear?.(year, holidays.map(h => ({ date: h.date, name: h.name })));
        // Nach dem Speichern direkt neu laden, um UI-Sicherheit zu erhöhen
        try {
          const fresh = await (window as any).api.getHolidaysForYear?.(year);
          setHolidays((fresh || []).map((h: any) => ({ date: String(h.date), name: String(h.name || '') })));
        } catch { }
      } catch { }
      window.dispatchEvent(new CustomEvent('settings-updated'));
      setInitialSaveSnapshot(currentSaveSnapshot);
      setHasUnsavedChanges(false);
      setEditingYearPlannings(false);
      setOriginalYearPlannings(null);
      setSelectedYearPlanningIndex(null);
      setEditingDeptPatterns(false);
      setOriginalDeptPatterns(null);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const handleNavigateWithUnsavedCheck = async (event: Event) => {
      const ce = event as CustomEvent;
      const targetView = ce?.detail?.view as string | undefined;
      if (!targetView || targetView === 'einstellungen') return;
      if (bypassNavigationGuardRef.current) return;
      if (!hasUnsavedChanges) return;

      event.preventDefault();
      (event as any).stopImmediatePropagation?.();

      const shouldSave = window.confirm('Sie haben ungespeicherte Änderungen in den Einstellungen. Möchten Sie diese vor dem Verlassen speichern?');
      if (shouldSave) {
        await handleSave();
      }

      bypassNavigationGuardRef.current = true;
      window.dispatchEvent(new CustomEvent('navigate', { detail: { view: targetView } }));
      setTimeout(() => {
        bypassNavigationGuardRef.current = false;
      }, 0);
    };

    window.addEventListener('navigate', handleNavigateWithUnsavedCheck as EventListener, true);
    return () => window.removeEventListener('navigate', handleNavigateWithUnsavedCheck as EventListener, true);
  }, [hasUnsavedChanges, currentSaveSnapshot]);

  useEffect(() => {
    if (!setFooterActions) return;
    setFooterActions(
      <button onClick={handleSave} disabled={saving}>
        {saving ? 'Speichern ...' : 'Speichern'}
      </button>
    );
    return () => setFooterActions(null);
  }, [setFooterActions, handleSave, saving]);

  useEffect(() => {
    if (!itwFeatureEnabled && activeCategory === 'itw') {
      handleCategorySelect('features');
    }
  }, [itwFeatureEnabled, activeCategory]);

  useEffect(() => {
    if (departmentName && departments.includes(departmentName)) {
      setSelectedDepartment(departmentName);
    }
  }, [departmentName, departments]);

  useEffect(() => {
    if (selectedYearPlanningIndex != null) {
      const selected = yearPlannings[selectedYearPlanningIndex];
      if (!selected || (selected.department || '1. Abteilung') !== selectedDepartment) {
        setSelectedYearPlanningIndex(null);
      }
    }
  }, [selectedDepartment, yearPlannings, selectedYearPlanningIndex]);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      const yearsToCheck = yearPlannings
        .filter(yp => (yp.department || '1. Abteilung') === selectedDepartment)
        .map(yp => yp.year - 1);
      const withData = new Set<number>();
      for (const y of yearsToCheck) {
        if (yearPlannings.some(other => other.year === y && (other.department || '1. Abteilung') === selectedDepartment)) {
          withData.add(y);
          continue;
        }
        try {
          const roster = await (window as any).api?.getDutyRoster?.(y, selectedDepartment);
          if (Array.isArray(roster) && roster.length > 0) {
            withData.add(y);
          }
        } catch { }
      }
      if (isMounted) setAvailableVorjahre(withData);
    })();
    return () => { isMounted = false; };
  }, [yearPlannings, selectedDepartment]);

  useEffect(() => {
    if (selectedItwPatternIndex != null && selectedItwPatternIndex >= itwPatternSeqs.length) {
      setSelectedItwPatternIndex(null);
    }
  }, [itwPatternSeqs, selectedItwPatternIndex]);

  // Wenn die Jahreszahl im Settings-Menü geändert wird, die Feiertage dieses Jahres anzeigen
  useEffect(() => {
    (async () => {
      try {
        const list = await (window as any).api.getHolidaysForYear?.(year);
        setHolidays((list || []).map((h: any) => ({ date: String(h.date), name: String(h.name || '') })));
      } catch { }
    })();
  }, [year]);

  // Lade Features und Rollen pro Abteilung wenn sich selectedDepartment ändert
  useEffect(() => {
    (async () => {
      let isCarryoverActive = false;
      try {
        // Feature toggles pro Abteilung laden
        const yearCarryover = await (window as any).api.getSetting(`feature_year_carryover_${selectedDepartment}`);
        isCarryoverActive = yearCarryover === 'true';
        setFeatureYearCarryover(isCarryoverActive);
      } catch { }
      try {
        const oldRtw = await (window as any).api.getSetting(`feature_old_rtw_shifts_${selectedDepartment}`);
        setFeatureOldRtwShifts(oldRtw === 'true');
      } catch { }
      try {
        const oldRtwCalc = await (window as any).api.getSetting(`feature_old_rtw_calc_${selectedDepartment}`);
        setFeatureOldRtwCalc(oldRtwCalc === 'true' && isCarryoverActive);
      } catch { }
      try {
        const defYears = await (window as any).api.getSetting(`old_rtw_default_years_${selectedDepartment}`);
        setOldRtwDefaultYears(Math.max(1, Number(defYears) || 1));
      } catch { }
      try {
        const shiftTransfers = await (window as any).api.getSetting(`feature_shift_transfers_${selectedDepartment}`);
        setFeatureShiftTransfers(shiftTransfers === 'true');
      } catch { }
      try {
        const taucherFeat = await (window as any).api.getSetting(`feature_taucher_${selectedDepartment}`);
        if (taucherFeat !== null && taucherFeat !== undefined) {
          setFeatureTaucher(taucherFeat === 'true' || taucherFeat === true || taucherFeat === '1');
        } else {
          const globT = await (window as any).api.getSetting('feature_taucher');
          setFeatureTaucher(globT === null || globT === undefined ? true : (globT === 'true' || globT === true || globT === '1'));
        }
      } catch { }
      try {
        const getDeptOrGlobal = async (key: string) => {
          const deptVal = await (window as any).api.getSetting(`${key}_${selectedDepartment}`);
          if (deptVal !== null && deptVal !== undefined) return deptVal;
          return await (window as any).api.getSetting(key);
        };
        const sws = await getDeptOrGlobal('show_weekend_shifts');
        setShowWeekendShifts(sws === 'true');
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
        const itwTagFeat = await (window as any).api.getSetting(`feature_itw_count_as_tag_${selectedDepartment}`);
        setFeatureItwCountAsTag(itwTagFeat === 'true' || itwTagFeat === true || itwTagFeat === '1');
        const dynNightFeat = await (window as any).api.getSetting(`feature_dynamic_night_quota_${selectedDepartment}`);
        setFeatureDynamicNightQuota(dynNightFeat === 'true' || dynNightFeat === true || dynNightFeat === '1');
        const prevWarnFeat = await (window as any).api.getSetting(`feature_prev_shift_warning_${selectedDepartment}`);
        setFeaturePrevShiftWarning(prevWarnFeat === 'true' || prevWarnFeat === true || prevWarnFeat === '1');
        const wNT = await (window as any).api.getSetting(`prev_shift_warn_nacht_tag_${selectedDepartment}`);
        setPrevShiftWarnNachtTag(wNT === null || wNT === undefined ? true : (wNT === 'true' || wNT === true || wNT === '1'));
        const wNN = await (window as any).api.getSetting(`prev_shift_warn_nacht_nacht_${selectedDepartment}`);
        setPrevShiftWarnNachtNacht(wNN === null || wNN === undefined ? true : (wNN === 'true' || wNN === true || wNN === '1'));
        const wTT = await (window as any).api.getSetting(`prev_shift_warn_tag_tag_${selectedDepartment}`);
        setPrevShiftWarnTagTag(wTT === 'true' || wTT === true || wTT === '1');
        const wTN = await (window as any).api.getSetting(`prev_shift_warn_tag_nacht_${selectedDepartment}`);
        setPrevShiftWarnTagNacht(wTN === 'true' || wTN === true || wTN === '1');
      } catch { }
      try {
        const autoUe50Feat = await (window as any).api.getSetting(`feature_auto_ue50_${selectedDepartment}`);
        if (autoUe50Feat !== null && autoUe50Feat !== undefined) {
          setFeatureAutoUe50(autoUe50Feat === 'true' || autoUe50Feat === true || autoUe50Feat === '1');
        } else {
          const globUe50 = await (window as any).api.getSetting('feature_auto_ue50');
          setFeatureAutoUe50(globUe50 === null || globUe50 === undefined ? true : (globUe50 === 'true' || globUe50 === true || globUe50 === '1'));
        }
      } catch { }
      try {
        const whoIsNextVal = await (window as any).api.getSetting(`feature_who_is_next_${selectedDepartment}`);
        setFeatureWhoIsNext(whoIsNextVal === null || whoIsNextVal === undefined ? true : (whoIsNextVal === 'true' || whoIsNextVal === true || whoIsNextVal === '1'));
      } catch { }
      try {
        const strictVal = await (window as any).api.getSetting(`who_is_next_strict_prev_night_${selectedDepartment}`);
        setWhoIsNextStrictPrevNight(strictVal === null || strictVal === undefined ? true : (strictVal === 'true' || strictVal === true || strictVal === '1'));
      } catch { }
      try {
        const rawWeights = await (window as any).api.getSetting(`who_is_next_weights_${selectedDepartment}`);
        if (rawWeights) {
          const parsed = typeof rawWeights === 'string' ? JSON.parse(rawWeights) : rawWeights;
          setWhoIsNextWeightBalance(parsed.shiftBalance ?? 25);
          setWhoIsNextWeightTypeFit(parsed.shiftTypeFit ?? 25);
          setWhoIsNextWeightPrevDuty(parsed.previousDuty ?? 20);
          setWhoIsNextWeightAbstinence(parsed.abstinence ?? 15);
          setWhoIsNextWeightWeekend(parsed.weekend ?? 15);
        } else {
          setWhoIsNextWeightBalance(25);
          setWhoIsNextWeightTypeFit(25);
          setWhoIsNextWeightPrevDuty(20);
          setWhoIsNextWeightAbstinence(15);
          setWhoIsNextWeightWeekend(15);
        }
      } catch { }
      try {
        // Rollen aus der neuen roles-Tabelle laden
        const dbRoles = await (window as any).api.getRoles();
        if (Array.isArray(dbRoles) && dbRoles.length > 0) {
          const mappedRoles = dbRoles.map((role: any) => {
            const wertePermission = role.canExportData ? 'read_all' : role.canViewReports ? 'read' : 'none';
            return {
              id: role.id,
              name: role.name || '',
              description: role.description || '',
              permissions: {
                einteilung: (role.canEditRoster ? 'write' : role.canViewRoster ? 'read' : 'none') as 'none' | 'read' | 'write',
                dienstplan: (role.canEditDienstplan ? 'write' : role.canViewDienstplanAll ? 'read_all' : role.canViewDienstplan ? 'read' : 'none') as 'none' | 'read' | 'read_all' | 'write',
                werte: wertePermission as 'none' | 'read' | 'read_all' | 'write',
                personal: (role.canEditPersonnel ? 'write' : 'none') as 'none' | 'write',
                fahrzeuge: (role.canEditVehicles ? 'write' : 'none') as 'none' | 'write',
                einstellungen: (role.canEditSettings ? 'write' : 'none') as 'none' | 'write',
                kommentar_global: (role.canEditGlobalComments ? 'write' : 'none') as 'none' | 'write',
                kommentar_individuell: (role.canEditPersonalComments ? 'write' : 'none') as 'none' | 'write',
                itw: (role.canEditItwAll ? 'write_all' : role.canEditItw ? 'write' : role.canViewItw ? 'read' : 'none') as 'none' | 'read' | 'write' | 'write_all',
                itw_vorplanung: (role.canEditItwVorplanungAll ? 'write_all' : role.canEditItwVorplanung ? 'write' : role.canViewItwVorplanung ? 'read' : (role.canEditItwAll ? 'write_all' : role.canEditItw ? 'write' : role.canViewItw ? 'read' : 'none')) as 'none' | 'read' | 'write' | 'write_all',
                itw_aerzte: (role.canEditItwAerzte ? 'write' : role.canViewItwAerzte ? 'read' : (role.canEditItwAll ? 'write' : 'none')) as 'none' | 'read' | 'write',
                itw_dienstplan: (role.canViewItwDienstplanAll ? 'read_all' : role.canViewItwDienstplan ? 'read' : 'none') as 'none' | 'read' | 'read_all'
              }
            };
          });
          setRoles(mappedRoles);
        } else {
          const rolesData = await (window as any).api.getSetting(`roles_${selectedDepartment}`);
          if (rolesData) {
            const parsedRoles = JSON.parse(rolesData);
            setRoles(Array.isArray(parsedRoles) ? parsedRoles : []);
          } else {
            const rolesDataGlobal = await (window as any).api.getSetting('roles');
            if (rolesDataGlobal) {
              const parsedRoles = JSON.parse(rolesDataGlobal);
              setRoles(Array.isArray(parsedRoles) ? parsedRoles : []);
            } else {
              setRoles([]);
            }
          }
        }
      } catch { 
        setRoles([]);
      }
      // Snapshot zurücksetzen, um Unsaved-Changes-Warnung zu vermeiden
      setInitialSaveSnapshot('');
    })();
  }, [selectedDepartment]);

  // Wenn Vorplanungen geladen/geändert werden und die ausgewählte Jahr/Abteilung-Kombination nicht mehr verfügbar ist,
  // setze sie auf den ersten verfügbaren Eintrag
  const addYearPlanningForDepartment = (dept: string) => {
    if (!editingYearPlannings) {
      setOriginalYearPlannings(JSON.parse(JSON.stringify(yearPlannings)));
      setEditingYearPlannings(true);
    }
    const currentYear = new Date().getFullYear();
    const existingYears = yearPlannings.filter(x => (x.department || '1. Abteilung') === dept).map(yp => yp.year).sort((a, b) => b - a);
    let newYear = (existingYears.length > 0) ? Math.max(...existingYears) + 1 : currentYear;
    while (yearPlannings.some(yp => yp.year === newYear && (yp.department || '1. Abteilung') === dept)) {
      newYear++;
    }
    setYearPlannings([...yearPlannings, { year: newYear, filePath: '', department: dept }]);
  };

  const importYearPlanning = async (planning: { year: number; filePath: string; department?: string }) => {
    if (!planning?.filePath) {
      alert(`Bitte zuerst eine Vorplanungsdatei für Jahr ${planning.year} für ${planning.department || '1. Abteilung'} hinterlegen.`);
      return;
    }

    const importPath = planning.filePath;
    const importYear = planning.year;
    const importDepartment = planning.department || '1. Abteilung';
    setCurrentImportPath(importPath);

    let proceed = true;
    try {
      const prev = await (window as any).api.getDatabaseSummary?.(importYear);
      const prevCount = prev?.success ? prev.counts?.dutyRoster : undefined;
      const detail = `Vorhandene Einträge für ${importYear}: ${prevCount ?? 'n/v'}\n` +
        `Backup wird unter backups/${importYear}/${importYear}-ALL/... erstellt.`;
      const box = await (window as any).api.showMessageBox?.({
        type: 'warning',
        buttons: ['Import starten', 'Abbrechen'],
        defaultId: 0,
        cancelId: 1,
        title: 'Dienstplan überschreiben',
        message: `Achtung: Der Dienstplan für ${importYear} wird vollständig überschrieben. Fortfahren?`,
        detail
      });
      proceed = !box || typeof box.response !== 'number' ? true : (box.response === 0);
    } catch { }
    if (!proceed) return;

    try {
      const backupResult = await (window as any).api.createDatabaseBackup?.({ year: importYear });
      if (!backupResult?.success) console.warn('[SettingsMenu] Backup fehlgeschlagen:', backupResult?.message);
      else console.log('[SettingsMenu] Backup erstellt unter:', backupResult.dir);
    } catch (e) {
      console.warn('[SettingsMenu] Backup Fehler', e);
    }

    try {
      const res = await (window as any).api.importDutyRoster(importPath, importYear, undefined, { department: importDepartment });
      if (res && res.success) {
        try { (window as any).api?.notifyAllUpdated?.(); } catch { }
        window.dispatchEvent(new CustomEvent('duty-roster-updated'));
        window.dispatchEvent(new CustomEvent('settings-updated'));
        window.dispatchEvent(new CustomEvent('personnel-updated'));
        const plannings = await (window as any).api.getYearPlannings?.();
        if (plannings && Array.isArray(plannings)) {
          setYearPlannings(plannings.map((p: any) => ({ year: Number(p.year), filePath: String(p.filePath), department: p.department })));
        }

        alert(`Dienstplan für ${importYear} erfolgreich importiert. Einträge: ${res.importedCount ?? 'n/v'}`);
      } else {
        alert(`Import-Hinweis: ${res?.message || 'Fehler beim Import'}`);
      }
    } catch (e: any) {
      alert(`Fehler beim Import: ${e?.message || String(e)}`);
    }
  };

  // ShiftTypes: Verhalten wie bei Personal/Fahrzeuge (Auswahl, Ändern, Speichern/Abbrechen, Hinzufügen als leere Zeile)
  const startEditingShiftTypes = () => {
    setOriginalShiftTypes(JSON.parse(JSON.stringify(shiftTypes)));
    setEditingShiftTypes(true);
  };
  const cancelEditingShiftTypes = () => {
    if (originalShiftTypes) setShiftTypes(originalShiftTypes);
    setOriginalShiftTypes(null);
    setEditingShiftTypes(false);
  };
  const saveEditingShiftTypes = async () => {
    try {
      // Speichere Änderungen und neue Zeilen
      const orig = originalShiftTypes || [];
      const currentPersisted = shiftTypes.filter(t => !t._isNew).map(t => t.id);
      const deletedIds = orig.map(o => o.id).filter(id => !currentPersisted.includes(id));
      // Map für alte Codes -> auswertung Werte
      const ausMap = { ...(auswertungByType || {}) } as Record<string, 'off' | 'tag' | 'nacht' | '24h' | 'itw'>;
      const colMap = { ...(colorByType || {}) } as Record<string, string>;

      for (const id of deletedIds) {
        try {
          await (window as any).api.deleteShiftType(id);
        } catch { }
      }

      for (const t of shiftTypes) {
        if (t._isNew) {
          if (!t.code.trim() || !t.description.trim()) continue;
          await (window as any).api.addShiftType({ code: t.code, description: t.description });
          const v = ausMap[t.code] || 'off';
          try { await (window as any).api.setSetting(`auswertung_${t.code}`, v); } catch { }
          // persist color for new code (if any)
          try { await (window as any).api.setSetting(`color_${t.code}`, (colMap[t.code] || '')); } catch { }
        } else {
          const prev = orig.find(o => o.id === t.id);
          if (prev && (prev.code !== t.code || prev.description !== t.description)) {
            // bei Code-Änderung Auswertung verschieben
            const oldCode = prev.code;
            const newCode = t.code;
            await (window as any).api.updateShiftType({ id: t.id, code: newCode, description: t.description });
            if (oldCode !== newCode) {
              const val = ausMap[oldCode] || 'off';
              ausMap[newCode] = val;
              ausMap[oldCode] = ausMap[oldCode] ?? 'off';
              try { await (window as any).api.setSetting(`auswertung_${newCode}`, val); } catch { }
              try { await (window as any).api.setSetting(`auswertung_${oldCode}`, ausMap[oldCode]); } catch { }
              // move color setting
              const colVal = colMap[oldCode] || '';
              colMap[newCode] = colVal;
              colMap[oldCode] = colMap[oldCode] ?? '';
              try { await (window as any).api.setSetting(`color_${newCode}`, colVal || ''); } catch { }
              try { await (window as any).api.setSetting(`color_${oldCode}`, colMap[oldCode] || ''); } catch { }
            } else {
              // Code gleich -> akt. Auswertung persistieren
              try { await (window as any).api.setSetting(`auswertung_${newCode}`, ausMap[newCode] || 'off'); } catch { }
              try { await (window as any).api.setSetting(`color_${newCode}`, colMap[newCode] || ''); } catch { }
            }
          } else if (prev) {
            // keine Textänderung, aber ggf. Auswertung aktualisieren
            try { await (window as any).api.setSetting(`auswertung_${t.code}`, ausMap[t.code] || 'off'); } catch { }
            try { await (window as any).api.setSetting(`color_${t.code}`, colMap[t.code] || ''); } catch { }
          }
        }
      }
      // Entferne temporäre Marker und re-lade Liste
      setEditingShiftTypes(false);
      setOriginalShiftTypes(null);
      const fresh = await (window as any).api.getShiftTypes();
      setShiftTypes(fresh);
    } catch (e) {
      // console.warn('[SettingsMenu] saveEditingShiftTypes Fehler', e);
    }
  };
  const addShiftTypeRow = () => {
    if (!originalShiftTypes) {
      setOriginalShiftTypes(JSON.parse(JSON.stringify(shiftTypes)));
    }
    setEditingShiftTypes(true);
    setShiftTypes(prev => [...prev, { id: Math.floor(-Date.now() / 1000), code: '', description: '', _isNew: true }]);
  };
  const deleteSelectedShiftType = async () => {
    if (selectedShiftTypeId == null) return;
    // Nur echte DB-Einträge löschen
    const row = shiftTypes.find(t => t.id === selectedShiftTypeId);
    if (!row) return;
    if (!originalShiftTypes) {
      setOriginalShiftTypes(JSON.parse(JSON.stringify(shiftTypes)));
    }
    setEditingShiftTypes(true);
    setShiftTypes(prev => prev.filter(t => t.id !== row.id));
    setSelectedShiftTypeId(null);
  };

  const saveQualificationTypes = async (suppressSuccessMessage = false): Promise<boolean> => {
    try {
      setLoading(true);

      const cleanedCategories = qualificationCategories
        .map(c => c.trim())
        .filter(Boolean);

      if (cleanedCategories.length === 0) {
        alert('Mindestens eine Kategorie muss vorhanden sein.');
        return false;
      }

      const lowered = cleanedCategories.map(c => c.toLowerCase());
      if (new Set(lowered).size !== lowered.length) {
        alert('Kategorien müssen eindeutig sein.');
        return false;
      }

      // Validierung: Alle Qualifikationen müssen einen Namen haben
      const invalidQualifications = qualificationTypes.filter(qt => !qt.name || qt.name.trim() === '');
      if (invalidQualifications.length > 0) {
        alert('Alle Qualifikationen müssen einen Namen haben. Bitte füllen Sie alle leeren Namen aus.');
        return false;
      }

      const fallbackCategory = cleanedCategories[0];
      const normalizedQualificationTypes = qualificationTypes.map(qt => {
        const trimmedCategory = (qt.category || '').trim();
        return {
          ...qt,
          category: cleanedCategories.includes(trimmedCategory) ? trimmedCategory : fallbackCategory,
          active: true,
          excludeFromStats: false
        };
      });

      // Lösche entfernte Qualifikationen
      const currentIds = normalizedQualificationTypes.map(qt => qt.id);
      const originalIds = originalQualificationTypes?.map(qt => qt.id) || [];
      for (const id of originalIds) {
        if (!currentIds.includes(id)) {
          await (window as any).api.deleteQualificationType(id);
        }
      }

      // Speichere/aktualisiere bestehende Qualifikationen
      for (const qt of normalizedQualificationTypes) {
        const original = originalQualificationTypes?.find(o => o.id === qt.id);
        if (original) {
          // Update bestehende Qualifikation
          await (window as any).api.updateQualificationType(qt.id, qt);
        } else {
          // Neue Qualifikation hinzufügen
          await (window as any).api.addQualificationType(qt);
        }
      }

      setQualificationTypes(normalizedQualificationTypes);
      setQualificationCategories(cleanedCategories);
      if (!suppressSuccessMessage) {
        alert('Qualifikationen gespeichert!');
      }
      setEditingQualificationTypes(false);
      setEditingQualificationCategories(false);
      setSelectedQualificationTypeId(null);
      setOriginalQualificationTypes(null);
      setOriginalQualificationCategories(null);
      return true;
    } catch (err) {
      // console.error('Fehler beim Speichern:', err);
      alert('Fehler beim Speichern: ' + (err as Error).message);
      return false;
    } finally {
      setLoading(false);
    }
  };

  const saveRoles = async (silent = false) => {
    try {
      setLoading(true);

      // Validierung: Alle Rollen müssen einen Namen haben
      const invalidRoles = roles.filter(r => !r.name || r.name.trim() === '');
      if (invalidRoles.length > 0) {
        if (!silent) alert('Alle Rollen müssen einen Namen haben. Bitte füllen Sie alle leeren Namen aus.');
        setLoading(false);
        return;
      }

      const savedRoles = await (window as any).api.saveRoles(roles);
      if (Array.isArray(savedRoles)) {
        setRoles(savedRoles.map((role: any) => {
          const wertePermission = role.canExportData ? 'read_all' : role.canViewReports ? 'read' : 'none';
          return {
            id: role.id,
            name: role.name || '',
            description: role.description || '',
            permissions: {
              einteilung: (role.canEditRoster ? 'write' : role.canViewRoster ? 'read' : 'none') as 'none' | 'read' | 'write',
              dienstplan: (role.canEditDienstplan ? 'write' : role.canViewDienstplanAll ? 'read_all' : role.canViewDienstplan ? 'read' : 'none') as 'none' | 'read' | 'read_all' | 'write',
              werte: wertePermission as 'none' | 'read' | 'read_all' | 'write',
              personal: (role.canEditPersonnel ? 'write' : 'none') as 'none' | 'write',
              fahrzeuge: (role.canEditVehicles ? 'write' : 'none') as 'none' | 'write',
              einstellungen: (role.canEditSettings ? 'write' : 'none') as 'none' | 'write',
              kommentar_global: (role.canEditGlobalComments ? 'write' : 'none') as 'none' | 'write',
              kommentar_individuell: (role.canEditPersonalComments ? 'write' : 'none') as 'none' | 'write',
              itw: (role.canEditItwAll ? 'write_all' : role.canEditItw ? 'write' : role.canViewItw ? 'read' : 'none') as 'none' | 'read' | 'write' | 'write_all',
              itw_vorplanung: (role.canEditItwVorplanungAll ? 'write_all' : role.canEditItwVorplanung ? 'write' : role.canViewItwVorplanung ? 'read' : (role.canEditItwAll ? 'write_all' : role.canEditItw ? 'write' : role.canViewItw ? 'read' : 'none')) as 'none' | 'read' | 'write' | 'write_all',
              itw_aerzte: (role.canEditItwAerzte ? 'write' : role.canViewItwAerzte ? 'read' : (role.canEditItwAll ? 'write' : 'none')) as 'none' | 'read' | 'write',
              itw_dienstplan: (role.canViewItwDienstplanAll ? 'read_all' : role.canViewItwDienstplan ? 'read' : 'none') as 'none' | 'read' | 'read_all'
            }
          };
        }));

        setAddedRoleIds([]);
      }

      if (!silent) alert('Rollen gespeichert!');
    } catch (err) {
      console.error('Fehler beim Speichern der Rollen:', err);
      if (!silent) alert('Fehler beim Speichern: ' + (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const setRolePermission = (
    roleId: number,
    areaKey: 'einteilung' | 'dienstplan' | 'werte' | 'personal' | 'fahrzeuge' | 'einstellungen' | 'kommentar_global' | 'kommentar_individuell' | 'itw' | 'itw_vorplanung' | 'itw_aerzte' | 'itw_dienstplan',
    permission: 'read' | 'read_all' | 'write' | 'write_all',
    checked: boolean
  ) => {
    setRoles(prev => prev.map(role => {
      if (role.id !== roleId) return role;
      const current = role.permissions?.[areaKey] || 'none';
      const nextValue: 'none' | 'read' | 'read_all' | 'write' | 'write_all' = checked
        ? permission
        : (current === permission ? 'none' : current);
      return {
        ...role,
        permissions: {
          ...role.permissions,
          [areaKey]: nextValue
        }
      };
    }));
  };

  const handleSettingsImportComplete = (result: any) => {
    // console.log('Import abgeschlossen:', result);
    if (result.success) {
      // Unterscheide zwischen Personal-Import und Settings-Import
      if (typeof result.imported === 'number') {
        // Personal-Import (imported ist eine Zahl)
        alert(`Import erfolgreich! ${result.imported} Personen importiert, ${result.skipped} übersprungen.`);
      } else {
        // Settings-Import (imported ist ein Objekt)
        const total = result.imported.settings + result.imported.shiftTypes + result.imported.holidays +
          result.imported.itwPatterns + result.imported.deptPatterns + result.imported.rtwVehicles +
          result.imported.nefVehicles + (result.imported.itwVehicles || 0) + (result.imported.itwDoctors || 0) +
          (result.imported.roles || 0) + (result.imported.qualificationTypes || 0);
        alert(`Import erfolgreich! ${total} Einstellungen importiert, ${result.skipped} übersprungen.`);
      }
      // Reload der Seite um alle Daten neu zu laden
      window.location.reload();
    }
  };

  // Year Import Shift Type Dialog Handlers
  const handleYearImportShiftTypeConfirm = async (newShiftTypes: Array<{ code: string, description: string, color: string, auswertung: string }>) => {
    try {
      setShowYearImportShiftTypeDialog(false);

      // Retry import with new shift types
      const selectedPlanning = yearPlannings.find(yp => yp.year === yearImportPendingYear);
      const retryResult = await (window as any).api.importDutyRoster(currentImportPath || rosterImportPath, yearImportPendingYear, undefined, { newShiftTypes, department: selectedPlanning?.department });

      if (retryResult && retryResult.success) {
        // Check if there are still unknown azubis
        if (retryResult.unknownAzubis && retryResult.unknownAzubis.length > 0) {
          const createNewAzubis = window.confirm(
            `Folgende unbekannte Azubi-Namen wurden gefunden:\n${retryResult.unknownAzubis.join('\n')}\n\nMöchten Sie diese als neue Azubis anlegen?`
          );

          if (createNewAzubis) {
            setShowYearImportAzubiDialog(true);
            setYearImportUnknownAzubiNames(retryResult.unknownAzubis);
            // Keep yearImportPendingYear as it is
          }
          // Reload shift types
          setShiftTypes(await (window as any).api.getShiftTypes());
          return;
        }

        // Check if azubis without valid periods were found
        if (retryResult.azubisWithoutPeriod && retryResult.azubisWithoutPeriod.length > 0) {
          setShowYearImportAzubiPeriodDialog(true);
          setYearImportAzubisWithoutPeriod(retryResult.azubisWithoutPeriod);
          // Keep yearImportPendingYear as it is
          setShiftTypes(await (window as any).api.getShiftTypes());
          return;
        }

        alert(`Dienstplan für ${yearImportPendingYear} erfolgreich importiert. Einträge: ${retryResult.importedCount ?? 'n/v'}`);
        setCurrentImportPath(null); // Reset nach erfolgreichem Import
        try { (window as any).api.onDutyRosterUpdated?.(() => { }); } catch { }
      } else {
        alert(`Import fehlgeschlagen: ${retryResult?.message || 'Unbekannter Fehler'}`);
      }

      // Reload shift types
      setShiftTypes(await (window as any).api.getShiftTypes());
      setYearImportUnknownShiftTypes([]);
      setYearImportPendingYear(0);
      setCurrentImportPath(null); // Reset bei Abbruch/Fehler
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Ein unbekannter Fehler ist aufgetreten.';
      alert(`Fehler beim Import: ${message}`);
    }
  };

  const handleYearImportShiftTypeCancel = () => {
    setShowYearImportShiftTypeDialog(false);
    setYearImportUnknownShiftTypes([]);
    setYearImportPendingYear(0);
    setCurrentImportPath(null); // Reset bei Abbruch
  };

  const handleYearImportAzubiConfirm = async (newAzubis: Array<{ name: string, vorname: string, lehrjahr: number }>) => {
    setShowYearImportAzubiDialog(false);

    const selectedPlanning = yearPlannings.find(yp => yp.year === yearImportPendingYear);
    const retryResult = await (window as any).api.importDutyRoster(currentImportPath || rosterImportPath, yearImportPendingYear, undefined, { newAzubis, department: selectedPlanning?.department });

    if (retryResult && retryResult.success) {
      // Check if there are still unknown shift types
      if (retryResult.unknownShiftTypes && retryResult.unknownShiftTypes.length > 0) {
        const createNewShiftTypes = window.confirm(
          `Folgende unbekannte Dienstarten wurden gefunden:\n${retryResult.unknownShiftTypes.join('\n')}\n\nMöchten Sie diese als neue Dienstarten anlegen?`
        );

        if (createNewShiftTypes) {
          setShowYearImportShiftTypeDialog(true);
          setYearImportUnknownShiftTypes(retryResult.unknownShiftTypes);
        }
        return;
      }

      // Check if azubis without valid periods were found (happens for newly created azubis)
      if (retryResult.azubisWithoutPeriod && retryResult.azubisWithoutPeriod.length > 0) {
        setShowYearImportAzubiPeriodDialog(true);
        setYearImportAzubisWithoutPeriod(retryResult.azubisWithoutPeriod);
        // Keep yearImportPendingYear as it is
        return;
      }

      alert(`Dienstplan für ${yearImportPendingYear} erfolgreich importiert. Einträge: ${retryResult.importedCount ?? 'n/v'}`);
      setCurrentImportPath(null); // Reset nach erfolgreichem Import
      try { (window as any).api.onDutyRosterUpdated?.(() => { }); } catch { }
    } else {
      alert(`Import fehlgeschlagen: ${retryResult?.message || 'Unbekannter Fehler'}`);
    }

    setYearImportUnknownAzubiNames([]);
    setYearImportPendingYear(0);
    setCurrentImportPath(null); // Reset bei Abbruch/Fehler
  };

  const handleYearImportAzubiCancel = () => {
    setShowYearImportAzubiDialog(false);
    setYearImportUnknownAzubiNames([]);
    setYearImportPendingYear(0);
    setCurrentImportPath(null); // Reset bei Abbruch
  };

  const handleYearImportAzubiPeriodConfirm = async (adjustments: Array<{ azubiId: number, startDate: string, endDate: string, description: string, lehrjahr: number }>) => {
    setShowYearImportAzubiPeriodDialog(false);

    try {
      const retryResult = await (window as any).api.importDutyRoster(
        currentImportPath || rosterImportPath,
        yearImportPendingYear,
        undefined,
        { azubiPeriodAdjustments: adjustments, department: yearPlannings.find(yp => yp.year === yearImportPendingYear)?.department }
      );

      if (retryResult && retryResult.success) {
        alert(`Dienstplan für ${yearImportPendingYear} erfolgreich importiert. Einträge: ${retryResult.importedCount ?? 'n/v'}`);
        setCurrentImportPath(null);
        try { (window as any).api.onDutyRosterUpdated?.(() => { }); } catch { }
      } else {
        alert(`Import fehlgeschlagen: ${retryResult?.message || 'Unbekannter Fehler'}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Ein unbekannter Fehler ist aufgetreten.';
      alert(`Fehler beim Import: ${message}`);
    }

    setYearImportAzubisWithoutPeriod([]);
    setYearImportPendingYear(0);
    setCurrentImportPath(null);
  };

  const handleYearImportAzubiPeriodCancel = () => {
    setShowYearImportAzubiPeriodDialog(false);
    setYearImportAzubisWithoutPeriod([]);
    setYearImportPendingYear(0);
    setCurrentImportPath(null);
  };

  if (loading) return <div style={{ padding: 24 }}><p>Lade Einstellungen ...</p></div>;

  return (
    <div className="page-container settings-table-theme" style={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxSizing: 'border-box' }}>
      {/* Sticky Container für Header */}
      <div className="sticky-header-container" style={{ paddingBottom: 8, borderBottom: '1px solid var(--line)' }}>
        {/* Überschrift */}
        <div className="page-header-with-version">
          <h2>Einstellungen</h2>
          <div className="page-header-version">
            Version {displayVersion} (Build {displayBuild}) — © Benjamin Kreitz
          </div>
        </div>
      </div>
      {/* Ende Sticky Container */}

      {/* Content - GRAU */}
      <div style={{ paddingTop: 16, flex: 1, minHeight: 0, overflowY: 'auto' }}>

        {/* KATEGORIE: ALLGEMEIN */}
        {activeCategory === 'general' && (
          <div>
            {/* System-Informationen */}
            <div style={{ marginBottom: 16, padding: 12, background: '#f8f9fa', borderRadius: 8 }}>
              <h3 style={{ marginTop: 0 }}>System-Informationen</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr', gap: 8, fontSize: 14 }}>
                <div style={{ fontWeight: 600 }}>Benutzername:</div>
                <div><code>{systemUsername}</code></div>
                <div style={{ fontWeight: 600 }}>Betriebssystem:</div>
                <div>{navigator.platform}</div>
              </div>
            </div>

            <div style={{ marginTop: 8, display: 'flex', gap: 10 }}>
              <button onClick={async () => {
                try {
                  const diag = await (window as any).api.getDiagnostics?.();
                  setDiagnostics(diag || {});
                  setShowDiagnostics(true);
                } catch (err: any) {
                  alert('Diagnose abrufen fehlgeschlagen: ' + (err?.message || String(err)));
                }
              }}>Diagnose anzeigen…</button>
              {diagnostics?.db?.chosenDbPath ? (
                <button onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(String(diagnostics.db.chosenDbPath));
                    alert('DB-Speicherort kopiert.');
                  } catch {
                    alert('Kopieren nicht möglich.');
                  }
                }}>DB-Speicherort kopieren</button>
              ) : null}
            </div>

            {/* DB-Speicherort Konfiguration */}
            <div style={{ marginTop: 16, borderTop: '1px solid #eee', paddingTop: 12 }}>
              <h3>Datenbank-Speicherort</h3>
              <div style={{ color: '#666', marginBottom: 10, display: 'grid', gridTemplateColumns: '200px 1fr', gap: 8 }}>
                <div>Aktuell:</div>
                <div><code>{dbConfig?.currentPath || 'unbekannt'}</code></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(360px, 1fr) auto auto', gap: 10, alignItems: 'center' }}>
                <input type="text" value={dbDirInput} onChange={e => setDbDirInput(e.target.value)} placeholder={dbConfig?.defaults?.appDir || ''} style={{ minWidth: 320 }} />
                <button onClick={async () => {
                  const result = await (window as any).api.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
                  if (!result?.canceled && Array.isArray(result?.filePaths) && result.filePaths.length > 0) {
                    setDbDirInput(result.filePaths[0]);
                  }
                }}>Ordner wählen…</button>
                <button onClick={async () => {
                  if (!dbDirInput) { alert('Bitte einen Zielordner angeben.'); return; }
                  const ok = window.confirm('Datenbank an neuen Speicherort übernehmen und Anwendung neu starten?');
                  if (!ok) return;
                  const res = await (window as any).api.setDbDir?.(dbDirInput);
                  if (!res?.success) alert('Fehler: ' + (res?.message || 'Unbekannt'));
                }} style={{ backgroundColor: '#0d6efd', color: 'white' }}>Übernehmen und neu starten</button>
              </div>
              <div style={{ marginTop: 8, color: '#777', display: 'grid', gridTemplateColumns: '200px 1fr', gap: 8 }}>
                <div>Standard/Alternative:</div>
                <div><code>{dbConfig?.defaults?.appDir || '-'}</code> · <code>{dbConfig?.defaults?.userDataDir || '-'}</code></div>
              </div>
            </div>

            {/* Rettungswache */}
            <div style={{ marginTop: 24, borderTop: '1px solid #eee', paddingTop: 12 }}>
              <h3>Rettungswache</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 1fr)', gap: 12, maxWidth: 380 }}>
                <label style={{ display: 'grid', gridTemplateColumns: '170px 1fr', alignItems: 'center', gap: 8 }}>
                  <span>Feuer- und Rettungswache:</span>
                  <select value={rescueStation} onChange={e => setRescueStation(e.target.value)}>
                    <option value="1">1</option>
                    <option value="2">2</option>
                    <option value="3">3</option>
                    <option value="4">4</option>
                    <option value="5">5</option>
                  </select>
                </label>
              </div>
            </div>

            <div style={{ marginTop: 24, borderTop: '1px solid #eee', paddingTop: 12 }}>
              <h3>Abteilungsauswahl</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 1fr)', gap: 12, maxWidth: 420 }}>
                <label style={{ display: 'grid', gridTemplateColumns: '140px 1fr', alignItems: 'center', gap: 8 }}>
                  <span>Aktuelle Abteilung:</span>
                  <select value={selectedDepartment} onChange={e => setSelectedDepartment(e.target.value)}>
                    {departments.map(dept => (
                      <option key={dept} value={dept}>{dept}</option>
                    ))}
                  </select>
                </label>
              </div>
              <p style={{ marginTop: 8, color: '#666', fontSize: '0.9em' }}>
                ITW-Vorplanungen und jahresspezifische Vorplanungen werden pro Abteilung gepflegt. Die regulären Abteilungs-Schichtfolgen gelten gemeinsam für alle Abteilungen.
              </p>
            </div>


            <div style={{ marginTop: 24, borderTop: '1px solid #eee', paddingTop: 12 }}>
              <h3>Gemeinsame Schichtfolge für alle Abteilungen</h3>
              <p style={{ marginTop: 0, color: '#666' }}>
                Die 21‑Tage‑Folgen werden für alle Abteilungen gleich verwendet.
              </p>
              <div>
                <h4>Schichtfolgenwechsel (gültig ab)</h4>
                <table className={styles.table}>
                  <thead>
                    <tr className={styles.thead}>
                      <th style={{ width: 180, position: 'sticky', top: 0, background: 'var(--bg)', zIndex: 1 }}>Gültig ab (YYYY-MM-DD)</th>
                      <th>Muster (21 Felder, 1/2/3)</th>
                    </tr>
                  </thead>
                  <tbody className={styles.tbody}>
                    {(deptPatternSeqs || []).map((s, idx) => (
                      <tr key={`${s.startDate}_${idx}`} className={[styles.row, selectedDeptPatternIndex === idx ? styles.selected : ''].filter(Boolean).join(' ')} onClick={() => setSelectedDeptPatternIndex(prev => prev === idx ? null : idx)}>
                        <td>
                          <input type="date" value={s.startDate} disabled={!editingDeptPatterns}
                            onChange={e => {
                              if (!editingDeptPatterns) return;
                              const v = e.target.value;
                              setDeptPatternSeqs(prev => prev.map((x, i) => i === idx ? { ...x, startDate: v } : x).sort((a, b) => a.startDate.localeCompare(b.startDate)));
                            }} />
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 4, paddingBottom: 4 }}>
                            {Array.from({ length: 21 }).map((_, i) => {
                              const info = getOffsetDateInfo(s.startDate, i);
                              return (
                                <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                                  <span style={{ fontSize: '10px', color: info?.isWeekend ? '#c5221f' : '#666', fontWeight: info?.isWeekend ? 700 : 600, userSelect: 'none', lineHeight: '12px' }}>
                                    {info ? info.weekdayStr : `T${i + 1}`}
                                  </span>
                                  <span style={{ fontSize: '10px', color: info?.isWeekend ? '#c5221f' : '#555', fontWeight: 400, userSelect: 'none', lineHeight: '12px' }}>
                                    {info ? info.dateStr : ''}
                                  </span>
                                  <select value={s.pattern[i] || ''} disabled={!editingDeptPatterns}
                                    style={{
                                      width: 44,
                                      padding: '2px',
                                      textAlign: 'center',
                                      borderColor: info?.isWeekend ? '#f5c6cb' : undefined,
                                      background: info?.isWeekend ? '#fff8f8' : undefined
                                    }}
                                    onChange={e => {
                                      if (!editingDeptPatterns) return;
                                      const v = ['1', '2', '3'].includes(e.target.value) ? e.target.value : '';
                                      setDeptPatternSeqs(prev => prev.map((x, j) => {
                                        if (j !== idx) return x;
                                        const next = [...x.pattern];
                                        next[i] = v as any;
                                        return { ...x, pattern: next };
                                      }));
                                    }}>
                                    <option value=""></option>
                                    <option value="1">1</option>
                                    <option value="2">2</option>
                                    <option value="3">3</option>
                                  </select>
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!editingDeptPatterns ? (
                  <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                    <button onClick={() => { setEditingDeptPatterns(true); setOriginalDeptPatterns(JSON.parse(JSON.stringify(deptPatternSeqs))); setDeptPatternSeqs(prev => [...prev, { startDate: new Date().toISOString().slice(0, 10), pattern: Array(21).fill('') }].sort((a, b) => a.startDate.localeCompare(b.startDate))); setSelectedDeptPatternIndex((deptPatternSeqs?.length ?? 0)); }}>Hinzufügen</button>
                    <button onClick={() => { setEditingDeptPatterns(true); setOriginalDeptPatterns(JSON.parse(JSON.stringify(deptPatternSeqs))); }} disabled={(deptPatternSeqs || []).length === 0}>Ändern</button>
                    <button onClick={() => { if (selectedDeptPatternIndex != null) setDeptPatternSeqs(prev => prev.filter((_, i) => i !== selectedDeptPatternIndex)); setSelectedDeptPatternIndex(null); }} disabled={selectedDeptPatternIndex == null}>Löschen</button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                    <button onClick={() => { if (originalDeptPatterns) setDeptPatternSeqs(originalDeptPatterns); setOriginalDeptPatterns(null); setEditingDeptPatterns(false); setSelectedDeptPatternIndex(null); }}>Abbrechen</button>
                  </div>
                )}
              </div>
            </div>

            {/* Einstellungen importieren/exportieren */}
            <div style={{ marginTop: 24, borderTop: '1px solid #eee', paddingTop: 12 }}>
              <h3>Einstellungen importieren/exportieren</h3>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => setShowSettingsImportExport(true)}>
                  Einstellungen verwalten…
                </button>
              </div>
            </div>

            {/* Backups */}
            <div style={{ marginTop: 24, borderTop: '1px solid #eee', paddingTop: 12 }}>
              <h3>Backups</h3>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={async () => {
                  try {
                    const res = await (window as any).api.listBackups?.(100);
                    if (res?.success) setBackups(res.list || []);
                    else setBackups([]);
                  } catch {
                    setBackups([]);
                  } finally {
                    setShowRestore(true);
                  }
                }}>
                  {showRestore ? 'Backups ausblenden' : 'Backups anzeigen…'}
                </button>
              </div>
              {showRestore && (
                <div style={{ marginTop: 16 }}>
                  {backups.length === 0 ? (
                    <p style={{ color: '#6b7280', fontSize: '14px' }}>Keine Backups gefunden.</p>
                  ) : (
                    <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
                      <table style={{ width: '100%', fontSize: '14px' }}>
                        <thead>
                          <tr style={{ borderBottom: '2px solid #e5e7eb', backgroundColor: '#f9fafb' }}>
                            <th style={{ padding: '8px', textAlign: 'left' }}>Zeitpunkt</th>
                            <th style={{ padding: '8px', textAlign: 'left' }}>Jahr</th>
                            <th style={{ padding: '8px', textAlign: 'left' }}>Monat</th>
                            <th style={{ padding: '8px', textAlign: 'left' }}>Pfad</th>
                            <th style={{ padding: '8px', textAlign: 'right' }}>Aktionen</th>
                          </tr>
                        </thead>
                        <tbody>
                          {backups.map((backup, idx) => (
                            <tr key={idx} style={{ borderBottom: '1px solid #e5e7eb' }}>
                              <td style={{ padding: '8px' }}>{backup.timestamp}</td>
                              <td style={{ padding: '8px' }}>{backup.year}</td>
                              <td style={{ padding: '8px' }}>{backup.ym === 'ALL' ? 'Alle' : backup.ym}</td>
                              <td style={{ padding: '8px', fontSize: '12px', color: '#6b7280' }}>{backup.path}</td>
                              <td style={{ padding: '8px', textAlign: 'right' }}>
                                <button
                                  onClick={async () => {
                                    if (confirm(`Backup vom ${backup.timestamp} wiederherstellen?\n\nAchtung: Die aktuellen Daten werden überschrieben!`)) {
                                      try {
                                        const res = await (window as any).api.restoreBackup?.(backup.path);
                                        if (res?.success) {
                                          alert(`Backup erfolgreich wiederhergestellt!\n\nPersonal: ${res.counts?.personnel || 0}\nAzubis: ${res.counts?.azubis || 0}\nDienstplan: ${res.counts?.dutyRoster || 0}`);
                                          // Reload backups
                                          const listRes = await (window as any).api.listBackups?.(100);
                                          if (listRes?.success) setBackups(listRes.list || []);
                                        } else {
                                          alert('Fehler beim Wiederherstellen: ' + (res?.error || 'Unbekannter Fehler'));
                                        }
                                      } catch (err: any) {
                                        alert('Fehler: ' + err.message);
                                      }
                                    }
                                  }}
                                  style={{
                                    padding: '4px 12px',
                                    fontSize: '13px',
                                    backgroundColor: '#0ea5e9',
                                    color: 'white',
                                    border: 'none',
                                    borderRadius: '4px',
                                    cursor: 'pointer'
                                  }}
                                >
                                  Wiederherstellen
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* KATEGORIE: DIENSTPLAN */}
        {activeCategory === 'roster' && (
          <div>
            {/* Jahresspezifische Vorplanungsdateien */}
            <div style={{ marginBottom: 24 }}>
              <h3>Jahresspezifische Vorplanungsdateien</h3>
              <p style={{ fontSize: 14, color: '#666', marginBottom: 12 }}>
                Hinterlegen Sie für jedes Jahr eine Excel-Datei mit der Vorausplanung.
              </p>

              <div style={{ marginBottom: 16, display: 'grid', gridTemplateColumns: 'minmax(280px, 1fr)', gap: 12 }}>
                <label style={{ display: 'grid', gridTemplateColumns: '140px 1fr', alignItems: 'center', gap: 8 }}>
                  <span>Abteilung:</span>
                  <select value={selectedDepartment} onChange={e => setSelectedDepartment(e.target.value)}>
                    {departments.map(dept => (
                      <option key={dept} value={dept}>{dept}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div style={{ padding: 12, border: '1px solid #ddd', borderRadius: 4, background: editingYearPlannings ? '#fff' : '#fdfdfd' }}>
                <h4 style={{ marginTop: 0, color: '#333', borderBottom: '1px solid #eee', paddingBottom: 4, marginBottom: 12 }}>{selectedDepartment}</h4>
                {yearPlannings.filter(yp => (yp.department || '1. Abteilung') === selectedDepartment).length === 0 && (
                  <p style={{ fontStyle: 'italic', color: '#999', fontSize: '0.9em' }}>Keine Vorplanungen für {selectedDepartment}.</p>
                )}

                {yearPlannings.filter(yp => (yp.department || '1. Abteilung') === selectedDepartment).map((yp) => {
                  const mainIdx = yearPlannings.findIndex(x => x === yp);
                  return (
                    <div key={mainIdx} style={{
                      display: 'flex',
                      gap: 8,
                      alignItems: 'center',
                      marginBottom: 8,
                      padding: 8,
                      background: editingYearPlannings && selectedYearPlanningIndex === mainIdx ? '#e3f2fd' : 'white',
                      borderRadius: 4,
                      border: '1px solid #ccc',
                      cursor: editingYearPlannings ? 'pointer' : 'default'
                    }}
                      onClick={() => editingYearPlannings && setSelectedYearPlanningIndex(mainIdx)}
                    >
                      {!editingYearPlannings ? (
                        <>
                          <div style={{ flex: 1, fontSize: 13 }}>
                            <strong>Jahr {yp.year}:</strong> <span style={{ color: '#666' }}>{yp.filePath}</span>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              importYearPlanning(yp);
                            }}
                            style={{ padding: '4px 10px', fontSize: 12, background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 4, cursor: 'pointer' }}
                            disabled={!yp.filePath}
                          >
                            Jahr importieren
                          </button>
                          {featureYearCarryover && (availableVorjahre.has(yp.year - 1) || yearPlannings.some(other => other.year === yp.year - 1 && (other.department || '1. Abteilung') === selectedDepartment)) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCarryoverTargetYear(yp.year);
                                setShowYearCarryoverModal(true);
                              }}
                              style={{
                                padding: '4px 10px',
                                fontSize: 12,
                                background: '#16a34a',
                                color: 'white',
                                border: 'none',
                                borderRadius: 4,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4
                              }}
                              title={`Schichtübernahme aus Vorjahr (${yp.year - 1}) in das Planungsjahr ${yp.year} durchführen`}
                            >
                              🔄 Schichtübernahme aus {yp.year - 1}
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <input
                            type="number"
                            value={yp.year}
                            onChange={e => {
                              const updated = [...yearPlannings];
                              updated[mainIdx].year = Number(e.target.value) || new Date().getFullYear();
                              setYearPlannings(updated);
                            }}
                            onClick={e => e.stopPropagation()}
                            style={{ width: 80 }}
                          />
                          <input
                            type="text"
                            value={yp.filePath}
                            readOnly
                            placeholder="Pfad zur Excel-Datei"
                            style={{ flex: 1 }}
                            onClick={e => e.stopPropagation()}
                          />
                          <button
                            onClick={async (e) => {
                              e.stopPropagation();
                              const result = await (window as any).api.showOpenDialog({
                                properties: ['openFile'],
                                filters: [{ name: 'Excel-Dateien', extensions: ['xlsx', 'xls', 'xlsm'] }]
                              });
                              if (!result.canceled && result.filePaths.length > 0) {
                                const updated = [...yearPlannings];
                                updated[mainIdx].filePath = result.filePaths[0];
                                setYearPlannings(updated);
                              }
                            }}
                            style={{ padding: '4px 8px', fontSize: 12 }}
                          >
                            Datei wählen
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (window.confirm(`Jahr ${yp.year} (${selectedDepartment}) wirklich löschen?`)) {
                                setYearPlannings(yearPlannings.filter((_, i) => i !== mainIdx));
                                if (selectedYearPlanningIndex === mainIdx) setSelectedYearPlanningIndex(null);
                              }
                            }}
                            style={{ padding: '4px 8px', fontSize: 12, background: '#dc3545', color: 'white', border: 'none', borderRadius: 4 }}
                          >
                            Löschen
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}

                <button
                  onClick={() => addYearPlanningForDepartment(selectedDepartment)}
                  style={{ padding: '4px 10px', fontSize: '0.85em', background: editingYearPlannings ? '#eee' : '#dbeafe', border: '1px solid #ccc', borderRadius: 4, cursor: 'pointer' }}
                >
                  + Jahr für {selectedDepartment} hinzufügen
                </button>
              </div>

              {!editingYearPlannings ? (
                <div style={{ display: 'flex', gap: 8, marginTop: 24 }}>
                  <button
                    onClick={() => {
                      setEditingYearPlannings(true);
                      setOriginalYearPlannings(JSON.parse(JSON.stringify(yearPlannings)));
                    }}
                    style={{ padding: '8px 16px', fontWeight: 'bold' }}
                  >
                    Bearbeiten
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  <button 
                    onClick={async () => {
                      try {
                        await (window as any).api.saveYearPlannings?.(yearPlannings);
                        setEditingYearPlannings(false);
                        setOriginalYearPlannings(null);
                        setSelectedYearPlanningIndex(null);
                      } catch (e) {
                        console.error("Fehler beim Speichern der Vorplanungen:", e);
                        alert("Fehler beim Speichern der Vorplanungen.");
                      }
                    }}
                    style={{ padding: '8px 16px', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 4, fontWeight: 'bold' }}
                  >
                    Speichern
                  </button>
                  <button
                    onClick={() => {
                      if (originalYearPlannings) {
                        setYearPlannings(originalYearPlannings);
                      }
                      setEditingYearPlannings(false);
                      setOriginalYearPlannings(null);
                      setSelectedYearPlanningIndex(null);
                    }}
                    style={{ padding: '8px 16px' }}
                  >
                    Abbrechen
                  </button>
                </div>
              )}
            </div>

            {/* Import Dienstplan (Excel) - Monatsimport aus Settings entfernt */}
            {/* Der Jahresimport wird jetzt direkt an der jeweiligen Vorplanungsdatei gestartet. */}
            {/* Buttons werden ans Seitenende verschoben */}
            {/* per-shift-type auswertung selector will be rendered as a column in the Dienstarten table below */}


            {/* Dienstarten */}
            <div style={{ marginTop: 24, borderTop: '1px solid #eee', paddingTop: 12 }}>
              <h3>Dienstarten</h3>
              {shiftTypesLoading ? <div>Lade Dienstarten ...</div> : (
                <>
                  <table className={styles.table}>
                    <thead>
                      <tr className={styles.thead}>
                        <th style={{ width: 80 }}>Kürzel</th>
                        <th>Beschreibung</th>
                        <th style={{ width: 140 }}>Farbe</th>
                        <th style={{ width: 220 }}>Auswertung</th>
                      </tr>
                    </thead>
                    <tbody className={styles.tbody}>
                      {shiftTypes.map(st => (
                        <tr key={st.id} className={[styles.row, selectedShiftTypeId === st.id ? styles.selected : ''].filter(Boolean).join(' ')} onClick={() => setSelectedShiftTypeId(prev => prev === st.id ? null : st.id)}>
                          <td>
                            {editingShiftTypes ? (
                              <input value={st.code} maxLength={4} style={{ width: 60 }}
                                onChange={e => {
                                  const v = e.target.value;
                                  const prevCode = st.code;
                                  setShiftTypes(prev => prev.map(x => x.id === st.id ? { ...x, code: v } : x));
                                  // Stelle sicher, dass ein Auswertungseintrag existiert
                                  setAuswertungByType(prev => prev[v] ? prev : ({ ...prev, [v]: prev[prevCode] || 'off' }));
                                  // Farbeintrag übertragen, falls noch nicht vorhanden
                                  setColorByType(prev => prev[v] ? prev : ({ ...prev, [v]: prev[prevCode] || '' }));
                                }} />
                            ) : st.code}
                          </td>
                          <td>
                            {editingShiftTypes ? (
                              <input value={st.description}
                                onChange={e => setShiftTypes(prev => prev.map(x => x.id === st.id ? { ...x, description: e.target.value } : x))} />
                            ) : st.description}
                          </td>
                          <td>
                            {editingShiftTypes ? (
                              <input
                                type="color"
                                value={(colorByType[st.code] && /^#?[0-9a-fA-F]{6}$/.test(colorByType[st.code]) ? (colorByType[st.code].startsWith('#') ? colorByType[st.code] : `#${colorByType[st.code]}`) : '#888888')}
                                onChange={e => {
                                  const val = e.target.value;
                                  setColorByType(prev => ({ ...prev, [st.code]: val }));
                                }}
                                style={{ width: 48, height: 28, padding: 0, border: '1px solid var(--line)', borderRadius: 6, background: 'transparent' }}
                                title="Farbe für diese Dienstart"
                              />
                            ) : (
                              <div style={{ width: 16, height: 16, borderRadius: 4, border: '1px solid var(--line)', background: (colorByType[st.code] || '') || 'transparent' }} title={colorByType[st.code] || 'keine Farbe'} />
                            )}
                          </td>
                          <td>
                            {editingShiftTypes ? (
                              <select value={auswertungByType[st.code] || 'off'}
                                onChange={e => {
                                  const val = e.target.value as any;
                                  setAuswertungByType(prev => ({ ...prev, [st.code]: val }));
                                }}>
                                <option value="off">Aus</option>
                                <option value="tag">Tag</option>
                                <option value="nacht">Nacht</option>
                                <option value="24h">24h</option>
                                <option value="itw">ITW</option>
                              </select>
                            ) : (
                              (() => {
                                const v = auswertungByType[st.code] || 'off';
                                switch (v) {
                                  case 'tag': return 'Tag';
                                  case 'nacht': return 'Nacht';
                                  case '24h': return '24h';
                                  case 'itw': return 'ITW';
                                  default: return 'Aus';
                                }
                              })()
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!editingShiftTypes ? (
                    <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                      <button onClick={addShiftTypeRow}>Hinzufügen</button>
                      <button onClick={startEditingShiftTypes} disabled={shiftTypes.length === 0}>Ändern</button>
                      <button onClick={deleteSelectedShiftType} disabled={selectedShiftTypeId == null}>Löschen</button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                      <button onClick={cancelEditingShiftTypes}>Abbrechen</button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Feiertage */}
            <div style={{ marginTop: 24, borderTop: '1px solid #eee', paddingTop: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px', alignItems: 'center', gap: 12, marginBottom: 12, maxWidth: 760 }}>
                <h3 style={{ margin: 0 }}>Feiertage</h3>
                <select
                  value={holidaysYear}
                  onChange={async (e) => {
                    const newYear = Number(e.target.value);
                    setHolidaysYear(newYear);
                    try {
                      const fresh = await (window as any).api.getHolidaysForYear?.(newYear);
                      setHolidays((fresh || []).map((h: any) => ({ date: String(h.date), name: String(h.name || '') })));
                    } catch { }
                    setEditingHolidays(false);
                    setOriginalHolidays(null);
                    setSelectedHolidayIndex(null);
                  }}
                  style={{ padding: '4px 8px', fontSize: '1em', fontWeight: 600 }}
                >
                  {Array.from(new Set(yearPlannings.map(yp => yp.year))).sort((a, b) => a - b).map(y => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
              <p style={{ marginTop: 0, color: '#666' }}>Verwalte hier die Feiertage für das jeweilige Jahr (relevant für Wochenend-Zählung und ITW-Dienstplan). An diesen Tagen entfällt im ITW die planmäßige Besetzung (IW).</p>
              <table className={styles.table}>
                <thead>
                  <tr className={styles.thead}>
                    <th style={{ width: 160 }}>Datum (YYYY-MM-DD)</th>
                    <th>Name</th>
                  </tr>
                </thead>
                <tbody className={styles.tbody}>
                  {holidays.map((h, idx) => (
                    <tr key={`${h.date}_${idx}`} className={[styles.row, selectedHolidayIndex === idx ? styles.selected : ''].filter(Boolean).join(' ')} onClick={() => setSelectedHolidayIndex(prev => prev === idx ? null : idx)}>
                      <td>
                        <input
                          type="date"
                          value={h.date}
                          disabled={!editingHolidays}
                          onChange={e => {
                            if (!editingHolidays) return;
                            const v = e.target.value;
                            setHolidays(prev => prev.map((x, i) => i === idx ? { ...x, date: v } : x));
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={h.name}
                          disabled={!editingHolidays}
                          onChange={e => {
                            if (!editingHolidays) return;
                            const v = e.target.value;
                            setHolidays(prev => prev.map((x, i) => i === idx ? { ...x, name: v } : x));
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!editingHolidays ? (
                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  <button onClick={() => { setEditingHolidays(true); setOriginalHolidays(JSON.parse(JSON.stringify(holidays))); setHolidays(prev => [...prev, { date: `${holidaysYear}-01-01`, name: '' }]); setSelectedHolidayIndex((holidays?.length ?? 0)); }}>Hinzufügen</button>
                  <button onClick={() => setEditingHolidays(true)} disabled={holidays.length === 0}>Ändern</button>
                  <button onClick={() => { if (selectedHolidayIndex != null) setHolidays(prev => prev.filter((_, i) => i !== selectedHolidayIndex)); setSelectedHolidayIndex(null); }} disabled={selectedHolidayIndex == null}>Löschen</button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  <button onClick={async () => { try { await (window as any).api.setHolidaysForYear?.(holidaysYear, holidays.map(h => ({ date: h.date, name: h.name }))); const fresh = await (window as any).api.getHolidaysForYear?.(holidaysYear); setHolidays((fresh || []).map((h: any) => ({ date: String(h.date), name: String(h.name || '') }))); } catch { } finally { setEditingHolidays(false); setOriginalHolidays(null); setSelectedHolidayIndex(null); } }}>Speichern</button>
                  <button onClick={() => { if (originalHolidays) setHolidays(originalHolidays); setOriginalHolidays(null); setEditingHolidays(false); setSelectedHolidayIndex(null); }}>Abbrechen</button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* KATEGORIE: FEATURES */}
        {activeCategory === 'features' && (
          <div>
            <div style={{ display: 'grid', gap: 14, maxWidth: 980 }}>
              {/* „Wer ist dran?“-Nachrücker-Suche */}
              <div style={{ display: 'grid', gridTemplateColumns: '24px 1fr', columnGap: 12, alignItems: 'start' }}>
                <input
                  type="checkbox"
                  id="featureWhoIsNext"
                  checked={featureWhoIsNext}
                  onChange={e => setFeatureWhoIsNext(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <div>
                  <label htmlFor="featureWhoIsNext" style={{ cursor: 'pointer', margin: 0 }}>
                    <strong>„Wer ist dran?“-Nachrücker-Suche (RTW- &amp; NEF-Ausfall)</strong>
                    <div style={{ fontSize: '0.85em', color: '#666', marginTop: 2 }}>
                      Aktiviert den Button „Wer ist dran?“ im Dienstplan für die <strong>{selectedDepartment}</strong> zur intelligenten Nachbesetzung bei RTW- und NEF-Ausfällen aus den verfügbaren Wachdienst-Kollegen (mit 'V').
                    </div>
                  </label>

                  {featureWhoIsNext && (
                    <div style={{ marginTop: 12, padding: 14, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, maxWidth: 680, display: 'flex', flexDirection: 'column', gap: 14 }}>
                      <div>
                        <strong style={{ fontSize: '0.9em', display: 'block', marginBottom: 6, color: '#1e293b' }}>
                          Filterregeln (Stufe 1):
                        </strong>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: '0.85em', color: '#334155' }}>
                          <input
                            type="checkbox"
                            checked={whoIsNextStrictPrevNight}
                            onChange={e => setWhoIsNextStrictPrevNight(e.target.checked)}
                            style={{ marginTop: 2 }}
                          />
                          <span>
                            <strong>Harter Ausschluss bei RTW-/NEF-Nachtschicht im vorherigen Wachdienst</strong><br />
                            <span style={{ color: '#64748b' }}>
                              Schließt Kollegen bei zu besetzender Nachtschicht komplett aus, wenn sie am vorangegangenen 24h-Wachdienst bereits RTW- oder NEF-Nachtschicht gefahren sind (auch wenn der Dienst &gt; 11h zurückliegt).
                            </span>
                          </span>
                        </label>
                      </div>

                      <div>
                        <strong style={{ fontSize: '0.9em', display: 'block', marginBottom: 6, color: '#1e293b' }}>
                          Scoring-Gewichtung (Stufe 2 – Maximale Punkte pro Kriterium):
                        </strong>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px', gap: 8, alignItems: 'center', fontSize: '0.85em', maxWidth: 460 }}>
                          <span>1. Schichtsaldo / Auslastung:</span>
                          <input
                            type="number"
                            min={0}
                            max={50}
                            value={whoIsNextWeightBalance}
                            onChange={e => setWhoIsNextWeightBalance(Number(e.target.value))}
                            style={{ width: 70, padding: '3px 6px', textAlign: 'right' }}
                          />

                          <span>2. Tag/Nacht-Balance zur Schichtart:</span>
                          <input
                            type="number"
                            min={0}
                            max={50}
                            value={whoIsNextWeightTypeFit}
                            onChange={e => setWhoIsNextWeightTypeFit(Number(e.target.value))}
                            style={{ width: 70, padding: '3px 6px', textAlign: 'right' }}
                          />

                          <span>3. Vorschicht-Belastung (Erholung):</span>
                          <input
                            type="number"
                            min={0}
                            max={50}
                            value={whoIsNextWeightPrevDuty}
                            onChange={e => setWhoIsNextWeightPrevDuty(Number(e.target.value))}
                            style={{ width: 70, padding: '3px 6px', textAlign: 'right' }}
                          />

                          <span>4. RD-Abstinenz (Tage seit letztem RTW/NEF-Einsatz):</span>
                          <input
                            type="number"
                            min={0}
                            max={50}
                            value={whoIsNextWeightAbstinence}
                            onChange={e => setWhoIsNextWeightAbstinence(Number(e.target.value))}
                            style={{ width: 70, padding: '3px 6px', textAlign: 'right' }}
                          />

                          <span>5. Wochenend- &amp; Feiertagsausgleich:</span>
                          <input
                            type="number"
                            min={0}
                            max={50}
                            value={whoIsNextWeightWeekend}
                            onChange={e => setWhoIsNextWeightWeekend(Number(e.target.value))}
                            style={{ width: 70, padding: '3px 6px', textAlign: 'right' }}
                          />
                        </div>

                        <div style={{ marginTop: 10, fontSize: '0.85em', color: '#475569', fontWeight: 600 }}>
                          Gesamt-Maximalpunktzahl:{' '}
                          <span style={{ color: (whoIsNextWeightBalance + whoIsNextWeightTypeFit + whoIsNextWeightPrevDuty + whoIsNextWeightAbstinence + whoIsNextWeightWeekend) === 100 ? '#16a34a' : '#d97706' }}>
                            {whoIsNextWeightBalance + whoIsNextWeightTypeFit + whoIsNextWeightPrevDuty + whoIsNextWeightAbstinence + whoIsNextWeightWeekend} Punkte
                          </span>
                          {(whoIsNextWeightBalance + whoIsNextWeightTypeFit + whoIsNextWeightPrevDuty + whoIsNextWeightAbstinence + whoIsNextWeightWeekend) !== 100 && (
                            <span style={{ fontWeight: 'normal', color: '#d97706', marginLeft: 8 }}>(Empfohlen: 100 Punkte)</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '24px 1fr', columnGap: 12, alignItems: 'start' }}>
                <input
                  type="checkbox"
                  checked={showWeekendShifts}
                  onChange={e => setShowWeekendShifts(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <div>
                  <strong>Wochenend-Schichten anzeigen</strong>
                  <div style={{ fontSize: '0.85em', color: '#666', marginTop: 2 }}>
                    Wochenend-Schichten im Kontrollkasten zählen und farblich (Ampel) anzeigen.
                  </div>
                  {showWeekendShifts && (
                    <div style={{ marginTop: 12, padding: 12, background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 6, maxWidth: 580 }}>
                      <strong style={{ fontSize: '0.9em', display: 'block', marginBottom: 8 }}>Wochenend-Definition (Schichten aktivieren):</strong>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 12 }}>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '0.85em', marginBottom: 6 }}>Freitag</div>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85em', cursor: 'pointer', marginBottom: 4 }}>
                            <input type="checkbox" checked={weekendFridayDay} onChange={e => setWeekendFridayDay(e.target.checked)} />
                            Tag
                          </label>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85em', cursor: 'pointer' }}>
                            <input type="checkbox" checked={weekendFridayNight} onChange={e => setWeekendFridayNight(e.target.checked)} />
                            Nacht
                          </label>
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '0.85em', marginBottom: 6 }}>Samstag</div>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85em', cursor: 'pointer', marginBottom: 4 }}>
                            <input type="checkbox" checked={weekendSaturdayDay} onChange={e => setWeekendSaturdayDay(e.target.checked)} />
                            Tag
                          </label>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85em', cursor: 'pointer' }}>
                            <input type="checkbox" checked={weekendSaturdayNight} onChange={e => setWeekendSaturdayNight(e.target.checked)} />
                            Nacht
                          </label>
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '0.85em', marginBottom: 6 }}>Sonntag</div>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85em', cursor: 'pointer', marginBottom: 4 }}>
                            <input type="checkbox" checked={weekendSundayDay} onChange={e => setWeekendSundayDay(e.target.checked)} />
                            Tag
                          </label>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85em', cursor: 'pointer' }}>
                            <input type="checkbox" checked={weekendSundayNight} onChange={e => setWeekendSundayNight(e.target.checked)} />
                            Nacht
                          </label>
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '0.85em', marginBottom: 6 }}>Feiertag</div>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85em', cursor: 'pointer', marginBottom: 4 }}>
                            <input type="checkbox" checked={weekendHolidayDay} onChange={e => setWeekendHolidayDay(e.target.checked)} />
                            Tag
                          </label>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85em', cursor: 'pointer' }}>
                            <input type="checkbox" checked={weekendHolidayNight} onChange={e => setWeekendHolidayNight(e.target.checked)} />
                            Nacht
                          </label>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Feature: Jahresübertrag */}
              <div style={{ padding: '12px 16px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '24px 1fr', columnGap: 12, alignItems: 'start' }}>
                  <input
                    type="checkbox"
                    id="featureYearCarryover"
                    checked={featureYearCarryover}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setFeatureYearCarryover(checked);
                      if (!checked) setFeatureOldRtwCalc(false);
                    }}
                    style={{ marginTop: 2 }}
                  />
                  <label htmlFor="featureYearCarryover" style={{ cursor: 'pointer', margin: 0 }}>
                    <strong style={{ fontSize: '0.95em', color: '#0f172a' }}>Jahresübertrag aktivieren (Kein Nullen zum Jahresende)</strong>
                    <div style={{ fontSize: '0.85em', color: '#64748b', marginTop: 3 }}>
                      Fortlaufende Schichtübernahme: Schichtguthaben (Überschuss) bzw. noch zu fahrende Schichten (Rückstände) werden am Jahresende nicht auf 0 zurückgesetzt, sondern in das Folgejahr übernommen. Die Übernahme kann direkt bei den Vorplanungsdateien per 1-Klick ausgeführt werden.
                    </div>
                  </label>
                </div>
              </div>

              {/* Feature: Alte RTW-Schichten */}
              <div style={{ padding: '12px 16px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '24px 1fr', columnGap: 12, alignItems: 'start' }}>
                  <input
                    type="checkbox"
                    id="featureOldRtwShifts"
                    checked={featureOldRtwShifts}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setFeatureOldRtwShifts(checked);
                      if (!checked) setFeatureOldRtwCalc(false);
                    }}
                    style={{ marginTop: 2 }}
                  />
                  <label htmlFor="featureOldRtwShifts" style={{ cursor: 'pointer', margin: 0 }}>
                    <strong style={{ fontSize: '0.95em', color: '#0f172a' }}>Alte RTW-Schichten Tracking aktivieren</strong>
                    <div style={{ fontSize: '0.85em', color: '#64748b', marginTop: 3 }}>
                      Einmalige Altsystem-Übernahme: Ermöglicht die Erfassung noch zu fahrender Schichten aus einem Altsystem in den Personaleinstellungen und zeigt diese im Dienstplan an.
                    </div>
                  </label>
                </div>

                {featureOldRtwShifts && (
                  <div style={{ marginLeft: 36, display: 'grid', gridTemplateColumns: '24px 1fr', columnGap: 12, alignItems: 'start', padding: '10px 12px', background: featureYearCarryover ? '#ffffff' : '#f1f5f9', borderRadius: 6, border: '1px solid #cbd5e1', opacity: featureYearCarryover ? 1 : 0.75 }}>
                    <input
                      type="checkbox"
                      id="featureOldRtwCalc"
                      checked={featureOldRtwCalc && featureYearCarryover}
                      disabled={!featureYearCarryover}
                      onChange={(e) => setFeatureOldRtwCalc(e.target.checked)}
                      style={{ marginTop: 2, cursor: featureYearCarryover ? 'pointer' : 'not-allowed' }}
                    />
                    <label htmlFor="featureOldRtwCalc" style={{ cursor: featureYearCarryover ? 'pointer' : 'not-allowed', margin: 0 }}>
                      <strong style={{ fontSize: '0.9em', color: '#1e293b' }}>Alte RTW-Schichten in Berechnung einbeziehen</strong>
                      <div style={{ fontSize: '0.85em', color: '#64748b', marginTop: 2 }}>
                        Noch zu fahrende Schichten aus dem Altsystem (nach Tag- und Nachtschichten getrennt) werden bei Erfüllung des berechneten Jahressolls sukzessive auf das Soll addiert, bis alle Altschichten abgeleistet wurden.
                      </div>
                      {!featureYearCarryover && (
                        <div style={{ fontSize: '0.8em', color: '#b45309', marginTop: 4, fontWeight: 500 }}>
                          Hinweis: Diese Option kann nur aktiviert werden, wenn „Jahresübertrag aktivieren (Kein Nullen zum Jahresende)“ aktiv ist. Andernfalls werden die Altschichten nur ohne Berechnung angezeigt.
                        </div>
                      )}
                      {featureYearCarryover && featureOldRtwCalc && (
                        <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <label htmlFor="oldRtwDefaultYears" style={{ fontSize: '0.85em', color: '#1e293b', fontWeight: 600 }}>
                            Standard-Aufteilung über:
                          </label>
                          <input
                            id="oldRtwDefaultYears"
                            type="number"
                            min={1}
                            max={10}
                            value={oldRtwDefaultYears}
                            onChange={(e) => setOldRtwDefaultYears(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                            style={{ width: 64, padding: '3px 6px', border: '1px solid #cbd5e1', borderRadius: 4, fontSize: '0.9em' }}
                          />
                          <span style={{ fontSize: '0.85em', color: '#475569' }}>
                            Jahr(e) (kann pro Mitarbeiter individuell angepasst werden)
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              const years = Math.max(1, Math.min(10, Number(oldRtwDefaultYears) || 1));
                              const confirmed = window.confirm(
                                `Soll die Standard-Aufteilung von ${years} Jahr(en) für alle Kollegen der ${selectedDepartment} übernommen werden? Bestehende individuelle Ausnahmen werden zurückgesetzt.`
                              );
                              if (!confirmed) return;
                              try {
                                await (window as any).api.setSetting(`old_rtw_default_years_${selectedDepartment}`, String(years));
                                const allList = await (window as any).api.getPersonnelList?.(true, 'all', 'all') || [];
                                const list = allList.filter((p: any) => (p?.department || '1. Abteilung') === selectedDepartment);
                                let updated = 0;
                                for (const p of list) {
                                  if (p && (p.old_rtw_years != null || p.oldRtwYears != null)) {
                                    await (window as any).api.updatePerson({
                                      ...p,
                                      oldRtwYears: null,
                                      old_rtw_years: null,
                                      oldRtwStartYear: p.old_rtw_start_year ?? null,
                                    });
                                    updated++;
                                  }
                                }
                                alert(`Standard-Aufteilung (${years} Jahr(e)) wurde gespeichert und für ${updated} Kollegen der ${selectedDepartment} übernommen.`);
                              } catch (err) {
                                console.error('Fehler beim Übernehmen der Standard-Aufteilung:', err);
                                alert('Fehler beim Übernehmen der Standard-Aufteilung.');
                              }
                            }}
                            style={{ padding: '4px 10px', fontSize: '0.82em', borderRadius: 4, border: '1px solid #94a3b8', background: '#fff', cursor: 'pointer', color: '#1e293b' }}
                          >
                            Für alle Kollegen übernehmen
                          </button>
                        </div>
                      )}
                    </label>
                  </div>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '24px 1fr', columnGap: 12, alignItems: 'start' }}>
                <input
                  type="checkbox"
                  id="featureShiftTransfers"
                  checked={featureShiftTransfers}
                  onChange={(e) => setFeatureShiftTransfers(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <label htmlFor="featureShiftTransfers" style={{ cursor: 'pointer', margin: 0 }}>
                  <strong>Gezielte Schichtübernahme aktivieren</strong>
                  <div style={{ fontSize: '0.85em', color: '#666', marginTop: 2 }}>
                    Erlaubt die Übertragung von SOLL-Schichten zwischen Mitarbeitern.
                  </div>
                  <div style={{ marginTop: 6, color: '#666', fontSize: '0.9em' }}>
                    Die Verwaltung erfolgt in den Personeneinstellungen der jeweiligen Empfänger-Person.
                  </div>
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '24px 1fr', columnGap: 12, alignItems: 'start' }}>
                <input
                  type="checkbox"
                  id="featureTaucher"
                  checked={featureTaucher}
                  onChange={(e) => setFeatureTaucher(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <label htmlFor="featureTaucher" style={{ cursor: 'pointer', margin: 0 }}>
                  <strong>Fachgruppen-Kennzeichnung</strong>
                  <div style={{ fontSize: '0.85em', color: '#666', marginTop: 2 }}>
                    Kennzeichnet Kollegen mit der ausgewählten Fachgruppen-Qualifikation (z. B. Taucher) mit einem blauen Seitenstrich im Kontrollkasten, im Dienstplan und in der Werteübersicht.
                  </div>
                </label>
              </div>

              <div style={{ padding: '12px 16px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '24px 1fr', columnGap: 12, alignItems: 'start' }}>
                  <input
                    type="checkbox"
                    id="featureItw"
                    checked={itwFeatureEnabled}
                    onChange={(e) => setItwFeatureEnabled(e.target.checked)}
                    style={{ marginTop: 2 }}
                  />
                  <label htmlFor="featureItw" style={{ cursor: 'pointer', margin: 0 }}>
                    <strong>ITW Vorplanung</strong>
                    <div style={{ fontSize: '0.85em', color: '#666', marginTop: 2 }}>
                      Blendet alle ITW-Bereiche in Dienstplan, Fahrzeuge und Personal ein oder aus.
                    </div>
                  </label>
                </div>
                {itwFeatureEnabled && (
                  <div style={{ marginLeft: 36, display: 'grid', gridTemplateColumns: '24px 1fr', columnGap: 12, alignItems: 'start', padding: '10px 12px', background: '#ffffff', borderRadius: 6, border: '1px solid #cbd5e1' }}>
                    <input
                      type="checkbox"
                      id="featureItwCountAsTag"
                      checked={featureItwCountAsTag}
                      onChange={(e) => setFeatureItwCountAsTag(e.target.checked)}
                      style={{ marginTop: 2 }}
                    />
                    <label htmlFor="featureItwCountAsTag" style={{ cursor: 'pointer', margin: 0 }}>
                      <strong style={{ fontSize: '0.9em', color: '#1e293b' }}>ITW-Schichten als Tagschicht zählen</strong>
                      <div style={{ fontSize: '0.85em', color: '#64748b', marginTop: 2 }}>
                        Wenn aktiviert, werden eingeteilte ITW-Schichten dieser Abteilung in der Tag/Nacht-Waage und beim Tag-Überhang am Jahresende als Tagschichten mitgezählt.
                      </div>
                    </label>
                  </div>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '24px 1fr', columnGap: 12, alignItems: 'start' }}>
                <input
                  type="checkbox"
                  id="featureDynamicNightQuota"
                  checked={featureDynamicNightQuota}
                  onChange={(e) => setFeatureDynamicNightQuota(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <label htmlFor="featureDynamicNightQuota" style={{ cursor: 'pointer', margin: 0 }}>
                  <strong>Dynamische Nachtdienstquote (Tag/Nacht-Waage)</strong>
                  <div style={{ fontSize: '0.85em', color: '#666', marginTop: 2 }}>
                    Berechnet das Tag-/Nacht-Verhältnis pro Abteilung dynamisch aus dem tatsächlichen RTW-/NEF-Jahresbedarf statt starr 50/50 (inkl. individuellem Jahres-Nachtdienstsoll im Tooltip und in „Wer ist dran?“). ITW-Dienste zählen weiterhin als Tag-Dienste und reduzieren nicht das Nachtdienst-Soll.
                  </div>
                </label>
              </div>

              <div style={{ padding: '12px 16px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '24px 1fr', columnGap: 12, alignItems: 'start' }}>
                  <input
                    type="checkbox"
                    id="featurePrevShiftWarning"
                    checked={featurePrevShiftWarning}
                    onChange={(e) => setFeaturePrevShiftWarning(e.target.checked)}
                    style={{ marginTop: 2 }}
                  />
                  <label htmlFor="featurePrevShiftWarning" style={{ cursor: 'pointer', margin: 0 }}>
                    <strong>Vorschicht-Warnung (nur RTW)</strong>
                    <div style={{ fontSize: '0.85em', color: '#666', marginTop: 2 }}>
                      Warnt beim Einteilen auf einen RTW, wenn der Kollege bereits in seiner Vorschicht auf einem RTW eingeteilt war. Gilt nicht für NEF (Blockbesetzung) oder ITW.
                    </div>
                  </label>
                </div>
                {featurePrevShiftWarning && (
                  <div style={{ marginLeft: 36, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8, padding: '10px 12px', background: '#ffffff', borderRadius: 6, border: '1px solid #cbd5e1' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.88em', color: '#1e293b' }}>
                      <input type="checkbox" checked={prevShiftWarnNachtTag} onChange={(e) => setPrevShiftWarnNachtTag(e.target.checked)} />
                      <span>Nacht → Tag</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.88em', color: '#1e293b' }}>
                      <input type="checkbox" checked={prevShiftWarnNachtNacht} onChange={(e) => setPrevShiftWarnNachtNacht(e.target.checked)} />
                      <span>Nacht → Nacht</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.88em', color: '#1e293b' }}>
                      <input type="checkbox" checked={prevShiftWarnTagTag} onChange={(e) => setPrevShiftWarnTagTag(e.target.checked)} />
                      <span>Tag → Tag</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.88em', color: '#1e293b' }}>
                      <input type="checkbox" checked={prevShiftWarnTagNacht} onChange={(e) => setPrevShiftWarnTagNacht(e.target.checked)} />
                      <span>Tag → Nacht</span>
                    </label>
                  </div>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '24px 1fr', columnGap: 12, alignItems: 'start' }}>
                <input
                  type="checkbox"
                  id="featureAutoUe50"
                  checked={featureAutoUe50}
                  onChange={(e) => setFeatureAutoUe50(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <label htmlFor="featureAutoUe50" style={{ cursor: 'pointer', margin: 0 }}>
                  <strong>Automatische Ü50-Berechnung</strong>
                  <div style={{ fontSize: '0.85em', color: '#666', marginTop: 2 }}>
                    Errechnet taggenau den 50. Geburtstag der Kollegen, nimmt sie ab diesem Zeitpunkt automatisch aus der regulären RTW-Berechnung und erinnert RTW-Planer 35 Tage im Voraus an die Entscheidung über den Ü50-Unterstützerstatus.
                  </div>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* KATEGORIE: ITW */}
        {activeCategory === 'itw' && itwFeatureEnabled && (
          <div>
            {/* ITW Vorplanungsjahr */}
            <div style={{ padding: 14, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <div>
                <strong style={{ fontSize: '1.05em', color: '#1e293b' }}>Aktuelles Vorplanungsjahr</strong>
                <div style={{ fontSize: '0.85em', color: '#64748b', marginTop: 3 }}>
                  Legt fest, welches Jahr beim Öffnen der ITW-Vorplanung standardmäßig aktiv ist.
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  onClick={() => setItwVorplanungYear(prev => prev - 1)}
                  style={{ padding: '6px 12px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: 4, cursor: 'pointer', fontWeight: 'bold' }}
                >
                  &lt;
                </button>
                <input
                  type="number"
                  value={itwVorplanungYear}
                  onChange={e => setItwVorplanungYear(Number(e.target.value))}
                  style={{ width: 80, padding: '6px 8px', textAlign: 'center', fontWeight: 'bold', fontSize: '15px', borderRadius: 4, border: '1px solid #cbd5e1' }}
                />
                <button
                  onClick={() => setItwVorplanungYear(prev => prev + 1)}
                  style={{ padding: '6px 12px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: 4, cursor: 'pointer', fontWeight: 'bold' }}
                >
                  &gt;
                </button>
              </div>
            </div>

            {/* ITW Abteilungs-Rotation */}
            <div style={{ marginTop: 24, borderTop: '1px solid #eee', paddingTop: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <h3 style={{ margin: 0 }}>ITW Abteilungs-Rotation (Phasen-Loop)</h3>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={() => {
                      setItwRotationPhases(prev => [
                        ...prev,
                        { fzf1: '1. Abteilung', fzf2: '2. Abteilung', maschinist: '3. Abteilung' }
                      ]);
                    }}
                    style={{ padding: '6px 12px', fontSize: '0.85em', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 4, cursor: 'pointer' }}
                  >
                    + Phase hinzufügen
                  </button>
                  <button
                    onClick={() => {
                      setItwRotationPhases([
                        { fzf1: '1. Abteilung', fzf2: '2. Abteilung', maschinist: '3. Abteilung' },
                        { fzf1: '3. Abteilung', fzf2: '1. Abteilung', maschinist: '2. Abteilung' },
                        { fzf1: '2. Abteilung', fzf2: '3. Abteilung', maschinist: '1. Abteilung' },
                      ]);
                    }}
                    style={{ padding: '6px 12px', fontSize: '0.85em', background: '#f3f4f6', color: '#374151', border: '1px solid #d1d5db', borderRadius: 4, cursor: 'pointer' }}
                  >
                    Standard-Rotation (3 Phasen)
                  </button>
                </div>
              </div>
              <p style={{ marginTop: 0, color: '#666', fontSize: '0.9em' }}>
                Definiere hier die Abteilungs-Zuordnung für die 3 Positionen (Fahrzeugführer 1, Fahrzeugführer 2, Maschinist) im Rotationszyklus. Dieser Zyklus rotiert über die Phasen in der ITW Vorplanung.
              </p>

              <table className={styles.table} style={{ marginBottom: 16 }}>
                <thead>
                  <tr className={styles.thead}>
                    <th style={{ width: 140, textAlign: 'left' }}>Phase im Loop</th>
                    <th style={{ textAlign: 'left' }}>Fahrzeugführer 1</th>
                    <th style={{ textAlign: 'left' }}>Fahrzeugführer 2</th>
                    <th style={{ textAlign: 'left' }}>Maschinist</th>
                    <th style={{ width: 80, textAlign: 'center' }}>Aktion</th>
                  </tr>
                </thead>
                <tbody className={styles.tbody}>
                  {itwRotationPhases.map((phase, pIdx) => {
                    const getDeptStyle = (dept: string) => {
                      if (dept === '1. Abteilung') return { background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca' };
                      if (dept === '2. Abteilung') return { background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' };
                      if (dept === '3. Abteilung') return { background: '#f0fdf4', color: '#15803d', border: '1px solid #bbf7d0' };
                      return { background: '#f9fafb', color: '#374151', border: '1px solid #e5e7eb' };
                    };

                    return (
                      <tr key={pIdx} className={styles.row}>
                        <td style={{ fontWeight: 600 }}>
                          Phase {pIdx + 1}
                        </td>
                        <td>
                          <select
                            value={phase.fzf1}
                            onChange={e => {
                              const v = e.target.value;
                              setItwRotationPhases(prev => prev.map((item, idx) => idx === pIdx ? { ...item, fzf1: v } : item));
                            }}
                            style={{ ...getDeptStyle(phase.fzf1), padding: '4px 8px', borderRadius: 4, fontWeight: 600 }}
                          >
                            {departments.map(d => (
                              <option key={d} value={d}>{d}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <select
                            value={phase.fzf2}
                            onChange={e => {
                              const v = e.target.value;
                              setItwRotationPhases(prev => prev.map((item, idx) => idx === pIdx ? { ...item, fzf2: v } : item));
                            }}
                            style={{ ...getDeptStyle(phase.fzf2), padding: '4px 8px', borderRadius: 4, fontWeight: 600 }}
                          >
                            {departments.map(d => (
                              <option key={d} value={d}>{d}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <select
                            value={phase.maschinist}
                            onChange={e => {
                              const v = e.target.value;
                              setItwRotationPhases(prev => prev.map((item, idx) => idx === pIdx ? { ...item, maschinist: v } : item));
                            }}
                            style={{ ...getDeptStyle(phase.maschinist), padding: '4px 8px', borderRadius: 4, fontWeight: 600 }}
                          >
                            {departments.map(d => (
                              <option key={d} value={d}>{d}</option>
                            ))}
                          </select>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            disabled={itwRotationPhases.length <= 1}
                            onClick={() => {
                              setItwRotationPhases(prev => prev.filter((_, idx) => idx !== pIdx));
                            }}
                            style={{
                              padding: '2px 8px',
                              fontSize: '0.8em',
                              background: itwRotationPhases.length <= 1 ? '#e5e7eb' : '#fee2e2',
                              color: itwRotationPhases.length <= 1 ? '#9ca3af' : '#dc2626',
                              border: 'none',
                              borderRadius: 4,
                              cursor: itwRotationPhases.length <= 1 ? 'not-allowed' : 'pointer'
                            }}
                            title="Phase löschen"
                          >
                            Löschen
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {/* ITW Schichtfolgen (Phasen-Rotation) */}
            <div style={{ marginTop: 24, borderTop: '1px solid #eee', paddingTop: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <div>
                  <h3 style={{ margin: 0 }}>ITW Schichtfolgen (21-Tage-Rotation)</h3>
                  <p style={{ margin: '4px 0 0 0', color: '#666', fontSize: '0.9em' }}>
                    Die Einstellungen gelten global für alle Abteilungen. Für jeden der 21 Tage wählst du die jeweils zuständige Abteilung für die beiden zu besetzenden Positionen (Pos 1: Fahrzeugführer, Pos 2: Maschinist).
                  </p>
                </div>
              </div>

              <div style={{ marginTop: 16 }}>
                <div style={{ overflowX: 'auto', border: '1px solid #e5e7eb', borderRadius: 8, background: '#fff' }}>
                  <table className={styles.table} style={{ marginBottom: 0, minWidth: 1200 }}>
                    <thead>
                      <tr className={styles.thead}>
                        <th style={{ width: 140, position: 'sticky', left: 0, background: 'white', zIndex: 2, textAlign: 'left' }}>
                          Gültig ab
                        </th>
                        <th style={{ width: 45, position: 'sticky', left: 140, background: 'white', zIndex: 2, textAlign: 'center', fontSize: '11px', color: '#666' }}>
                          Pos
                        </th>
                        {Array.from({ length: 21 }).map((_, i) => (
                          <th key={i} style={{ minWidth: 62, textAlign: 'center', padding: '6px 2px' }}>
                            <div style={{ fontSize: '11px', fontWeight: 600 }}>T{i + 1}</div>
                          </th>
                        ))}
                        <th style={{ width: 50, textAlign: 'center' }}>#</th>
                      </tr>
                    </thead>
                    <tbody className={styles.tbody}>
                      {itwPatternSeqs.length === 0 && (
                        <tr>
                          <td colSpan={24} style={{ textAlign: 'center', padding: 24, color: '#999', fontStyle: 'italic' }}>
                            Keine ITW-Schichtfolgen definiert. Klicke auf "Schichtfolgen bearbeiten" und "+ Folge hinzufügen".
                          </td>
                        </tr>
                      )}
                      {itwPatternSeqs.map((s, mainIdx) => {
                        const isSelected = selectedItwPatternIndex === mainIdx;
                        const pattern = s.pattern || [];

                        return (
                          <tr 
                            key={`${s.startDate}_${mainIdx}`} 
                            className={[styles.row, isSelected ? styles.selected : ''].filter(Boolean).join(' ')} 
                            onClick={() => setSelectedItwPatternIndex(prev => prev === mainIdx ? null : mainIdx)}
                          >
                            <td style={{ position: 'sticky', left: 0, background: isSelected ? '#eff6ff' : 'white', zIndex: 1, verticalAlign: 'middle' }}>
                              <input 
                                type="date" 
                                value={s.startDate} 
                                disabled={!editingItwPatterns}
                                style={{ width: '100%', padding: '4px 6px', borderRadius: 4, border: '1px solid #ccc' }}
                                onChange={e => {
                                  if (!editingItwPatterns) return;
                                  const v = e.target.value;
                                  setItwPatternSeqs(prev => prev.map((x, i) => i === mainIdx ? { ...x, startDate: v } : x).sort((a, b) => a.startDate.localeCompare(b.startDate)));
                                }} 
                              />
                            </td>
                            <td style={{ position: 'sticky', left: 140, background: isSelected ? '#eff6ff' : 'white', zIndex: 1, verticalAlign: 'middle', textAlign: 'center' }}>
                              <div style={{ fontSize: '10px', fontWeight: 700, color: '#374151', lineHeight: '24px' }}>FzF</div>
                              <div style={{ fontSize: '10px', fontWeight: 700, color: '#6b7280', lineHeight: '24px' }}>Ma</div>
                            </td>
                            {Array.from({ length: 21 }).map((_, i) => {
                              const info = getOffsetDateInfo(s.startDate, i);
                              const daySlot = pattern[i] || { fzf: '', maschinist: '' };
                              const fzfStyle = getDeptBadgeStyle(daySlot.fzf);
                              const maschStyle = getDeptBadgeStyle(daySlot.maschinist);

                              return (
                                <td key={i} style={{ padding: '4px 2px', textAlign: 'center', background: info?.isWeekend ? '#fafafa' : undefined }}>
                                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                                    <div style={{ fontSize: '10px', color: info?.isWeekend ? '#c5221f' : '#6b7280', fontWeight: info?.isWeekend ? 700 : 500 }}>
                                      {info ? `${info.weekdayStr} ${info.dateStr}` : `T${i + 1}`}
                                    </div>
                                    
                                    {/* Pos 1: Fahrzeugführer */}
                                    <select
                                      value={daySlot.fzf || ''}
                                      disabled={!editingItwPatterns}
                                      title={`Tag ${i + 1} - Pos 1 (Fahrzeugführer): ${deptCodeToLabel(daySlot.fzf) || 'Keine Besetzung'}`}
                                      style={{
                                        width: 56,
                                        padding: '2px 1px',
                                        fontSize: '11px',
                                        fontWeight: daySlot.fzf ? 700 : 400,
                                        textAlign: 'center',
                                        borderRadius: 4,
                                        ...fzfStyle
                                      }}
                                      onChange={e => {
                                        if (!editingItwPatterns) return;
                                        const val = normalizeDeptCode(e.target.value);
                                        setItwPatternSeqs(prev => prev.map((x, j) => {
                                          if (j !== mainIdx) return x;
                                          const next = [...(x.pattern || [])];
                                          while (next.length <= i) next.push({ fzf: '', maschinist: '' });
                                          next[i] = { ...next[i], fzf: val };
                                          return { ...x, pattern: next };
                                        }));
                                      }}
                                    >
                                      <option value="">–</option>
                                      <option value="1">1. Abt</option>
                                      <option value="2">2. Abt</option>
                                      <option value="3">3. Abt</option>
                                    </select>

                                    {/* Pos 2: Maschinist */}
                                    <select
                                      value={daySlot.maschinist || ''}
                                      disabled={!editingItwPatterns}
                                      title={`Tag ${i + 1} - Pos 2 (Maschinist): ${deptCodeToLabel(daySlot.maschinist) || 'Keine Besetzung'}`}
                                      style={{
                                        width: 56,
                                        padding: '2px 1px',
                                        fontSize: '11px',
                                        fontWeight: daySlot.maschinist ? 700 : 400,
                                        textAlign: 'center',
                                        borderRadius: 4,
                                        ...maschStyle
                                      }}
                                      onChange={e => {
                                        if (!editingItwPatterns) return;
                                        const val = normalizeDeptCode(e.target.value);
                                        setItwPatternSeqs(prev => prev.map((x, j) => {
                                          if (j !== mainIdx) return x;
                                          const next = [...(x.pattern || [])];
                                          while (next.length <= i) next.push({ fzf: '', maschinist: '' });
                                          next[i] = { ...next[i], maschinist: val };
                                          return { ...x, pattern: next };
                                        }));
                                      }}
                                    >
                                      <option value="">–</option>
                                      <option value="1">1. Abt</option>
                                      <option value="2">2. Abt</option>
                                      <option value="3">3. Abt</option>
                                    </select>
                                  </div>
                                </td>
                              );
                            })}
                            <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                              {isSelected ? '✓' : ''}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {editingItwPatterns ? (
                  <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button
                      onClick={() => {
                        const defaultRot = getDefault3WeekRotation();
                        setItwPatternSeqs(prev => [...prev, {
                          startDate: new Date().toISOString().slice(0, 10),
                          pattern: defaultRot
                        }].sort((a, b) => a.startDate.localeCompare(b.startDate)));
                        setSelectedItwPatternIndex(itwPatternSeqs.length);
                      }}
                      style={{ padding: '6px 12px', fontSize: '0.85em', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 4, cursor: 'pointer' }}
                    >
                      + Folge hinzufügen
                    </button>
                    {selectedItwPatternIndex !== null && (
                      <>
                        <button
                          onClick={() => {
                            const defaultRot = getDefault3WeekRotation();
                            setItwPatternSeqs(prev => prev.map((x, i) => i === selectedItwPatternIndex ? { ...x, pattern: defaultRot } : x));
                          }}
                          style={{ padding: '6px 12px', fontSize: '0.85em', background: '#f3f4f6', color: '#374151', border: '1px solid #d1d5db', borderRadius: 4, cursor: 'pointer' }}
                          title="Woche 1: Abt 1 & 2, Woche 2: Abt 2 & 3, Woche 3: Abt 3 & 1"
                        >
                          Standard 3-Wochen-Rotation einfüllen
                        </button>
                        <button
                          onClick={() => {
                            setItwPatternSeqs(prev => prev.map((x, i) => i === selectedItwPatternIndex ? { ...x, pattern: Array(21).fill({ fzf: '', maschinist: '' }) } : x));
                          }}
                          style={{ padding: '6px 12px', fontSize: '0.85em', background: '#f3f4f6', color: '#374151', border: '1px solid #d1d5db', borderRadius: 4, cursor: 'pointer' }}
                        >
                          Tage leeren
                        </button>
                        <button
                          onClick={() => {
                            setItwPatternSeqs(prev => prev.filter((_, i) => i !== selectedItwPatternIndex));
                            setSelectedItwPatternIndex(null);
                          }}
                          style={{ padding: '6px 12px', fontSize: '0.85em', background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: 4, cursor: 'pointer' }}
                        >
                          Folge löschen
                        </button>
                      </>
                    )}
                    <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                      <button 
                        onClick={async () => { 
                          try { 
                            const payload = (itwPatternSeqs || []).map(s => ({ 
                              startDate: s.startDate, 
                              department: 'global',
                              pattern: serializeItwDaySlots(s.pattern || [])
                            })); 
                            await (window as any).api.setItwPatterns?.(payload); 
                            window.dispatchEvent(new CustomEvent('itw-patterns-updated'));
                          } catch { } finally { 
                            setEditingItwPatterns(false); 
                            setOriginalItwPatterns(null); 
                          } 
                        }}
                        style={{ padding: '6px 16px', fontWeight: 600, background: '#16a34a', color: 'white', border: 'none', borderRadius: 4, cursor: 'pointer' }}
                      >
                        Speichern
                      </button>
                      <button 
                        onClick={() => { 
                          if (originalItwPatterns) setItwPatternSeqs(originalItwPatterns); 
                          setOriginalItwPatterns(null); 
                          setEditingItwPatterns(false); 
                          setSelectedItwPatternIndex(null); 
                        }}
                        style={{ padding: '6px 12px', borderRadius: 4, border: '1px solid #ccc', cursor: 'pointer' }}
                      >
                        Abbrechen
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                    <button 
                      onClick={() => { 
                        setEditingItwPatterns(true); 
                        setOriginalItwPatterns(JSON.parse(JSON.stringify(itwPatternSeqs))); 
                      }} 
                      style={{ padding: '8px 16px', fontWeight: 600, background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 4, cursor: 'pointer' }}
                    >
                      Schichtfolgen bearbeiten
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* KATEGORIE: QUALIFIKATIONEN */}
        {activeCategory === 'qualifications' && (
          <div>
            {/* HLFB Regel Zuordnung & Prozentzahl */}
            <div style={{ marginBottom: 16, padding: 12, backgroundColor: '#f8f9fa', borderRadius: 6, border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <strong style={{ minWidth: 250 }}>Qualifikation für FzF HLF-B:</strong>
                <select
                  value={hlfbQualificationType}
                  onChange={e => setHlfbQualificationType(e.target.value)}
                  style={{ flex: 1, maxWidth: 400 }}
                >
                  {qualificationTypes.filter(qt => qt.active).map(qt => (
                    <option key={qt.id} value={qt.name}>{qt.name}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <strong style={{ minWidth: 250 }}>HLF-B Gewichtung (%):</strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={hlfbPercentage}
                    onChange={e => {
                      const val = Number(e.target.value);
                      setHlfbPercentage(isNaN(val) ? 75 : Math.max(0, Math.min(100, val)));
                    }}
                    style={{ width: 80, padding: '6px 8px', borderRadius: 4, border: '1px solid #cbd5e1' }}
                  />
                  <span>%</span>
                  <span style={{ fontSize: '0.85em', color: '#666', marginLeft: 8 }}>
                    (Standard: 75%)
                  </span>
                </div>
              </div>
              <p style={{ margin: '8px 0 0', fontSize: '0.9em', color: '#666' }}>
                Personen mit dieser Qualifikation werden in der Anwesenheitsauswertung mit {hlfbPercentage}% gewichtet (Faktor {(hlfbPercentage / 100).toLocaleString('de-DE')}, statt 100%).
              </p>
            </div>

            {/* Ü50 Zuordnung (keine Soll/Ist-Berechnung) */}
            <div style={{ marginBottom: 16, padding: 12, backgroundColor: '#fff3cd', borderRadius: 6, border: '1px solid #ffc107' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <strong style={{ minWidth: 250 }}>Qualifikation für Ü50 (wie Azubi):</strong>
                <select
                  value={ue50QualificationType}
                  onChange={e => setUe50QualificationType(e.target.value)}
                  style={{ flex: 1, maxWidth: 400 }}
                >
                  {qualificationTypes.filter(qt => qt.active).map(qt => (
                    <option key={qt.id} value={qt.name}>{qt.name}</option>
                  ))}
                </select>
              </label>
              <p style={{ margin: '8px 0 0', fontSize: '0.9em', color: '#856404' }}>
                Personen mit dieser Qualifikation haben <strong>keine Soll/Ist-Berechnung</strong> (wie Azubis), werden aber <strong style={{ color: '#dc3545' }}>rot</strong> im Kontrollfeld angezeigt. Alle anderen Qualifikationen bleiben gültig.
              </p>
            </div>

            {/* LPAL Zuordnung (zusätzlich zu Ü50, orange Markierung) */}
            <div style={{ marginBottom: 16, padding: 12, backgroundColor: '#fff4e6', borderRadius: 6, border: '1px solid #fd7e14' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <strong style={{ minWidth: 250 }}>Qualifikation für LPAL (zusätzlich zu Ü50):</strong>
                <select
                  value={lpalQualificationType}
                  onChange={e => setLpalQualificationType(e.target.value)}
                  style={{ flex: 1, maxWidth: 400 }}
                >
                  {qualificationTypes.filter(qt => qt.active).map(qt => (
                    <option key={qt.id} value={qt.name}>{qt.name}</option>
                  ))}
                </select>
              </label>
              <p style={{ margin: '8px 0 0', fontSize: '0.9em', color: '#a04a00' }}>
                Personen mit dieser Qualifikation werden wie Ü50 ohne Soll/Ist-Berechnung behandelt und im Kontrollfeld <strong style={{ color: '#fd7e14' }}>orange</strong> markiert.
              </p>
            </div>

            {/* Taucher Zuordnung (blauer Strich rechts am Namen) */}
            <div style={{ marginBottom: 16, padding: 12, backgroundColor: featureTaucher ? '#ebf5ff' : '#f8fafc', borderRadius: 6, border: featureTaucher ? '1px solid #1976d2' : '1px solid #cbd5e1', opacity: featureTaucher ? 1 : 0.7 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <strong style={{ minWidth: 250 }}>Qualifikation für Fachgruppe (blauer Seitenstrich):</strong>
                <select
                  value={taucherQualificationType}
                  onChange={e => setTaucherQualificationType(e.target.value)}
                  disabled={!featureTaucher}
                  style={{ flex: 1, maxWidth: 400 }}
                >
                  {qualificationTypes.filter(qt => qt.active).map(qt => (
                    <option key={qt.id} value={qt.name}>{qt.name}</option>
                  ))}
                </select>
              </label>
              <p style={{ margin: '8px 0 0', fontSize: '0.9em', color: featureTaucher ? '#1565c0' : '#64748b' }}>
                {featureTaucher ? (
                  <>Personen mit dieser Qualifikation erhalten im Kontrollkasten und Dienstplan einen <strong style={{ color: '#1976d2' }}>blauen Strich</strong> an der rechten Seite ihres Namens zur schnellen Übersicht der jeweiligen Fachgruppe.</>
                ) : (
                  <><em>Hinweis: Das Feature „Fachgruppen-Kennzeichnung“ ist aktuell unter <strong>Features</strong> deaktiviert.</em></>
                )}
              </p>
            </div>

            {/* Rettungsdienst Grundqualifikation Zuordnung */}
            <div style={{ marginBottom: 16, padding: 12, backgroundColor: '#d1ecf1', borderRadius: 6, border: '1px solid #17a2b8' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <strong style={{ minWidth: 250 }}>Grundqualifikation (Rettungsdienst):</strong>
                <select
                  value={rettungsdienstQualificationType}
                  onChange={e => setRettungsdienstQualificationType(e.target.value)}
                  style={{ flex: 1, maxWidth: 400 }}
                >
                  {qualificationTypes.filter(qt => qt.active).map(qt => (
                    <option key={qt.id} value={qt.name}>{qt.name}</option>
                  ))}
                </select>
              </label>
              <p style={{ margin: '8px 0 0', fontSize: '0.9em', color: '#0c5460' }}>
                Definiert die <strong>Basis-Qualifikation</strong>, die eine Person benötigt, um überhaupt im Dienstplan angezeigt zu werden.
              </p>
            </div>

            {/* Qualifikationsverwaltung */}
            <div style={{ marginTop: 24, paddingTop: 12 }}>
              <h3>Qualifikationsverwaltung</h3>

              <table className={styles.table}>
                <thead>
                  <tr className={styles.thead}>
                    <th>Name</th>
                    <th>Beschreibung</th>
                    <th>Kategorie</th>
                    <th className={styles.center} style={{ width: 90 }}>Aktion</th>
                  </tr>
                </thead>
                <tbody className={styles.tbody}>
                  {qualificationTypes.map(qt => (
                    <tr key={qt.id} className={[styles.row, selectedQualificationTypeId === qt.id ? styles.selected : ''].filter(Boolean).join(' ')} onClick={() => setSelectedQualificationTypeId(prev => prev === qt.id ? null : qt.id)}>
                      <td>
                        {editingQualificationTypes ? (
                          <input
                            ref={el => {
                              if (newlyAddedQualId === qt.id && el) {
                                el.focus();
                                setNewlyAddedQualId(null);
                              }
                            }}
                            value={qt.name}
                            onChange={e => setQualificationTypes(prev => prev.map(x => x.id === qt.id ? { ...x, name: e.target.value } : x))}
                            style={{
                              borderColor: (!qt.name || qt.name.trim() === '') ? '#ff4444' : '#ddd',
                              backgroundColor: (!qt.name || qt.name.trim() === '') ? '#fff5f5' : 'white',
                              padding: '4px 6px',
                              height: 28,
                              boxSizing: 'border-box'
                            }}
                            placeholder="Name erforderlich"
                          />
                        ) : qt.name}
                      </td>
                      <td>
                        {editingQualificationTypes ? (
                          <input value={qt.description || ''}
                            onChange={e => setQualificationTypes(prev => prev.map(x => x.id === qt.id ? { ...x, description: e.target.value } : x))}
                            style={{ padding: '4px 6px', height: 28, boxSizing: 'border-box' }} />
                        ) : (qt.description || '')}
                      </td>
                      <td>
                        {editingQualificationTypes ? (
                          <select value={qt.category}
                            onChange={e => setQualificationTypes(prev => prev.map(x => x.id === qt.id ? { ...x, category: e.target.value } : x))}
                            style={{ padding: '4px 6px', height: 28, boxSizing: 'border-box' }}>
                            {qualificationCategories.map(cat => (
                              <option key={cat} value={cat}>{cat}</option>
                            ))}
                          </select>
                        ) : qt.category}
                      </td>
                      <td className={styles.center}>
                        <button onClick={() => {
                          if (confirm(`Qualifikation "${qt.name}" löschen?`)) {
                            setQualificationTypes(prev => prev.filter(x => x.id !== qt.id));
                          }
                        }}
                          disabled={!editingQualificationTypes}
                          style={{ color: '#cc0000', background: 'none', border: 'none', cursor: editingQualificationTypes ? 'pointer' : 'default' }}>
                          ✗
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                {!editingQualificationTypes && (
                  <button onClick={() => {
                    setEditingQualificationTypes(true);
                    setOriginalQualificationTypes([...qualificationTypes]);
                  }}>
                    Bearbeiten
                  </button>
                )}

                {editingQualificationTypes && (
                  <>
                    <button onClick={() => {
                      // Abbrechen
                      setQualificationTypes(originalQualificationTypes ? [...originalQualificationTypes] : []);
                      setEditingQualificationTypes(false);
                      setSelectedQualificationTypeId(null);
                      setNewlyAddedQualId(null);
                      setOriginalQualificationTypes(null);
                    }}>
                      Abbrechen
                    </button>

                    <button onClick={() => {
                      // Neue Qualifikation hinzufügen
                      const newId = Math.max(0, ...qualificationTypes.map(qt => qt.id)) + 1;
                      const newSort = Math.max(0, ...qualificationTypes.map(qt => qt.sort)) + 1;
                      setQualificationTypes(prev => [...prev, {
                        id: newId,
                        name: '',
                        description: '',
                        category: qualificationCategories[0] || 'Sonstiges',
                        active: true,
                        sort: newSort
                      }]);
                      setSelectedQualificationTypeId(newId);
                      setNewlyAddedQualId(newId);
                    }}>
                      Neue Qualifikation
                    </button>
                  </>
                )}
              </div>

              <div style={{ marginTop: 20, paddingTop: 12, borderTop: '1px solid #dbe7ff' }}>
                <h3>Kategorienverwaltung</h3>
                <div style={{ marginTop: 12 }}>
                  <table className={styles.table}>
                    <thead>
                      <tr className={styles.thead}>
                        <th>Kategorie</th>
                        <th className={styles.center} style={{ width: 110 }}>Aktion</th>
                      </tr>
                    </thead>
                    <tbody className={styles.tbody}>
                      {qualificationCategories.map((cat, index) => (
                        <tr key={`${cat}-${index}`} className={styles.row}>
                          <td>
                            {editingQualificationCategories ? (
                              <input
                                value={cat}
                                onChange={e => {
                                  const next = e.target.value;
                                  setQualificationCategories(prev => prev.map((c, i) => i === index ? next : c));
                                  setQualificationTypes(prev => prev.map(qt => qt.category === cat ? { ...qt, category: next } : qt));
                                }}
                                placeholder="Kategoriename"
                                style={{ maxWidth: 320 }}
                              />
                            ) : (
                              cat
                            )}
                          </td>
                          <td className={styles.center}>
                            <button
                              type="button"
                              onClick={() => {
                                if (!editingQualificationCategories) return;
                                if (qualificationCategories.length <= 1) {
                                  alert('Mindestens eine Kategorie muss bestehen bleiben.');
                                  return;
                                }
                                const fallbackCategory = qualificationCategories.find((_, i) => i !== index) || 'Sonstiges';
                                if (!confirm(`Kategorie "${cat}" löschen? Zugeordnete Qualifikationen werden auf "${fallbackCategory}" gesetzt.`)) {
                                  return;
                                }
                                setQualificationCategories(prev => prev.filter((_, i) => i !== index));
                                setQualificationTypes(prev => prev.map(qt => qt.category === cat ? { ...qt, category: fallbackCategory } : qt));
                              }}
                              disabled={!editingQualificationCategories}
                              style={{
                                color: '#cc0000',
                                background: 'none',
                                border: 'none',
                                cursor: editingQualificationCategories ? 'pointer' : 'default',
                                opacity: editingQualificationCategories ? 1 : 0.35
                              }}
                            >
                              ✗
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    {!editingQualificationCategories ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQualificationCategories(true);
                          setOriginalQualificationCategories([...qualificationCategories]);
                        }}
                      >
                        Kategorien bearbeiten
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const newCategoryBase = 'Neue Kategorie';
                            let newCategory = newCategoryBase;
                            let suffix = 2;
                            while (qualificationCategories.some(c => c.toLowerCase() === newCategory.toLowerCase())) {
                              newCategory = `${newCategoryBase} ${suffix}`;
                              suffix += 1;
                            }
                            setQualificationCategories(prev => [...prev, newCategory]);
                          }}
                        >
                          Neue Kategorie
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setQualificationCategories(originalQualificationCategories ? [...originalQualificationCategories] : [...defaultQualificationCategories]);
                            setEditingQualificationCategories(false);
                            setOriginalQualificationCategories(null);
                          }}
                        >
                          Abbrechen
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* KATEGORIE: ROLLEN & RECHTE */}
        {activeCategory === 'roles' && (
          <div>
            <h3>Rollen und Rechteverwaltung</h3>
            <p style={{ color: '#666', fontSize: 14, marginBottom: 16 }}>
              Erstellen Sie Rollen und legen Sie fest, welche Rechte (keine, lesen, lesen alle, schreiben) für jeden Bereich gelten.
            </p>

            <table className={styles.table}>
              <thead>
                <tr className={styles.thead}>
                  <th rowSpan={2}>Rollenname</th>
                  <th rowSpan={2}>Beschreibung</th>
                  <th className={styles.center} colSpan={2} style={{ background: '#e8f3ff' }}>Einteilung</th>
                  <th className={styles.center} colSpan={3} style={{ background: '#eef7e8' }}>Dienstplan</th>
                  <th className={styles.center} colSpan={2} style={{ background: '#fff7e6' }}>Werte</th>
                  <th className={styles.center} colSpan={1} style={{ background: '#f3ecff' }}>Personal</th>
                  <th className={styles.center} colSpan={1} style={{ background: '#e8fbf8' }}>Fahrzeuge</th>
                  <th className={styles.center} colSpan={1} style={{ background: '#ffecef' }}>Einstellungen</th>
                  <th className={styles.center} colSpan={1} style={{ background: '#f1f5f9' }}>Globale Kommentare</th>
                  <th className={styles.center} colSpan={1} style={{ background: '#fef2f2' }}>Individuelle Kommentare</th>
                  {itwFeatureEnabled && (
                    <>
                      <th className={styles.center} colSpan={3} style={{ background: '#e0f2fe' }}>ITW Vorplanung</th>
                      <th className={styles.center} colSpan={2} style={{ background: '#e0f7fa' }}>ITW Ärzte</th>
                      <th className={styles.center} colSpan={2} style={{ background: '#e8f5e9' }}>ITW Dienstplan</th>
                    </>
                  )}
                  <th className={styles.center} rowSpan={2} style={{ width: 90 }}>Aktion</th>
                </tr>
                <tr className={styles.thead}>
                  <th className={styles.center} style={{ background: '#e8f3ff' }}>Lesen</th>
                  <th className={styles.center} style={{ background: '#e8f3ff' }}>Schreiben</th>
                  <th className={styles.center} style={{ background: '#eef7e8' }}>Lesen</th>
                  <th className={styles.center} style={{ background: '#eef7e8' }}>Alle</th>
                  <th className={styles.center} style={{ background: '#eef7e8' }}>Schreiben</th>
                  <th className={styles.center} style={{ background: '#fff7e6' }}>Lesen</th>
                  <th className={styles.center} style={{ background: '#fff7e6' }}>Alle</th>
                  <th className={styles.center} style={{ background: '#f3ecff' }}>Schreiben</th>
                  <th className={styles.center} style={{ background: '#e8fbf8' }}>Schreiben</th>
                  <th className={styles.center} style={{ background: '#ffecef' }}>Schreiben</th>
                  <th className={styles.center} style={{ background: '#f1f5f9' }}>Schreiben</th>
                  <th className={styles.center} style={{ background: '#fef2f2' }}>Schreiben</th>
                  {itwFeatureEnabled && (
                    <>
                      <th className={styles.center} style={{ background: '#e0f2fe' }} title="ITW Vorplanung ansehen">Lesen</th>
                      <th className={styles.center} style={{ background: '#e0f2fe' }} title="Eigene Abteilung in ITW Vorplanung eintragen">Schreiben</th>
                      <th className={styles.center} style={{ background: '#e0f2fe' }} title="Alle Abteilungen in ITW Vorplanung eintragen">Alle</th>
                      <th className={styles.center} style={{ background: '#e0f7fa' }} title="Ärzte Vorplanung ansehen">Lesen</th>
                      <th className={styles.center} style={{ background: '#e0f7fa' }} title="Ärzte Vorplanung bearbeiten">Schreiben</th>
                      <th className={styles.center} style={{ background: '#e8f5e9' }} title="Nur sich selbst im ITW-Dienstplan sehen">Lesen</th>
                      <th className={styles.center} style={{ background: '#e8f5e9' }} title="Alle Kollegen und Ärzte im ITW-Dienstplan sehen">Alle</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className={styles.tbody}>
                {roles.map(role => (
                  <tr key={role.id} className={styles.row}>
                    <td>
                      <input
                        value={role.name}
                        onChange={e => setRoles(prev => prev.map(r => r.id === role.id ? { ...r, name: e.target.value } : r))}
                        style={{
                          borderColor: (!role.name || role.name.trim() === '') ? '#ff4444' : '#ddd',
                          backgroundColor: (!role.name || role.name.trim() === '') ? '#fff5f5' : 'white'
                        }}
                        placeholder="Rollenname erforderlich"
                      />
                    </td>
                    <td>
                      <input
                        value={role.description || ''}
                        onChange={e => setRoles(prev => prev.map(r => r.id === role.id ? { ...r, description: e.target.value } : r))}
                      />
                    </td>
                    <td className={styles.center} style={{ background: '#f6fbff' }}>
                      <input
                        type="checkbox"
                        checked={(role.permissions?.einteilung || 'none') === 'read'}
                        onChange={e => setRolePermission(role.id, 'einteilung', 'read', e.target.checked)}
                      />
                    </td>
                    <td className={styles.center} style={{ background: '#f6fbff' }}>
                      <input
                        type="checkbox"
                        checked={(role.permissions?.einteilung || 'none') === 'write'}
                        onChange={e => setRolePermission(role.id, 'einteilung', 'write', e.target.checked)}
                      />
                    </td>
                    <td className={styles.center} style={{ background: '#f6fcf3' }}>
                      <input
                        type="checkbox"
                        checked={(role.permissions?.dienstplan || 'none') === 'read'}
                        onChange={e => setRolePermission(role.id, 'dienstplan', 'read', e.target.checked)}
                      />
                    </td>
                    <td className={styles.center} style={{ background: '#f6fcf3' }}>
                      <input
                        type="checkbox"
                        checked={(role.permissions?.dienstplan || 'none') === 'read_all'}
                        onChange={e => setRolePermission(role.id, 'dienstplan', 'read_all', e.target.checked)}
                      />
                    </td>
                    <td className={styles.center} style={{ background: '#f6fcf3' }}>
                      <input
                        type="checkbox"
                        checked={(role.permissions?.dienstplan || 'none') === 'write'}
                        onChange={e => setRolePermission(role.id, 'dienstplan', 'write', e.target.checked)}
                      />
                    </td>
                    <td className={styles.center} style={{ background: '#fffdf6' }}>
                      <input
                        type="checkbox"
                        checked={(role.permissions?.werte || 'none') === 'read'}
                        onChange={e => setRolePermission(role.id, 'werte', 'read', e.target.checked)}
                      />
                    </td>
                    <td className={styles.center} style={{ background: '#fffdf6' }}>
                      <input
                        type="checkbox"
                        checked={(role.permissions?.werte || 'none') === 'read_all'}
                        onChange={e => setRolePermission(role.id, 'werte', 'read_all', e.target.checked)}
                      />
                    </td>
                    <td className={styles.center} style={{ background: '#fbf8ff' }}>
                      <input
                        type="checkbox"
                        checked={(role.permissions?.personal || 'none') === 'write'}
                        onChange={e => setRolePermission(role.id, 'personal', 'write', e.target.checked)}
                      />
                    </td>
                    <td className={styles.center} style={{ background: '#f3fdfa' }}>
                      <input
                        type="checkbox"
                        checked={(role.permissions?.fahrzeuge || 'none') === 'write'}
                        onChange={e => setRolePermission(role.id, 'fahrzeuge', 'write', e.target.checked)}
                      />
                    </td>
                    <td className={styles.center} style={{ background: '#fff6f8' }}>
                      <input
                        type="checkbox"
                        checked={(role.permissions?.einstellungen || 'none') === 'write'}
                        onChange={e => setRolePermission(role.id, 'einstellungen', 'write', e.target.checked)}
                      />
                    </td>
                    <td className={styles.center} style={{ background: '#f8fafc' }}>
                      <input
                        type="checkbox"
                        checked={(role.permissions?.kommentar_global || 'none') === 'write'}
                        onChange={e => setRolePermission(role.id, 'kommentar_global', 'write', e.target.checked)}
                      />
                    </td>
                    <td className={styles.center} style={{ background: '#fff7f7' }}>
                      <input
                        type="checkbox"
                        checked={(role.permissions?.kommentar_individuell || 'none') === 'write'}
                        onChange={e => setRolePermission(role.id, 'kommentar_individuell', 'write', e.target.checked)}
                      />
                    </td>
                    {itwFeatureEnabled && (
                      <>
                        <td className={styles.center} style={{ background: '#f0f9ff' }}>
                          <input
                            type="checkbox"
                            checked={(role.permissions?.itw_vorplanung || 'none') === 'read'}
                            onChange={e => setRolePermission(role.id, 'itw_vorplanung', 'read', e.target.checked)}
                            title="ITW Vorplanung ansehen"
                          />
                        </td>
                        <td className={styles.center} style={{ background: '#f0f9ff' }}>
                          <input
                            type="checkbox"
                            checked={(role.permissions?.itw_vorplanung || 'none') === 'write'}
                            onChange={e => setRolePermission(role.id, 'itw_vorplanung', 'write', e.target.checked)}
                            title="Eigene Abteilung in ITW Vorplanung eintragen"
                          />
                        </td>
                        <td className={styles.center} style={{ background: '#f0f9ff' }}>
                          <input
                            type="checkbox"
                            checked={(role.permissions?.itw_vorplanung || 'none') === 'write_all'}
                            onChange={e => setRolePermission(role.id, 'itw_vorplanung', 'write_all', e.target.checked)}
                            title="Alle Abteilungen in ITW Vorplanung eintragen"
                          />
                        </td>
                        <td className={styles.center} style={{ background: '#f0fdfa' }}>
                          <input
                            type="checkbox"
                            checked={(role.permissions?.itw_aerzte || 'none') === 'read'}
                            onChange={e => setRolePermission(role.id, 'itw_aerzte', 'read', e.target.checked)}
                            title="Ärzte Vorplanung ansehen"
                          />
                        </td>
                        <td className={styles.center} style={{ background: '#f0fdfa' }}>
                          <input
                            type="checkbox"
                            checked={(role.permissions?.itw_aerzte || 'none') === 'write'}
                            onChange={e => setRolePermission(role.id, 'itw_aerzte', 'write', e.target.checked)}
                            title="Ärzte Vorplanung bearbeiten"
                          />
                        </td>
                        <td className={styles.center} style={{ background: '#f6fcf3' }}>
                          <input
                            type="checkbox"
                            checked={(role.permissions?.itw_dienstplan || 'none') === 'read'}
                            onChange={e => setRolePermission(role.id, 'itw_dienstplan', 'read', e.target.checked)}
                            title="Nur sich selbst im ITW-Dienstplan sehen"
                          />
                        </td>
                        <td className={styles.center} style={{ background: '#f6fcf3' }}>
                          <input
                            type="checkbox"
                            checked={(role.permissions?.itw_dienstplan || 'none') === 'read_all'}
                            onChange={e => setRolePermission(role.id, 'itw_dienstplan', 'read_all', e.target.checked)}
                            title="Alle Kollegen und Ärzte im ITW-Dienstplan sehen"
                          />
                        </td>
                      </>
                    )}
                    <td className={styles.center}>
                      <button
                        onClick={() => {
                          if (confirm(`Rolle "${role.name}" löschen?`)) {
                            setRoles(prev => prev.filter(r => r.id !== role.id));
                            setAddedRoleIds(prev => prev.filter(id => id !== role.id));
                          }
                        }}
                        style={{ color: '#cc0000', background: 'none', border: 'none', cursor: 'pointer' }}
                      >
                        ✗
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button onClick={() => {
                const newId = Math.max(0, ...roles.map(r => r.id)) + 1;
                const defaultPermissions: Record<string, 'none' | 'read' | 'read_all' | 'write' | 'write_all'> = {
                  einteilung: 'none',
                  dienstplan: 'none',
                  werte: 'none',
                  personal: 'none',
                  fahrzeuge: 'none',
                  einstellungen: 'none',
                  kommentar_global: 'none',
                  kommentar_individuell: 'none',
                  itw: 'none',
                  itw_vorplanung: 'none',
                  itw_aerzte: 'none',
                  itw_dienstplan: 'none'
                };
                setRoles(prev => [...prev, {
                  id: newId,
                  name: 'Neue Rolle',
                  description: '',
                  permissions: defaultPermissions
                }]);
                setAddedRoleIds(prev => [...prev, newId]);
              }}>
                Neue Rolle
              </button>
              {addedRoleIds.length > 0 && (
                <button onClick={() => {
                  setRoles(prev => prev.filter(r => !addedRoleIds.includes(r.id)));
                  setAddedRoleIds([]);
                }}>
                  Abbrechen
                </button>
              )}
            </div>
          </div>
        )}

        {/* KATEGORIE: AUDIT / VERLAUF */}
        {activeCategory === 'audit' && (
          <div style={{ marginTop: 24 }}>
            <AuditLogViewer />
          </div>
        )}

      </div>
      {/* Ende Content */}

      {!setFooterActions && (
        <div style={{
          borderTop: '1px solid #eee',
          paddingTop: 12,
          paddingBottom: 12,
          display: 'flex',
          justifyContent: 'flex-end',
          flexShrink: 0,
          background: 'var(--bg)'
        }}>
          <button onClick={handleSave} disabled={saving}>
            {saving ? 'Speichern ...' : 'Speichern'}
          </button>
        </div>
      )}
        {showSettingsImportExport && (
          <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <div style={{
              backgroundColor: 'white',
              borderRadius: '8px',
              maxHeight: '90vh',
              overflow: 'auto',
              boxShadow: '0 4px 20px rgba(0,0,0,0.3)'
            }}>
              <SettingsImportExport
                onImportComplete={handleSettingsImportComplete}
                onClose={() => setShowSettingsImportExport(false)}
                departmentName={departmentName}
              />
            </div>
          </div>
        )}
        {showImportPreview && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ background: 'white', borderRadius: 8, width: '92%', maxWidth: 1000, maxHeight: '90vh', overflow: 'auto', padding: 16 }}>
              <h3>Import-Vorschau {year}</h3>
              {importPreviewData ? (
                <>
                  <p style={{ marginTop: 0, color: '#555' }}>
                    Gesamt: {importPreviewData.total} · Gematcht: {importPreviewData.matched} · Unmatched: {importPreviewData.unmatchedNames.length} · Überschreibungen: {importPreviewData.overwrites}
                  </p>
                  {importPreviewData.unmatchedNames.length > 0 ? (
                    <>
                      <p>Bitte ordne nicht erkannte Nachnamen zu:</p>
                      <table className={styles.table}>
                        <thead>
                          <tr className={styles.thead}><th>Nachname (normalisiert)</th><th>Vorschlag</th></tr>
                        </thead>
                        <tbody className={styles.tbody}>
                          {importPreviewData.unmatchedNames.map((ln) => {
                            // einfache Fuzzy-Suche: kleinstes Levenshtein zwischen lastNameKey
                            const levenshtein = (a: string, b: string) => {
                              const m = a.length, n = b.length; const d: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
                              for (let i = 0; i <= m; i++) d[i][0] = i; for (let j = 0; j <= n; j++) d[0][j] = j;
                              for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
                                const cost = a[i - 1] === b[j - 1] ? 0 : 1; d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
                              }
                              return d[m][n];
                            };
                            const candidates = peopleOptions
                              .map(o => ({ ...o, dist: levenshtein(ln, o.lastNameKey) }))
                              .sort((a, b) => a.dist - b.dist)
                              .slice(0, 5);
                            const current = nameMappings[ln] ?? (candidates[0]?.id);
                            return (
                              <tr key={ln} className={styles.row}>
                                <td>{ln}</td>
                                <td>
                                  <select value={current ?? ''} onChange={e => setNameMappings(prev => {
                                    const next = { ...prev } as Record<string, number>;
                                    const raw = e.target.value;
                                    const num = Number(raw);
                                    if (!raw) {
                                      // Entfernen, wenn (Überspringen)
                                      delete (next as any)[ln];
                                    } else if (!Number.isNaN(num)) {
                                      next[ln] = num;
                                    }
                                    return next;
                                  })}>
                                    {candidates.map(c => (
                                      <option key={c.id} value={c.id}>{c.label} · d={c.dist}</option>
                                    ))}
                                    <option value="">(Überspringen)</option>
                                  </select>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </>
                  ) : (
                    <p>Alle Namen wurden erkannt. Du kannst direkt importieren.</p>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                    <button onClick={() => {
                      setShowImportPreview(false);
                      setCurrentImportPath(null); // Reset bei Abbruch
                    }}>Schließen</button>
                    <button style={{ background: '#28a745', color: 'white' }} onClick={async () => {
                      try {
                        // Sicherheitsabfrage + optionales Backup + Clear (Jahr)
                        let proceed = true;
                        try {
                          const prev = await (window as any).api.getDatabaseSummary?.(Number(year));
                          const prevCount = prev?.success ? prev.counts?.dutyRoster : undefined;
                          const detail = `Vorhandene Einträge für ${year}: ${prevCount ?? 'n/v'}\n` +
                            `Backup wird unter backups/${year}/${year}-ALL/... erstellt.`;
                          const box = await (window as any).api.showMessageBox?.({
                            type: 'warning', buttons: ['Import starten', 'Abbrechen'], defaultId: 0, cancelId: 1,
                            title: 'Dienstplan überschreiben', message: `Achtung: Der Dienstplan für ${year} wird vollständig überschrieben. Fortfahren?`, detail
                          });
                          proceed = !box || typeof box.response !== 'number' ? true : (box.response === 0);
                        } catch { }
                        if (!proceed) return;
                        try { await (window as any).api.createDatabaseBackup?.({ year: Number(year) }); } catch { }
                        try { await (window as any).api.clearDutyRosterYear?.(Number(year)); } catch { }
                        const res = await (window as any).api.importDutyRoster(currentImportPath || rosterImportPath, Number(year), undefined, { mappings: nameMappings, department: departmentName });
                        if (res?.success) {
                          alert(`Import erfolgreich. Einträge: ${res.importedCount ?? 'n/v'}`);
                          setShowImportPreview(false);
                          setCurrentImportPath(null); // Reset nach erfolgreichem Import
                        } else {
                          alert('Import fehlgeschlagen: ' + (res?.message || 'Unbekannt'));
                        }
                      } catch (e: any) {
                        alert('Fehler beim Import: ' + (e?.message || String(e)));
                      } finally {
                        setCurrentImportPath(null); // Reset auch bei Fehler
                      }
                    }}>Jetzt importieren</button>
                  </div>
                </>
              ) : (
                <div>Lade Vorschau…</div>
              )}
            </div>
          </div>
        )}
        {showRestore && (
          <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <div style={{ backgroundColor: 'white', borderRadius: 8, width: '90%', maxWidth: 1000, maxHeight: '90vh', overflow: 'auto', padding: 16 }}>
              <h3>Backups wiederherstellen</h3>
              <p style={{ marginTop: 0, color: '#555' }}>Wähle ein Backup aus. Mit den Filtern grenzt du die Anzeige ein. Die Vorschau zeigt die Einträge für das unten gewählte Jahr/Monat. Beim Wiederherstellen wird die App neu gestartet.</p>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', margin: '8px 0 12px' }}>
                <label>Filtern: Jahr
                  <select value={restoreFilterYear} onChange={e => setRestoreFilterYear(e.target.value)} style={{ marginLeft: 6 }}>
                    <option>Alle</option>
                    {Array.from(new Set((backups || []).map(b => b.year))).sort().map(y => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </label>
                <label>Monat
                  <select value={restoreFilterMonth} onChange={e => setRestoreFilterMonth(e.target.value)} style={{ marginLeft: 6 }}>
                    <option value="Alle">Alle</option>
                    <option value="ALL">ALL</option>
                    {Array.from({ length: 12 }).map((_, i) => {
                      const m = String(i + 1).padStart(2, '0');
                      return <option key={m} value={m}>{m}</option>;
                    })}
                  </select>
                </label>
                <span style={{ marginLeft: 12, color: '#777' }}>| Vorschau für: </span>
                <label>Jahr
                  <input type="number" value={restorePreviewYear} onChange={e => setRestorePreviewYear(Number(e.target.value))} style={{ width: 90, marginLeft: 6 }} />
                </label>
                <label>Monat
                  <select value={restorePreviewMonth} onChange={e => setRestorePreviewMonth(e.target.value)} style={{ marginLeft: 6 }}>
                    <option value="Alle">Alle</option>
                    <option value="ALL">ALL</option>
                    {Array.from({ length: 12 }).map((_, i) => {
                      const m = String(i + 1).padStart(2, '0');
                      return <option key={m} value={m}>{m}</option>;
                    })}
                  </select>
                </label>
              </div>
              <table className={styles.table}>
                <thead>
                  <tr className={styles.thead}>
                    <th>Jahr</th>
                    <th>Monat</th>
                    <th>Erstellt (TS)</th>
                    <th>Label</th>
                    <th>Vorschau</th>
                    <th className={styles.center}>Aktion</th>
                  </tr>
                </thead>
                <tbody className={styles.tbody}>
                  {(backups || [])
                    .filter(b => restoreFilterYear === 'Alle' ? true : b.year === restoreFilterYear)
                    .filter(b => {
                      if (restoreFilterMonth === 'Alle') return true;
                      const mon = (b.ym || '').split('-')[1] || '';
                      return mon === restoreFilterMonth;
                    })
                    .map((b) => {
                      const key = b.path;
                      const counts = previewCounts[key];
                      return (
                        <tr key={key} className={styles.row}>
                          <td>{b.year}</td>
                          <td>{(b.ym || '').split('-')[1] || ''}</td>
                          <td>{b.timestamp}</td>
                          <td>{b.label || '-'}</td>
                          <td>
                            {counts ? (
                              <span>DP: {counts.dutyRoster}, Pers.: {counts.personnel}, Azubis: {counts.azubis}</span>
                            ) : (
                              <button onClick={async () => {
                                try {
                                  const y = Number(restorePreviewYear);
                                  const mStr = restorePreviewMonth;
                                  const mIdx = (mStr && mStr !== 'Alle' && mStr !== 'ALL') ? (Number(mStr) - 1) : undefined;
                                  const prev = await (window as any).api.getBackupSummary?.(b.path, isNaN(y) ? undefined : y, mIdx);
                                  if (prev?.success) setPreviewCounts(prevState => ({ ...prevState, [key]: prev.counts }));
                                } catch { }
                              }}>Vorschau</button>
                            )}
                          </td>
                          <td className={styles.center}>
                            <button style={{ backgroundColor: '#dc3545', color: 'white' }}
                              onClick={async () => {
                                const ok = window.confirm('Dieses Backup wiederherstellen? Die App wird danach neu gestartet.');
                                if (!ok) return;
                                try {
                                  const r = await (window as any).api.restoreBackup?.(b.path);
                                  if (!r?.success) alert('Restore fehlgeschlagen: ' + (r?.message || 'Unbekannt'));
                                  // Bei Erfolg wird die App neu gestartet
                                } catch (e: any) {
                                  alert('Restore Fehler: ' + (e?.message || String(e)));
                                }
                              }}>Wiederherstellen</button>
                          </td>
                        </tr>
                      );
                    })}
                  {(!backups || backups.length === 0) && (
                    <tr className={styles.row}><td colSpan={6} style={{ color: '#777' }}>Keine Backups gefunden.</td></tr>
                  )}
                </tbody>
              </table>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                <button onClick={() => setShowRestore(false)}>Schließen</button>
              </div>
            </div>
          </div>
        )}
        {showDiagnostics && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ background: 'white', borderRadius: 8, width: '92%', maxWidth: 900, maxHeight: '90vh', overflow: 'auto', padding: 16 }}>
              <h3>Diagnose</h3>
              <p style={{ marginTop: 0, color: '#555' }}>Datenbankpfad-Entscheidung und verfügbare Header-Assets</p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <h4 style={{ margin: '8px 0' }}>DB</h4>
                  <pre style={{ background: '#f8f9fa', padding: 12, borderRadius: 6, overflow: 'auto' }}>{JSON.stringify(diagnostics?.db || diagnostics, null, 2)}</pre>
                </div>
                <div>
                  <h4 style={{ margin: '8px 0' }}>Assets</h4>
                  <pre style={{ background: '#f8f9fa', padding: 12, borderRadius: 6, overflow: 'auto' }}>{JSON.stringify({ paths: diagnostics?.paths, assets: diagnostics?.assets }, null, 2)}</pre>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                <button onClick={() => setShowDiagnostics(false)}>Schließen</button>
              </div>
            </div>
          </div>
        )}
        {/* Year Import Shift Type Dialog */}
        {showYearImportShiftTypeDialog && (
          <NewShiftTypeDialog
            unknownShiftTypes={yearImportUnknownShiftTypes}
            onConfirm={handleYearImportShiftTypeConfirm}
            onCancel={handleYearImportShiftTypeCancel}
          />
        )}

        {/* Year Import Azubi Dialog */}
        {showYearImportAzubiDialog && (
          <NewAzubiDialog
            unknownNames={yearImportUnknownAzubiNames}
            onConfirm={handleYearImportAzubiConfirm}
            onCancel={handleYearImportAzubiCancel}
          />
        )}

        {/* Year Import Azubi Period Dialog */}
        {showYearImportAzubiPeriodDialog && (
          <YearImportAzubiPeriodDialog
            azubisWithoutPeriod={yearImportAzubisWithoutPeriod}
            onConfirm={handleYearImportAzubiPeriodConfirm}
            onCancel={handleYearImportAzubiPeriodCancel}
          />
        )}

        {/* 1-Klick Jahresübertrag Modal */}
        <YearCarryoverModal
          isOpen={showYearCarryoverModal}
          onClose={() => {
            setShowYearCarryoverModal(false);
            setCarryoverTargetYear(null);
          }}
          prevYear={(carryoverTargetYear || year) - 1}
          targetYear={carryoverTargetYear || year}
          departmentName={selectedDepartment}
        />
    </div>
  );
};

// New ShiftType Dialog Component (shared with DutyRoster)
interface NewShiftTypeDialogProps {
  unknownShiftTypes: string[];
  onConfirm: (shiftTypes: Array<{ code: string, description: string, color: string, auswertung: string }>) => void;
  onCancel: () => void;
}

const NewShiftTypeDialog: React.FC<NewShiftTypeDialogProps> = ({ unknownShiftTypes, onConfirm, onCancel }) => {
  const [shiftTypeData, setShiftTypeData] = useState<Array<{ code: string, description: string, color: string, auswertung: string }>>(() => {
    return unknownShiftTypes.map(code => ({
      code: code,
      description: code, // Default description is the code itself
      color: '#cccccc', // Default gray color
      auswertung: 'off' // Default: no counting
    }));
  });

  const handleDescriptionChange = (index: number, value: string) => {
    const newData = [...shiftTypeData];
    newData[index].description = value;
    setShiftTypeData(newData);
  };

  const handleColorChange = (index: number, value: string) => {
    const newData = [...shiftTypeData];
    newData[index].color = value;
    setShiftTypeData(newData);
  };

  const handleAuswertungChange = (index: number, value: string) => {
    const newData = [...shiftTypeData];
    newData[index].auswertung = value;
    setShiftTypeData(newData);
  };

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
      background: 'rgba(0,0,0,0.5)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center'
    }}>
      <div style={{
        background: 'white', padding: '20px', borderRadius: '8px', minWidth: '600px', maxWidth: '800px', maxHeight: '80vh', overflow: 'auto'
      }}>
        <h3>Neue Dienstarten anlegen</h3>
        <p>Folgende unbekannte Dienstarten wurden gefunden:</p>

        {shiftTypeData.map((shiftType, index) => (
          <div key={index} style={{ marginBottom: '20px', border: '1px solid #ddd', padding: '15px', borderRadius: '4px' }}>
            <div><strong>Code:</strong> {shiftType.code}</div>

            <div style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '15px', alignItems: 'center' }}>
              <div>
                <label>Bezeichnung: </label>
                <input
                  type="text"
                  value={shiftType.description}
                  onChange={(e) => handleDescriptionChange(index, e.target.value)}
                  style={{ width: '150px', padding: '4px' }}
                  placeholder="z.B. Tagdienst"
                />
              </div>

              <div>
                <label>Farbe: </label>
                <input
                  type="color"
                  value={shiftType.color}
                  onChange={(e) => handleColorChange(index, e.target.value)}
                  style={{ width: '50px', height: '30px', padding: '2px' }}
                />
              </div>

              <div>
                <label>Auswertung: </label>
                <select
                  value={shiftType.auswertung}
                  onChange={(e) => handleAuswertungChange(index, e.target.value)}
                  style={{ padding: '4px' }}
                >
                  <option value="off">Nicht zählen</option>
                  <option value="tag">Tagdienst</option>
                  <option value="nacht">Nachtdienst</option>
                  <option value="24h">24h-Dienst</option>
                  <option value="itw">ITW-Dienst</option>
                </select>
              </div>
            </div>
          </div>
        ))}

        <div style={{ marginTop: '20px', textAlign: 'right' }}>
          <button
            onClick={onCancel}
            style={{ marginRight: '10px', padding: '8px 16px' }}
          >
            Abbrechen
          </button>
          <button
            onClick={() => onConfirm(shiftTypeData)}
            style={{ padding: '8px 16px', backgroundColor: '#007bff', color: 'white', border: 'none', borderRadius: '4px' }}
          >
            Dienstarten anlegen und Import fortsetzen
          </button>
        </div>
      </div>
    </div>
  );
};

// New Azubi Dialog Component (shared with DutyRoster)
interface NewAzubiDialogProps {
  unknownNames: string[];
  onConfirm: (azubis: Array<{ name: string, vorname: string, lehrjahr: number }>) => void;
  onCancel: () => void;
}

const NewAzubiDialog: React.FC<NewAzubiDialogProps> = ({ unknownNames, onConfirm, onCancel }) => {
  const [azubiData, setAzubiData] = useState<Array<{ name: string, vorname: string, lehrjahr: number }>>(() => {
    return unknownNames.map(fullName => {
      const parts = fullName.split(',').map(p => p.trim());
      return {
        name: parts[0] || fullName,
        vorname: parts[1] || '',
        lehrjahr: 1
      };
    });
  });

  const handleLehrjahrChange = (index: number, value: string) => {
    const newData = [...azubiData];
    newData[index].lehrjahr = parseInt(value) || 1;
    setAzubiData(newData);
  };

  const handleVornameChange = (index: number, value: string) => {
    const newData = [...azubiData];
    newData[index].vorname = value;
    setAzubiData(newData);
  };

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
      background: 'rgba(0,0,0,0.5)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center'
    }}>
      <div style={{
        background: 'white', padding: '20px', borderRadius: '8px', minWidth: '400px', maxWidth: '600px', maxHeight: '80vh', overflow: 'auto'
      }}>
        <h3>Neue Azubis anlegen</h3>
        <p>Folgende unbekannte Namen wurden gefunden:</p>

        {azubiData.map((azubi, index) => (
          <div key={index} style={{ marginBottom: '15px', border: '1px solid #ddd', padding: '10px', borderRadius: '4px' }}>
            <div><strong>Original:</strong> {unknownNames[index]}</div>
            <div style={{ marginTop: '5px' }}>
              <label>Nachname: </label>
              <input
                type="text"
                value={azubi.name}
                readOnly
                style={{ marginRight: '10px', padding: '2px' }}
              />
              <label>Vorname: </label>
              <input
                type="text"
                value={azubi.vorname}
                onChange={(e) => handleVornameChange(index, e.target.value)}
                style={{ marginRight: '10px', padding: '2px' }}
              />
              <label>Lehrjahr: </label>
              <select
                value={azubi.lehrjahr}
                onChange={(e) => handleLehrjahrChange(index, e.target.value)}
                style={{ padding: '2px' }}
              >
                <option value={1}>1</option>
                <option value={2}>2</option>
                <option value={3}>3</option>
              </select>
            </div>
          </div>
        ))}

        <div style={{ marginTop: '20px', textAlign: 'right' }}>
          <button
            onClick={onCancel}
            style={{ marginRight: '10px', padding: '8px 16px' }}
          >
            Abbrechen
          </button>
          <button
            onClick={() => onConfirm(azubiData)}
            style={{ padding: '8px 16px', backgroundColor: '#007bff', color: 'white', border: 'none', borderRadius: '4px' }}
          >
            Azubis anlegen und Import fortsetzen
          </button>
        </div>
      </div>
    </div>
  );
};

// Azubi Period Dialog for Year Import (mirrors AzubiPeriodDialog in DutyRoster)
interface YearImportAzubiPeriodDialogProps {
  azubisWithoutPeriod: Array<{ azubiId: number; azubiName: string; importDateRange: { start: string; end: string } }>;
  onConfirm: (adjustments: Array<{ azubiId: number; startDate: string; endDate: string; description: string; lehrjahr: number }>) => void;
  onCancel: () => void;
}

const YearImportAzubiPeriodDialog: React.FC<YearImportAzubiPeriodDialogProps> = ({ azubisWithoutPeriod, onConfirm, onCancel }) => {
  const [adjustments, setAdjustments] = useState<Array<{ azubiId: number; startDate: string; endDate: string; description: string; lehrjahr: number }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadAzubiPeriods = async () => {
      const initialAdjustments = [];
      for (const azubi of azubisWithoutPeriod) {
        let minLehrjahr = 1;
        try {
          const periods = await (window as any).api.getAzubiPeriods(azubi.azubiId);
          if (periods && periods.length > 0) {
            const sorted = [...periods].sort((a: any, b: any) => new Date(b.end_date).getTime() - new Date(a.end_date).getTime());
            minLehrjahr = sorted[0].lehrjahr || 1;
          }
        } catch { }
        initialAdjustments.push({
          azubiId: azubi.azubiId,
          startDate: azubi.importDateRange.start,
          endDate: azubi.importDateRange.end,
          description: 'Automatisch durch Import erstellt',
          lehrjahr: minLehrjahr
        });
      }
      setAdjustments(initialAdjustments);
      setLoading(false);
    };
    loadAzubiPeriods();
  }, [azubisWithoutPeriod]);

  const update = (index: number, field: string, value: any) => {
    const next = [...adjustments];
    (next[index] as any)[field] = value;
    setAdjustments(next);
  };

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
      background: 'rgba(0,0,0,0.5)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center'
    }}>
      <div style={{
        background: 'white', padding: '20px', borderRadius: '8px', minWidth: '600px', maxWidth: '800px', maxHeight: '80vh', overflow: 'auto'
      }}>
        <h3>Azubi-Zeiträume korrigieren</h3>
        {loading ? (
          <p>Lade Azubi-Daten...</p>
        ) : (
          <>
            <p>Folgende Azubis haben keinen aktiven Zeitraum für den Importzeitraum. Bitte korrigieren Sie die Zeiträume:</p>
            {azubisWithoutPeriod.map((azubi, index) => (
              <div key={index} style={{ marginBottom: '20px', border: '1px solid #ddd', padding: '15px', borderRadius: '4px' }}>
                <div><strong>Azubi:</strong> {azubi.azubiName}</div>
                <div><strong>Import-Zeitraum:</strong> {azubi.importDateRange.start} bis {azubi.importDateRange.end}</div>
                <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div>
                    <label style={{ display: 'inline-block', width: '120px' }}>Startdatum: </label>
                    <input type="date" value={adjustments[index]?.startDate || ''}
                      onChange={e => update(index, 'startDate', e.target.value)}
                      style={{ padding: '4px', width: '150px' }} />
                  </div>
                  <div>
                    <label style={{ display: 'inline-block', width: '120px' }}>Enddatum: </label>
                    <input type="date" value={adjustments[index]?.endDate || ''}
                      onChange={e => update(index, 'endDate', e.target.value)}
                      style={{ padding: '4px', width: '150px' }} />
                  </div>
                  <div>
                    <label style={{ display: 'inline-block', width: '120px' }}>Lehrjahr: </label>
                    <select value={adjustments[index]?.lehrjahr || 1}
                      onChange={e => update(index, 'lehrjahr', parseInt(e.target.value) || 1)}
                      style={{ padding: '4px' }}>
                      <option value={1}>1</option>
                      <option value={2}>2</option>
                      <option value={3}>3</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'inline-block', width: '120px' }}>Beschreibung: </label>
                    <input type="text" value={adjustments[index]?.description || ''}
                      onChange={e => update(index, 'description', e.target.value)}
                      style={{ padding: '4px', width: '300px' }}
                      placeholder="z.B. Ausbildungsabschnitt 1" />
                  </div>
                </div>
              </div>
            ))}
            <div style={{ marginTop: '20px', textAlign: 'right' }}>
              <button onClick={onCancel} style={{ marginRight: '10px', padding: '8px 16px' }} disabled={loading}>
                Abbrechen
              </button>
              <button
                onClick={() => onConfirm(adjustments)}
                style={{ padding: '8px 16px', backgroundColor: '#007bff', color: 'white', border: 'none', borderRadius: '4px' }}
                disabled={loading}
              >
                Zeiträume anlegen und Import fortsetzen
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default SettingsMenu;