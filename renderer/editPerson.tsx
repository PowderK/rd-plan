import React, { useState, useEffect } from 'react';
import { ShiftTransferManager } from './components/ShiftTransferManager';
import { getFiftiethBirthday } from './utils/personPeriods';
import { getOldRtwAnnualShare } from './utils/calculation';
import './styles.css';

interface QualificationPeriod {
  id: number;
  personId: number;
  qualType: string;
  startYM: string;
  endYM: string;
  active: boolean;
}

// Qualification Form Component
interface QualificationFormProps {
  qualification?: QualificationPeriod;
  onSave: (qualification: QualificationPeriod | Omit<QualificationPeriod, 'id'>) => Promise<void>;
  onCancel: () => void;
  title: string;
}

const QualificationForm: React.FC<QualificationFormProps> = ({ qualification, onSave, onCancel, title }) => {
  const [qualType, setQualType] = useState(qualification?.qualType || '');
  const [startYM, setStartYM] = useState(qualification?.startYM || '');
  const [endYM, setEndYM] = useState(qualification?.endYM || '');
  const [isUnlimited, setIsUnlimited] = useState(!qualification?.endYM);
  const [qualificationTypes, setQualificationTypes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  // Lade Qualifikationstypen aus der Datenbank
  useEffect(() => {
    const loadQualificationTypes = async () => {
      try {
        const types = await (window as any).api.getQualificationTypes();
        const activeTypes = types.filter((t: any) => t.active).map((t: any) => t.name);
        setQualificationTypes(activeTypes);
      } catch (error) {
        // console.error('Failed to load qualification types:', error);
        // Fallback zu hardcodierten Typen falls API fehlt
        setQualificationTypes([
          'Fahrzeugführer',
          'Fahrzeugführer HLF-B',
          'NEF',
          'ITW Maschinist',
          'ITW Fahrzeugführer',
          'Atemschutz',
          'Höhenrettung',
          'Technische Hilfeleistung'
        ]);
      } finally {
        setLoading(false);
      }
    };

    loadQualificationTypes();
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!qualType || !startYM) {
      alert('Bitte füllen Sie alle Pflichtfelder aus.');
      return;
    }

    const formData = {
      ...(qualification?.id ? { id: qualification.id } : {}),
      personId: qualification?.personId || 0,
      qualType: qualType,
      startYM: startYM,
      endYM: isUnlimited ? '' : endYM,
      active: true
    };

    onSave(formData as any);
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: 'rgba(0,0,0,0.5)',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 1000
    }}>
      <div style={{
        background: 'white',
        padding: '24px',
        borderRadius: '8px',
        width: '480px',
        maxHeight: '80vh',
        overflow: 'auto'
      }}>
        <h3 style={{ marginTop: 0, marginBottom: '20px' }}>{title}</h3>

        <form onSubmit={handleSubmit}>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: '#666' }}>
            Gültigkeit richtet sich nur nach Start- und Endmonat. Nach dem Endmonat gilt die Qualifikation nicht mehr.
          </p>
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>
              Qualifikation *
            </label>
            <select
              value={qualType}
              onChange={e => setQualType(e.target.value)}
              required
              disabled={loading}
              style={{
                width: '100%',
                padding: '8px',
                border: '1px solid #ddd',
                borderRadius: '4px'
              }}
            >
              <option value="">{loading ? 'Lade Qualifikationen...' : 'Bitte wählen...'}</option>
              {qualificationTypes.map(type => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>
              Start-Monat (YYYY-MM) *
            </label>
            <input
              type="month"
              value={startYM}
              onChange={e => setStartYM(e.target.value)}
              required
              style={{
                width: '100%',
                padding: '8px',
                border: '1px solid #ddd',
                borderRadius: '4px'
              }}
            />
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'flex', alignItems: 'center', marginBottom: '6px' }}>
              <input
                type="checkbox"
                checked={isUnlimited}
                onChange={e => setIsUnlimited(e.target.checked)}
                style={{ marginRight: '8px' }}
              />
              Unbegrenzte Gültigkeit
            </label>

            {!isUnlimited && (
              <>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>
                  End-Monat (YYYY-MM)
                </label>
                <input
                  type="month"
                  value={endYM}
                  onChange={e => setEndYM(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px',
                    border: '1px solid #ddd',
                    borderRadius: '4px'
                  }}
                />
              </>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
            <button
              type="button"
              onClick={onCancel}
              style={{
                background: '#6c757d',
                color: 'white',
                border: 'none',
                padding: '10px 20px',
                borderRadius: '4px',
                cursor: 'pointer'
              }}
            >
              Abbrechen
            </button>
            <button
              type="submit"
              style={{
                background: '#007bff',
                color: 'white',
                border: 'none',
                padding: '10px 20px',
                borderRadius: '4px',
                cursor: 'pointer'
              }}
            >
              Speichern
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface ActivePeriod {
  id: number;
  personId: number;
  startYM: string;
  endYM: string;
  description: string;
  active: boolean;
}

interface ActivePeriodFormProps {
  period?: ActivePeriod;
  onSave: (period: ActivePeriod | Omit<ActivePeriod, 'id'>) => Promise<void>;
  onCancel: () => void;
  title: string;
}

const ActivePeriodForm: React.FC<ActivePeriodFormProps> = ({ period, onSave, onCancel, title }) => {
  const [startYM, setStartYM] = useState(period?.startYM || '');
  const [endYM, setEndYM] = useState(period?.endYM || '');
  const [description, setDescription] = useState(period?.description || '');
  // Active ist immer true, da der Zeitraum an sich die Aktivität definiert
  const active = true;
  const [isUnlimited, setIsUnlimited] = useState(!period?.endYM);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!startYM) {
      alert('Bitte Start-Monat angeben.');
      return;
    }

    const formData = {
      ...(period?.id ? { id: period.id } : {}),
      personId: period?.personId || 0,
      startYM: startYM,
      endYM: isUnlimited ? '' : endYM,
      description,
      active
    };

    onSave(formData as any);
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: 'rgba(0,0,0,0.5)',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 1000
    }}>
      <div style={{
        background: 'white',
        padding: '24px',
        borderRadius: '8px',
        width: '480px',
        maxHeight: '80vh',
        overflow: 'auto'
      }}>
        <h3 style={{ marginTop: 0, marginBottom: '20px' }}>{title}</h3>

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>
              Start-Monat (YYYY-MM) *
            </label>
            <input
              type="month"
              value={startYM}
              onChange={e => setStartYM(e.target.value)}
              required
              style={{
                width: '100%',
                padding: '8px',
                border: '1px solid #ddd',
                borderRadius: '4px'
              }}
            />
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'flex', alignItems: 'center', marginBottom: '6px' }}>
              <input
                type="checkbox"
                checked={isUnlimited}
                onChange={e => setIsUnlimited(e.target.checked)}
                style={{ marginRight: '8px' }}
              />
              Unbegrenzte Gültigkeit
            </label>

            {!isUnlimited && (
              <>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>
                  End-Monat (YYYY-MM)
                </label>
                <input
                  type="month"
                  value={endYM}
                  onChange={e => setEndYM(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px',
                    border: '1px solid #ddd',
                    borderRadius: '4px'
                  }}
                />
              </>
            )}
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>
              Beschreibung (optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="z.B. Elternzeit, Sabbatical"
              style={{
                width: '100%',
                padding: '8px',
                border: '1px solid #ddd',
                borderRadius: '4px'
              }}
            />
          </div>

          <div style={{ marginBottom: '24px' }}>
            {/* Aktiv-Checkbox entfernt, da Zeiträume implizit aktiv sind */}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
            <button
              type="button"
              onClick={onCancel}
              style={{
                background: '#6c757d',
                color: 'white',
                border: 'none',
                padding: '10px 20px',
                borderRadius: '4px',
                cursor: 'pointer'
              }}
            >
              Abbrechen
            </button>
            <button
              type="submit"
              style={{
                background: '#007bff',
                color: 'white',
                border: 'none',
                padding: '10px 20px',
                borderRadius: '4px',
                cursor: 'pointer'
              }}
            >
              Speichern
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface DepartmentPeriodFormProps {
  onSave: (period: { id?: number; department: string; startDate: string; endDate?: string }) => Promise<void>;
  onCancel: () => void;
  title: string;
  initialData?: { id?: number; department: string; startDate: string; endDate?: string };
}

const DepartmentPeriodForm: React.FC<DepartmentPeriodFormProps> = ({ onSave, onCancel, title, initialData }) => {
  const [department, setDepartment] = useState(initialData?.department || '1. Abteilung');
  const [startDate, setStartDate] = useState(initialData?.startDate || '');
  const [endDate, setEndDate] = useState(initialData?.endDate || '');
  const [isUnlimited, setIsUnlimited] = useState(initialData ? !initialData.endDate : true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate) {
      alert('Bitte Start-Datum angeben.');
      return;
    }
    onSave({
      id: initialData?.id,
      department,
      startDate,
      endDate: isUnlimited ? undefined : endDate
    });
  };

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
      <div style={{ background: 'white', padding: '24px', borderRadius: '8px', width: '480px' }}>
        <h3 style={{ marginTop: 0, marginBottom: '20px' }}>{title}</h3>
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>Abteilung *</label>
            <select value={department} onChange={e => setDepartment(e.target.value)} required style={{ width: '100%', padding: '8px' }}>
              <option value="1. Abteilung">1. Abteilung</option>
              <option value="2. Abteilung">2. Abteilung</option>
              <option value="3. Abteilung">3. Abteilung</option>
              <option value="all">Abteilungsübergreifend (Alle Abteilungen)</option>
            </select>
          </div>
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>Start-Datum (YYYY-MM-DD) *</label>
            <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} required style={{ width: '100%', padding: '8px' }} />
          </div>
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'flex', alignItems: 'center', marginBottom: '6px' }}>
              <input type="checkbox" checked={isUnlimited} onChange={e => setIsUnlimited(e.target.checked)} style={{ marginRight: '8px' }} />
              Unbegrenzte Gültigkeit
            </label>
            {!isUnlimited && (
              <>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>End-Datum (letzter Tag in der Abteilung)</label>
                <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} style={{ width: '100%', padding: '8px' }} />
              </>
            )}
          </div>
          <p style={{ margin: 0, fontSize: 12, color: '#666' }}>
            Nach dem Enddatum ist der Mitarbeiter in dieser Abteilung inaktiv (u. a. Werte-Berechnung).
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: 16 }}>
            <button type="button" onClick={onCancel} style={{ background: '#6c757d', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '4px' }}>Abbrechen</button>
            <button type="submit" style={{ background: '#007bff', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '4px' }}>Speichern</button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface CarryoverColumn {
  year: number;
  carryover_shifts: number;
  carryover_tag: number;
  carryover_nacht: number;
  carryover_weekend: number;
  note: string;
}

const EditPerson: React.FC = () => {
  // ID und Tab aus URL-Query lesen
  const urlParams = new URLSearchParams(window.location.search);
  const id = Number(urlParams.get('id'));
  const initialTabParam = urlParams.get('tab');
  const [name, setName] = useState('');
  const [vorname, setVorname] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [teilzeit, setTeilzeit] = useState(100);
  const [department, setDepartment] = useState('1. Abteilung');
  const [sort, setSort] = useState(0);
  const [personnelNumber, setPersonnelNumber] = useState('');
  const [roleId, setRoleId] = useState<number | null>(null);
  const [roles, setRoles] = useState<{ id: number; name: string }[]>([]);
  const [oldRtwShifts, setOldRtwShifts] = useState<number>(0);
  const [oldRtwShiftsTag, setOldRtwShiftsTag] = useState<number>(0);
  const [oldRtwShiftsNacht, setOldRtwShiftsNacht] = useState<number>(0);
  const [oldRtwYears, setOldRtwYears] = useState<number>(1);
  const [oldRtwDefaultYears, setOldRtwDefaultYears] = useState<number>(1);
  const [oldRtwStartYear, setOldRtwStartYear] = useState<number>(() => (window as any).rdPlanYear || new Date().getFullYear());
  const [showOldRtwShiftsFeature, setShowOldRtwShiftsFeature] = useState(false);
  const [showOldRtwCalcFeature, setShowOldRtwCalcFeature] = useState(false);
  const [showYearCarryoverFeature, setShowYearCarryoverFeature] = useState(false);
  const [carryoverColumns, setCarryoverColumns] = useState<CarryoverColumn[]>([]);
  const [deletedCarryoverYears, setDeletedCarryoverYears] = useState<number[]>([]);
  const [showShiftTransferFeature, setShowShiftTransferFeature] = useState(false);
  const [showShiftTransferManager, setShowShiftTransferManager] = useState(false);
  // Alte Qualifikations-States entfernt - jetzt über Qualifikationsperioden verwaltet
  const [qualificationPeriods, setQualificationPeriods] = useState<QualificationPeriod[]>([]);
  const [editingQualification, setEditingQualification] = useState<QualificationPeriod | null>(null);
  const [showAddQualification, setShowAddQualification] = useState(false);

  // Active Periods State
  const [activePeriods, setActivePeriods] = useState<ActivePeriod[]>([]);
  const [editingActivePeriod, setEditingActivePeriod] = useState<ActivePeriod | null>(null);
  const [showAddActivePeriod, setShowAddActivePeriod] = useState(false);

  const [active, setActive] = useState(true);
  const [activeTab, setActiveTab] = useState<'stammdaten' | 'qualifikationen' | 'zeitraeume' | 'abteilungen' | 'uebernahmen'>(
    initialTabParam === 'uebernahmen' ? 'uebernahmen' : 'stammdaten'
  );

  // Department Periods State
  const [departmentPeriods, setDepartmentPeriods] = useState<any[]>([]);
  const [editingDepartmentPeriod, setEditingDepartmentPeriod] = useState<any | null>(null);
  const [showAddDepartmentPeriod, setShowAddDepartmentPeriod] = useState(false);

  useEffect(() => {
    if (!id) {
      // console.error('No person ID provided to editPerson');
      return;
    }

    // console.log('editPerson useEffect triggered for ID:', id);

    (async () => {
      try {
        // Lade Personendaten
        // console.log('Loading person data for ID:', id);
        const person = await (window as any).api.getPerson(id);
        // console.log('Person data loaded:', person);

        if (person) {
          setName(person.name || '');
          setVorname(person.vorname || '');
          setBirthDate(person.birthDate || '');
          setTeilzeit(person.teilzeit ?? 100);
          setDepartment(person.department || '1. Abteilung');
          setSort(person.sort ?? 0);
          setSort(person.sort ?? 0);
          setPersonnelNumber(person.personnelNumber || '');
          setRoleId(person.roleId || null);
          const rawOldShifts = Number(person.old_rtw_shifts) || 0;
          const rawTag = Number(person.old_rtw_shifts_tag) || 0;
          const rawNacht = Number(person.old_rtw_shifts_nacht) || 0;
          const oldDiff = rawTag - rawNacht;
          const normTag = oldDiff > 0 ? oldDiff : 0;
          const normNacht = oldDiff < 0 ? Math.abs(oldDiff) : 0;
          // Gesamtzahl und Überhang sind komplett entkoppelt
          setOldRtwShifts(rawOldShifts);
          setOldRtwShiftsTag(normTag);
          setOldRtwShiftsNacht(normNacht);
          const defYearsSetting = await (window as any).api.getSetting(`old_rtw_default_years_${person.department || department || '1. Abteilung'}`);
          const defYears = Math.max(1, Number(defYearsSetting) || 1);
          setOldRtwDefaultYears(defYears);
          const hasCustomYears = person.old_rtw_years != null && !(Number(person.old_rtw_years) === 1 && person.old_rtw_start_year == null);
          setOldRtwYears(hasCustomYears ? Math.max(1, Number(person.old_rtw_years) || defYears) : defYears);
          if (person.old_rtw_start_year) {
            setOldRtwStartYear(Number(person.old_rtw_start_year));
          }
          setActive(person.active !== 0 && person.active !== false);
        } else {
          // console.error('Person not found for ID:', id);
        }

        // Lade Abteilungsperioden vor Feature-Prüfung, damit Abteilungswechsler (z. B. 3. -> 2. Abteilung) alle relevanten Features sehen
        const depPeriods = await (window as any).api.getPersonnelDepartmentPeriods(id);
        setDepartmentPeriods(depPeriods || []);

        const deptCandidatesRaw = [
          person?.department,
          ...((depPeriods || []).map((dp: any) => dp.department)),
          department
        ].filter((d: any) => typeof d === 'string' && d.trim() !== '');
        const hasAllDept = deptCandidatesRaw.some((d: string) => d.trim().toLowerCase() === 'all');
        const personDepts = Array.from(new Set(
          hasAllDept
            ? ['1. Abteilung', '2. Abteilung', '3. Abteilung']
            : deptCandidatesRaw.map((d: string) => d.trim())
        ));
        if (personDepts.length === 0) personDepts.push('1. Abteilung');

        // Lade Rollen
        try {
          let list: any[] = [];
          try {
            const fetchedRoles = await (window as any).api.getRoles?.();
            if (Array.isArray(fetchedRoles) && fetchedRoles.length > 0) {
              list = fetchedRoles;
            }
          } catch (error) {
            console.warn('Failed to load roles from table:', error);
            list = [];
          }

          if (list.length === 0) {
            try {
              const rolesData = await (window as any).api.getSetting('roles');
              if (rolesData) {
                const parsedRoles = JSON.parse(String(rolesData));
                list = Array.isArray(parsedRoles) ? parsedRoles : [];
              }
            } catch (error) {
              console.warn('Failed to load legacy roles from settings:', error);
              list = [];
            }
          }

          setRoles(list.map((r: any) => ({ id: Number(r.id), name: String(r.name || r.id) })));
        } catch (error) {
          console.warn('Unexpected error loading roles:', error);
        }

        try {
          let anyOldRtwShifts = false;
          let anyOldRtwCalc = false;
          let anyCarryover = false;
          let firstActiveOldYears: number | null = null;
          for (const d of personDepts) {
            const oldRtwFeat = await (window as any).api.getSetting(`feature_old_rtw_shifts_${d}`);
            const isOldShifts = oldRtwFeat === 'true' || oldRtwFeat === true;
            if (isOldShifts) {
              anyOldRtwShifts = true;
              if (firstActiveOldYears === null) {
                const dy = await (window as any).api.getSetting(`old_rtw_default_years_${d}`);
                if (dy) firstActiveOldYears = Math.max(1, Number(dy) || 1);
              }
            }
            const oldRtwCalc = await (window as any).api.getSetting(`feature_old_rtw_calc_${d}`);
            const carryFeat = await (window as any).api.getSetting(`feature_year_carryover_${d}`);
            const isCarry = carryFeat === 'true' || carryFeat === true;
            if (isCarry) anyCarryover = true;
            if ((oldRtwCalc === 'true' || oldRtwCalc === true) && isCarry) anyOldRtwCalc = true;
          }
          setShowOldRtwShiftsFeature(anyOldRtwShifts);
          setShowYearCarryoverFeature(anyCarryover);
          setShowOldRtwCalcFeature(anyOldRtwCalc);
          if (firstActiveOldYears !== null && person && !(person.old_rtw_years != null && !(Number(person.old_rtw_years) === 1 && person.old_rtw_start_year == null))) {
            setOldRtwYears(firstActiveOldYears);
          }
          if (anyCarryover) {
            try {
              const list = await (window as any).api?.getYearCarryoversForPerson?.(id);
              if (Array.isArray(list) && list.length > 0) {
                const seenYears = new Set<number>();
                const uniqueCols: CarryoverColumn[] = [];
                for (const c of list) {
                  const y = Number(c.year);
                  if (!seenYears.has(y)) {
                    seenYears.add(y);
                    const rawCtag = Number(c.carryover_tag) || 0;
                    const rawCnacht = Number(c.carryover_nacht) || 0;
                    const cDiff = rawCtag - rawCnacht;
                    uniqueCols.push({
                      year: y,
                      carryover_shifts: Number(c.carryover_shifts) || 0,
                      carryover_tag: cDiff > 0 ? cDiff : 0,
                      carryover_nacht: cDiff < 0 ? Math.abs(cDiff) : 0,
                      carryover_weekend: Number(c.carryover_weekend) || 0,
                      note: c.note || ''
                    });
                  }
                }
                setCarryoverColumns(uniqueCols.sort((a, b) => a.year - b.year));
              } else {
                setCarryoverColumns([]);
              }
            } catch (err) {
              console.warn('Failed to load carryovers for person:', err);
            }
          }
        } catch (error) {
          console.warn('Failed to load feature_old_rtw_shifts / carryover setting:', error);
        }

        try {
          let anyShiftTransfer = false;
          for (const d of personDepts) {
            const feat = await (window as any).api.getSetting(`feature_shift_transfers_${d}`);
            if (feat === 'true' || feat === true) {
              anyShiftTransfer = true;
              break;
            }
          }
          setShowShiftTransferFeature(anyShiftTransfer);
        } catch { }

        // Lade Qualifikationsperioden
        // console.log('Loading qualification periods for person ID:', id);
        const periods = await (window as any).api.getQualificationPeriods(id);
        // console.log('Loaded qualification periods:', periods);
        setQualificationPeriods(periods || []);

        // Lade Aktivitätsperioden
        const actPeriods = await (window as any).api.getPersonnelActivePeriods(id);
        setActivePeriods(actPeriods || []);

        // console.log('editPerson data loading completed for ID:', id);
      } catch (error) {
        // console.error('Error in editPerson useEffect:', error);
        alert('Fehler beim Laden der Personendaten: ' + (error as Error).message);
      }
    })();
  }, [id]);

  const removeYearColumn = (y: number) => {
    if (window.confirm(`Übernahme für das Jahr ${y} wirklich entfernen?`)) {
      setCarryoverColumns(carryoverColumns.filter(c => c.year !== y));
      setDeletedCarryoverYears(prev => [...prev, y]);
    }
  };

  const handleSave = async () => {
    if (!personnelNumber.trim()) {
      alert('Bitte eine Personalnummer eingeben.');
      return;
    }

    if (roleId == null) {
      alert('Bitte eine Rolle auswählen.');
      return;
    }

    try {
      // Nur noch Basisdaten speichern - Qualifikationen werden separat über Perioden verwaltet
      await (window as any).api.updatePerson({
        id,
        name,
        vorname,
        birthDate: birthDate || null,
        teilzeit,
        department,
        active: true,
        sort,
        personnelNumber: personnelNumber.trim(),
        roleId,
        oldRtwShifts: oldRtwShifts,
        oldRtwShiftsTag,
        oldRtwShiftsNacht,
        oldRtwYears: (() => {
          const normalized = Math.max(1, Number(oldRtwYears) || 1);
          return normalized === oldRtwDefaultYears ? null : normalized;
        })(),
        oldRtwStartYear: oldRtwShifts !== 0 || oldRtwShiftsTag > 0 || oldRtwShiftsNacht > 0 ? oldRtwStartYear : null
      });
      if (showYearCarryoverFeature && (window as any).api?.setYearCarryover) {
        for (const col of carryoverColumns) {
          await (window as any).api.setYearCarryover(
            id,
            col.year,
            col.carryover_shifts,
            col.carryover_tag,
            col.carryover_nacht,
            col.note || '',
            col.carryover_weekend
          );
        }
        for (const delYear of deletedCarryoverYears) {
          await (window as any).api.deleteYearCarryover?.(id, delYear);
        }
      }
      if (window.opener) window.opener.postMessage('personnel-updated', '*');
      window.close();
    } catch (e) {
      alert('Fehler beim Speichern: ' + (e as Error).message);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Sind Sie sicher, dass Sie ${vorname} ${name} löschen möchten? Diese Aktion kann nicht rückgängig gemacht werden.`)) {
      return;
    }

    try {
      await (window as any).api.deletePerson(id);
      if (window.opener) window.opener.postMessage('personnel-updated', '*');
      window.close();
    } catch (error) {
      // console.error('Fehler beim Löschen der Person:', error);
      alert('Fehler beim Löschen der Person!');
    }
  };

  const refreshQualificationPeriods = async () => {
    try {
      const periods = await (window as any).api.getQualificationPeriods(id);
      setQualificationPeriods(periods || []);
    } catch (error) {
      // console.error('Fehler beim Laden der Qualifikationsperioden:', error);
    }
  };

  const handleAddQualification = async (qualification: Omit<QualificationPeriod, 'id'>) => {
    try {
      // Prüfung: Qualifikation bereits vorhanden?
      const existingQualification = qualificationPeriods.find(
        period => period.qualType === qualification.qualType
      );

      if (existingQualification) {
        alert(`Die Qualifikation "${qualification.qualType}" ist bereits vorhanden. Jede Qualifikation kann nur einmal eingetragen werden. Bearbeiten Sie die bestehende Qualifikation, falls Sie Änderungen vornehmen möchten.`);
        return;
      }

      await (window as any).api.addQualificationPeriod({
        personId: id,
        qualType: qualification.qualType,
        startYM: qualification.startYM,
        endYM: qualification.endYM || null,
        active: true
      });
      await refreshQualificationPeriods();
      setShowAddQualification(false);
    } catch (error) {
      // console.error('Fehler beim Hinzufügen der Qualifikationsperiode:', error);
      alert('Fehler beim Hinzufügen der Qualifikationsperiode');
    }
  };

  const handleEditQualification = async (qualification: QualificationPeriod | Omit<QualificationPeriod, 'id'>) => {
    try {
      // Wenn es eine ID hat, ist es ein Update, sonst ein Add (sollte aber nicht passieren)
      if ('id' in qualification && qualification.id) {
        // Prüfung: Qualifikationstyp bereits bei anderem Eintrag vorhanden?
        const existingQualification = qualificationPeriods.find(
          period => period.qualType === qualification.qualType && period.id !== qualification.id
        );

        if (existingQualification) {
          alert(`Die Qualifikation "${qualification.qualType}" ist bereits bei einem anderen Eintrag vorhanden. Jede Qualifikation kann nur einmal eingetragen werden.`);
          return;
        }

        await (window as any).api.updateQualificationPeriod(qualification.id, {
          personId: id,
          qualType: qualification.qualType,
          startYM: qualification.startYM,
          endYM: qualification.endYM || null,
          active: true
        });
      } else {
        // console.error('Versuche ein Update ohne ID durchzuführen');
        return;
      }
      await refreshQualificationPeriods();
      setEditingQualification(null);
    } catch (error) {
      // console.error('Fehler beim Bearbeiten der Qualifikationsperiode:', error);
      alert('Fehler beim Bearbeiten der Qualifikationsperiode');
    }
  };

  const handleDeleteQualification = async (qualificationId: number) => {
    if (confirm('Sind Sie sicher, dass Sie diese Qualifikationsperiode löschen möchten?')) {
      try {
        await (window as any).api.deleteQualificationPeriod(qualificationId);
        await refreshQualificationPeriods();
      } catch (error) {
        // console.error('Fehler beim Löschen der Qualifikationsperiode:', error);
        alert('Fehler beim Löschen der Qualifikationsperiode');
      }
    }
  };

  // Active Periods Handlers
  const refreshActivePeriods = async () => {
    try {
      const periods = await (window as any).api.getPersonnelActivePeriods(id);
      setActivePeriods(periods || []);
    } catch (error) {
      // console.error('Fehler beim Laden der Aktivitätsperioden:', error);
    }
  };

  const handleAddActivePeriod = async (period: Omit<ActivePeriod, 'id'>) => {
    try {
      await (window as any).api.addPersonnelActivePeriod({
        personId: id,
        startYM: period.startYM,
        endYM: period.endYM || null,
        description: period.description,
        active: period.active
      });
      await refreshActivePeriods();
      setShowAddActivePeriod(false);
    } catch (error) {
      // console.error('Fehler beim Hinzufügen der Aktivitätsperiode:', error);
      alert('Fehler beim Hinzufügen der Aktivitätsperiode');
    }
  };

  const handleEditActivePeriod = async (period: ActivePeriod | Omit<ActivePeriod, 'id'>) => {
    try {
      if ('id' in period && period.id) {
        await (window as any).api.updatePersonnelActivePeriod(period.id, {
          personId: id,
          startYM: period.startYM,
          endYM: period.endYM || null,
          description: period.description,
          active: period.active
        });
      } else {
        // console.error('Versuche ein Update ohne ID durchzuführen');
        return;
      }
      await refreshActivePeriods();
      setEditingActivePeriod(null);
    } catch (error) {
      // console.error('Fehler beim Bearbeiten der Aktivitätsperiode:', error);
      alert('Fehler beim Bearbeiten der Aktivitätsperiode');
    }
  };

  const handleDeleteActivePeriod = async (periodId: number) => {
    if (confirm('Sind Sie sicher, dass Sie diese Aktivitätsperiode löschen möchten?')) {
      try {
        await (window as any).api.deletePersonnelActivePeriod(periodId);
        await refreshActivePeriods();
      } catch (error) {
        // console.error('Fehler beim Löschen der Aktivitätsperiode:', error);
        alert('Fehler beim Löschen der Aktivitätsperiode');
      }
    }
  };

  // Department Periods Handlers
  const refreshDepartmentPeriods = async () => {
    try {
      const periods = await (window as any).api.getPersonnelDepartmentPeriods(id);
      setDepartmentPeriods(periods || []);
    } catch (error) {}
  };

  const handleSaveDepartmentPeriod = async (period: any) => {
    try {
      if (period.id) {
        await (window as any).api.updatePersonnelDepartmentPeriod({
          id: period.id,
          personId: id,
          department: period.department,
          startDate: period.startDate,
          endDate: period.endDate || null
        });
      } else {
        await (window as any).api.addPersonnelDepartmentPeriod({
          personId: id,
          department: period.department,
          startDate: period.startDate,
          endDate: period.endDate || null
        });
      }
      await refreshDepartmentPeriods();
      setShowAddDepartmentPeriod(false);
      setEditingDepartmentPeriod(null);
    } catch (error) {
      alert('Fehler beim Speichern der Abteilungsperiode');
    }
  };

  const handleDeleteDepartmentPeriod = async (periodId: number) => {
    if (confirm('Sind Sie sicher, dass Sie diese Abteilungsperiode löschen möchten?')) {
      try {
        await (window as any).api.deletePersonnelDepartmentPeriod(periodId);
        await refreshDepartmentPeriods();
      } catch (error) {
        alert('Fehler beim Löschen der Abteilungsperiode');
      }
    }
  };

  return (
    <div style={{ padding: 24, height: '100vh', boxSizing: 'border-box', display: 'flex', flexDirection: 'column' }}>
      <h2>Personal ändern</h2>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: 4 }}>

      <div style={{
        display: 'flex',
        gap: 4,
        borderBottom: '2px solid #dee2e6',
        marginBottom: 16,
        position: 'sticky',
        top: 0,
        background: 'var(--bg)',
        zIndex: 20,
        paddingTop: 4,
        paddingBottom: 4
      }}>
        <button
          type="button"
          onClick={() => setActiveTab('stammdaten')}
          style={{
            padding: '8px 16px',
            border: 'none',
            borderBottom: activeTab === 'stammdaten' ? '3px solid #0d6efd' : '3px solid transparent',
            background: activeTab === 'stammdaten' ? '#f8f9fa' : 'transparent',
            fontWeight: activeTab === 'stammdaten' ? 600 : 400,
            cursor: 'pointer'
          }}
        >
          Stammdaten
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('qualifikationen')}
          style={{
            padding: '8px 16px',
            border: 'none',
            borderBottom: activeTab === 'qualifikationen' ? '3px solid #0d6efd' : '3px solid transparent',
            background: activeTab === 'qualifikationen' ? '#f8f9fa' : 'transparent',
            fontWeight: activeTab === 'qualifikationen' ? 600 : 400,
            cursor: 'pointer'
          }}
        >
          Qualifikationen
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('abteilungen')}
          style={{
            padding: '8px 16px',
            border: 'none',
            borderBottom: activeTab === 'abteilungen' ? '3px solid #0d6efd' : '3px solid transparent',
            background: activeTab === 'abteilungen' ? '#f8f9fa' : 'transparent',
            fontWeight: activeTab === 'abteilungen' ? 600 : 400,
            cursor: 'pointer'
          }}
        >
          Abteilungen
        </button>
        {(showOldRtwShiftsFeature || showYearCarryoverFeature || showShiftTransferFeature) && (
          <button
            type="button"
            onClick={() => setActiveTab('uebernahmen')}
            style={{
              padding: '8px 16px',
              border: 'none',
              borderBottom: activeTab === 'uebernahmen' ? '3px solid #0d6efd' : '3px solid transparent',
              background: activeTab === 'uebernahmen' ? '#f8f9fa' : 'transparent',
              fontWeight: activeTab === 'uebernahmen' ? 600 : 400,
              cursor: 'pointer'
            }}
          >
            Übernahmen
          </button>
        )}
      </div>

      {activeTab === 'stammdaten' && (
        <>
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(280px, 1fr) minmax(280px, 1fr)',
        gap: 12,
        marginBottom: 16
      }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span>Name</span>
          <input value={name} onChange={e => setName(e.target.value)} />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span>Vorname</span>
          <input value={vorname} onChange={e => setVorname(e.target.value)} />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span>Geburtsdatum</span>
          <input type="date" value={birthDate} onChange={e => setBirthDate(e.target.value)} />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span>Personalnummer *</span>
          <input value={personnelNumber} onChange={e => setPersonnelNumber(e.target.value)} />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span>Rolle *</span>
          <select value={roleId || ''} onChange={e => setRoleId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Bitte wählen</option>
            {roles.map(role => (
              <option key={role.id} value={role.id}>{role.name}</option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 220 }}>
          <span>Teilzeit (%)</span>
          <input type="number" value={teilzeit} min={0} max={100} onChange={e => setTeilzeit(Number(e.target.value))} />
        </label>

        {birthDate && (() => {
          const bday50 = getFiftiethBirthday(birthDate);
          if (!bday50) return null;
          const bdayFormatted = bday50.toLocaleDateString('de-DE');
          const now = new Date();
          const isPast = now >= bday50;
          return (
            <div style={{
              gridColumn: '1 / span 2',
              padding: '10px 14px',
              background: isPast ? '#fff3cd' : '#e8f4fd',
              border: `1px solid ${isPast ? '#ffeeba' : '#b8daff'}`,
              borderRadius: 6,
              fontSize: '13px',
              color: isPast ? '#856404' : '#0c5460'
            }}>
              <div>
                <strong>50. Geburtstag: {bdayFormatted}</strong> {isPast ? '— Der Kollege hat das 50. Lebensjahr bereits vollendet.' : '— 50. Geburtstag steht bevor.'}
              </div>
            </div>
          );
        })()}
      </div>

      <div style={{ marginTop: 8 }}>
        <button
          onClick={handleDelete}
          style={{ backgroundColor: '#dc3545', color: 'white', padding: '8px 16px', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
        >
          Löschen
        </button>
      </div>
        </>
      )}

      {/* Aktivitätszeiträume */}
      {activeTab === 'zeitraeume' && (
      <div style={{
        marginBottom: 24,
        border: '2px solid #28a745',
        padding: 20,
        borderRadius: 8,
        backgroundColor: '#f8f9fa'
      }}>
        <div style={{ marginBottom: 16 }}>
          <div style={{ marginBottom: '8px' }}>
            <h3 style={{ margin: 0, color: '#28a745' }}>Aktivitätszeiträume</h3>
          </div>
          <p style={{ margin: 0, fontSize: '13px', color: '#666', fontStyle: 'italic' }}>
            Legen Sie fest, in welchen Zeiträumen der Mitarbeiter aktiv ist (z.B. Elternzeit, Sabbatical).
          </p>
        </div>

          <div>
            <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '14px', color: '#666' }}>
                {activePeriods.length} Aktivitätsperioden
              </span>
              <button
                type="button"
                onClick={() => setShowAddActivePeriod(true)}
                style={{
                  background: '#28a745',
                  color: 'white',
                  border: 'none',
                  padding: '6px 12px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '12px'
                }}
              >
                + Hinzufügen
              </button>
            </div>

            {activePeriods.length === 0 ? (
              <p style={{ color: '#666', fontStyle: 'italic', textAlign: 'center', padding: '20px' }}>
                Keine Aktivitätsperioden vorhanden (Mitarbeiter ist immer aktiv, wenn "Aktiv" gesetzt)
              </p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: '14px', border: '1px solid #d6e4ff', borderRadius: 10, overflow: 'hidden' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fbff' }}>
                    <th style={{ padding: '8px', textAlign: 'left', borderBottom: '1px solid #dbe7ff' }}>Von</th>
                    <th style={{ padding: '8px', textAlign: 'left', borderBottom: '1px solid #dbe7ff' }}>Bis</th>
                    <th style={{ padding: '8px', textAlign: 'left', borderBottom: '1px solid #dbe7ff' }}>Beschreibung</th>
                    <th style={{ padding: '8px', textAlign: 'center', borderBottom: '1px solid #dbe7ff' }}>Aktionen</th>
                  </tr>
                </thead>
                <tbody>
                  {activePeriods.map((period) => (
                    <tr key={period.id}>
                      <td style={{ padding: '8px', borderBottom: '1px solid #e4edff' }}>{period.startYM}</td>
                      <td style={{ padding: '8px', borderBottom: '1px solid #e4edff' }}>{period.endYM || 'Unbegrenzt'}</td>
                      <td style={{ padding: '8px', borderBottom: '1px solid #e4edff' }}>{period.description}</td>
                      <td style={{ padding: '8px', borderBottom: '1px solid #e4edff', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => setEditingActivePeriod(period)}
                          style={{
                            background: '#007bff',
                            color: 'white',
                            border: 'none',
                            padding: '4px 8px',
                            borderRadius: '3px',
                            cursor: 'pointer',
                            fontSize: '11px',
                            marginRight: '4px'
                          }}
                        >
                          Bearbeiten
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteActivePeriod(period.id)}
                          style={{
                            background: '#dc3545',
                            color: 'white',
                            border: 'none',
                            padding: '4px 8px',
                            borderRadius: '3px',
                            cursor: 'pointer',
                            fontSize: '11px'
                          }}
                        >
                          Löschen
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* Add Active Period Form */}
            {showAddActivePeriod && (
              <ActivePeriodForm
                onSave={handleAddActivePeriod}
                onCancel={() => setShowAddActivePeriod(false)}
                title="Neue Aktivitätsperiode"
              />
            )}

            {/* Edit Active Period Form */}
            {editingActivePeriod && (
              <ActivePeriodForm
                period={editingActivePeriod}
                onSave={handleEditActivePeriod}
                onCancel={() => setEditingActivePeriod(null)}
                title="Aktivitätsperiode bearbeiten"
              />
            )}
          </div>
      </div>
      )}

      {/* Qualifikationen & Zeiträume - Hauptfunktion */}
      {activeTab === 'qualifikationen' && (
      <div style={{
        marginBottom: 24,
        border: '2px solid #007bff',
        padding: 20,
        borderRadius: 8,
        backgroundColor: '#f8f9fa'
      }}>
        <div style={{ marginBottom: 16 }}>
          <div style={{ marginBottom: '8px' }}>
            <h3 style={{ margin: 0, color: '#007bff' }}>Qualifikationen & Zeiträume</h3>
          </div>
          <p style={{ margin: 0, fontSize: '13px', color: '#666', fontStyle: 'italic' }}>
            Verwalten Sie Qualifikationen mit genauen Zeiträumen (Monat/Jahr). Ersetzt die alten Checkbox-Qualifikationen.
          </p>
        </div>

          <div>
            <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '14px', color: '#666' }}>
                {qualificationPeriods.length} Qualifikationsperioden
              </span>
              <button
                type="button"
                onClick={() => setShowAddQualification(true)}
                style={{
                  background: '#28a745',
                  color: 'white',
                  border: 'none',
                  padding: '6px 12px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '12px'
                }}
              >
                + Hinzufügen
              </button>
            </div>

            {qualificationPeriods.length === 0 ? (
              <p style={{ color: '#666', fontStyle: 'italic', textAlign: 'center', padding: '20px' }}>
                Keine Qualifikationsperioden vorhanden
              </p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: '14px', border: '1px solid #d6e4ff', borderRadius: 10, overflow: 'hidden' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fbff' }}>
                    <th style={{ padding: '8px', textAlign: 'left', borderBottom: '1px solid #dbe7ff' }}>Qualifikation</th>
                    <th style={{ padding: '8px', textAlign: 'left', borderBottom: '1px solid #dbe7ff' }}>Von</th>
                    <th style={{ padding: '8px', textAlign: 'left', borderBottom: '1px solid #dbe7ff' }}>Bis</th>
                    <th style={{ padding: '8px', textAlign: 'center', borderBottom: '1px solid #dbe7ff' }}>Aktionen</th>
                  </tr>
                </thead>
                <tbody>
                  {qualificationPeriods.map((period) => (
                    <tr key={period.id}>
                      <td style={{ padding: '8px', borderBottom: '1px solid #e4edff' }}>{period.qualType}</td>
                      <td style={{ padding: '8px', borderBottom: '1px solid #e4edff' }}>{period.startYM}</td>
                      <td style={{ padding: '8px', borderBottom: '1px solid #e4edff' }}>{period.endYM || 'Unbegrenzt'}</td>
                      <td style={{ padding: '8px', borderBottom: '1px solid #e4edff', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => setEditingQualification(period)}
                          style={{
                            background: '#007bff',
                            color: 'white',
                            border: 'none',
                            padding: '4px 8px',
                            borderRadius: '3px',
                            cursor: 'pointer',
                            fontSize: '11px',
                            marginRight: '4px'
                          }}
                        >
                          Bearbeiten
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteQualification(period.id)}
                          style={{
                            background: '#dc3545',
                            color: 'white',
                            border: 'none',
                            padding: '4px 8px',
                            borderRadius: '3px',
                            cursor: 'pointer',
                            fontSize: '11px'
                          }}
                        >
                          Löschen
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* Add Qualification Form */}
            {showAddQualification && (
              <QualificationForm
                onSave={handleAddQualification}
                onCancel={() => setShowAddQualification(false)}
                title="Neue Qualifikationsperiode"
              />
            )}

            {/* Edit Qualification Form */}
            {editingQualification && (
              <QualificationForm
                qualification={editingQualification}
                onSave={handleEditQualification}
                onCancel={() => setEditingQualification(null)}
                title="Qualifikationsperiode bearbeiten"
              />
            )}
          </div>
      </div>
      )}

      {activeTab === 'abteilungen' && (
        <div style={{ padding: '10px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h4 style={{ margin: 0 }}>Abteilungshistorie</h4>
            <button type="button" onClick={() => { setEditingDepartmentPeriod(null); setShowAddDepartmentPeriod(true); }} style={{ background: '#28a745', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '4px' }}>
              + Abteilung hinzufügen
            </button>
          </div>
          <table className="qual-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#f8f9fa', borderBottom: '2px solid #dee2e6' }}>
                <th style={{ padding: '12px', textAlign: 'left' }}>Abteilung</th>
                <th style={{ padding: '12px', textAlign: 'left' }}>Von</th>
                <th style={{ padding: '12px', textAlign: 'left' }}>Bis</th>
                <th style={{ padding: '12px', textAlign: 'center', width: '160px' }}>Aktionen</th>
              </tr>
            </thead>
            <tbody>
              {departmentPeriods.length > 0 ? (
                departmentPeriods.map(period => (
                  <tr key={period.id} style={{ borderBottom: '1px solid #dee2e6' }}>
                    <td style={{ padding: '12px' }}>{period.department === 'all' ? 'Abteilungsübergreifend (Alle Abteilungen)' : period.department}</td>
                    <td style={{ padding: '12px' }}>{period.startDate}</td>
                    <td style={{ padding: '12px' }}>{period.endDate || 'Laufend'}</td>
                    <td style={{ padding: '12px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <button type="button" onClick={() => { setEditingDepartmentPeriod(period); setShowAddDepartmentPeriod(true); }} style={{ background: '#007bff', color: 'white', border: 'none', padding: '4px 8px', borderRadius: '3px', marginRight: '6px' }}>Bearbeiten</button>
                      <button type="button" onClick={() => handleDeleteDepartmentPeriod(period.id)} style={{ background: '#dc3545', color: 'white', border: 'none', padding: '4px 8px', borderRadius: '3px' }}>Löschen</button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan={4} style={{ padding: '20px', textAlign: 'center', color: '#6c757d' }}>Keine Abteilungen hinterlegt</td></tr>
              )}
            </tbody>
          </table>
          {showAddDepartmentPeriod && (
            <DepartmentPeriodForm
              onSave={handleSaveDepartmentPeriod}
              onCancel={() => { setShowAddDepartmentPeriod(false); setEditingDepartmentPeriod(null); }}
              title={editingDepartmentPeriod ? "Abteilungszuordnung bearbeiten" : "Abteilung hinzufügen"}
              initialData={editingDepartmentPeriod || undefined}
            />
          )}
        </div>
      )}

      {activeTab === 'uebernahmen' && (
        <div style={{ padding: '4px 0', display: 'flex', flexDirection: 'column', gap: 20 }}>

          {/* BEREICH 1: ALTE RTW-SCHICHTEN (EINMALIGE ÜBERNAHME AUS ALTSYSTEM) */}
          {showOldRtwShiftsFeature && (() => {
            const hasYearCarryover = carryoverColumns.length > 0;
            return (
            <div style={{ padding: 14, border: '1px solid #bbf7d0', borderRadius: 8, background: '#f0fdf4' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 15, color: '#166534', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span>📦</span> Alte RTW-Schichten (Einmalige Übernahme aus Altsystem)
                  </h3>
                  <div style={{ fontSize: 12, color: '#15803d', marginTop: 3 }}>
                    Wird einmalig bei der Umstellung im ersten Jahr (ohne Vorjahresübertrag) erfasst. Noch zu fahrende Schichten werden bei Erfüllung des berechneten Jahressolls sukzessive auf das Soll addiert.
                  </div>
                </div>
                {!hasYearCarryover && (oldRtwShiftsTag > 0 || oldRtwShiftsNacht > 0 || oldRtwShifts !== 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Alte RTW-Schichten für diesen Mitarbeiter auf 0 zurücksetzen?')) {
                        setOldRtwShifts(0);
                        setOldRtwShiftsTag(0);
                        setOldRtwShiftsNacht(0);
                      }
                    }}
                    style={{ padding: '3px 8px', fontSize: 11, background: '#ffffff', border: '1px solid #86efac', borderRadius: 4, cursor: 'pointer', color: '#15803d', flexShrink: 0 }}
                  >
                    Auf 0 zurücksetzen
                  </button>
                )}
              </div>

              {hasYearCarryover && (
                <div style={{ padding: '8px 10px', marginBottom: 10, background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6, fontSize: 12, color: '#92400e' }}>
                  🔒 Es liegt bereits ein Jahresübertrag aus dem Vorjahr vor. Altschichten können nur im ersten Jahr (ohne Vorjahresübertrag) neu eingetragen werden; offene Altschichten werden beim Jahreswechsel automatisch fortgeführt.
                </div>
              )}

              {showOldRtwCalcFeature ? (
                <div style={{ opacity: hasYearCarryover ? 0.7 : 1 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 1fr', gap: 12, alignItems: 'center' }}>
                    <div>
                      <label style={{ fontSize: 12, display: 'block', marginBottom: 4, color: '#166534', fontWeight: 500 }}>
                        Gesamtzahl Altschichten:
                      </label>
                      <input
                        type="number"
                        disabled={hasYearCarryover}
                        value={oldRtwShifts === 0 ? '' : oldRtwShifts}
                        onChange={e => {
                          const val = e.target.value === '' ? 0 : Number(e.target.value);
                          setOldRtwShifts(Number.isFinite(val) ? val : 0);
                        }}
                        placeholder="0"
                        style={{ width: '100%', padding: '6px 8px', border: '1px solid #86efac', borderRadius: 4, fontSize: 13, boxSizing: 'border-box', background: hasYearCarryover ? '#f1f5f9' : '#fff' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, display: 'block', marginBottom: 4, color: '#166534', fontWeight: 500 }}>
                        ☀️ Tag-Überhang:
                      </label>
                      <input
                        type="number"
                        disabled={hasYearCarryover}
                        value={oldRtwShiftsTag === 0 ? '' : oldRtwShiftsTag}
                        onChange={e => {
                          const val = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value));
                          setOldRtwShiftsTag(val);
                          if (val > 0) {
                            setOldRtwShiftsNacht(0);
                          }
                        }}
                        min="0"
                        placeholder="0"
                        style={{ width: '100%', padding: '6px 8px', border: '1px solid #86efac', borderRadius: 4, fontSize: 13, boxSizing: 'border-box', background: hasYearCarryover ? '#f1f5f9' : '#fff' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, display: 'block', marginBottom: 4, color: '#166534', fontWeight: 500 }}>
                        🌙 Nacht-Überhang:
                      </label>
                      <input
                        type="number"
                        disabled={hasYearCarryover}
                        value={oldRtwShiftsNacht === 0 ? '' : oldRtwShiftsNacht}
                        onChange={e => {
                          const val = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value));
                          setOldRtwShiftsNacht(val);
                          if (val > 0) {
                            setOldRtwShiftsTag(0);
                          }
                        }}
                        min="0"
                        placeholder="0"
                        style={{ width: '100%', padding: '6px 8px', border: '1px solid #86efac', borderRadius: 4, fontSize: 13, boxSizing: 'border-box', background: hasYearCarryover ? '#f1f5f9' : '#fff' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, display: 'block', marginBottom: 4, color: '#166534', fontWeight: 500 }}>
                        Überhang:
                      </label>
                      <div style={{ padding: '6px 10px', background: '#dcfce7', border: '1px solid #86efac', borderRadius: 4, fontSize: 13, fontWeight: 700, color: '#166534', textAlign: 'center' }}>
                        {oldRtwShiftsTag > 0 ? `☀️ +${oldRtwShiftsTag} Tag` : oldRtwShiftsNacht > 0 ? `🌙 +${oldRtwShiftsNacht} Nacht` : '⚖️ Ausgeglichen (0)'}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 10, alignItems: 'center' }}>
                    <div>
                      <label style={{ fontSize: 12, display: 'block', marginBottom: 4, color: '#166534', fontWeight: 500 }}>
                        Aufteilen auf (Jahre):{' '}
                        <span style={{ fontWeight: 400, color: '#15803d' }}>
                          {oldRtwYears === oldRtwDefaultYears ? '(Abteilungs-Standard)' : '(Individuell)'}
                        </span>
                      </label>
                      <input
                        type="number"
                        disabled={hasYearCarryover}
                        value={oldRtwYears}
                        onChange={e => setOldRtwYears(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                        min="1"
                        max="10"
                        style={{ width: '100%', padding: '6px 8px', border: '1px solid #86efac', borderRadius: 4, fontSize: 13, boxSizing: 'border-box', background: hasYearCarryover ? '#f1f5f9' : '#fff' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, display: 'block', marginBottom: 4, color: '#166534', fontWeight: 500 }}>
                        Startjahr der Aufteilung:
                      </label>
                      <input
                        type="number"
                        disabled={hasYearCarryover}
                        value={oldRtwStartYear}
                        onChange={e => setOldRtwStartYear(Number(e.target.value) || new Date().getFullYear())}
                        min="2020"
                        max="2040"
                        style={{ width: '100%', padding: '6px 8px', border: '1px solid #86efac', borderRadius: 4, fontSize: 13, boxSizing: 'border-box', background: hasYearCarryover ? '#f1f5f9' : '#fff' }}
                      />
                    </div>
                  </div>
                  {oldRtwYears > 1 && (oldRtwShifts !== 0 || oldRtwShiftsTag > 0 || oldRtwShiftsNacht > 0) && (
                    <div style={{ marginTop: 8, padding: '6px 10px', background: '#dcfce7', border: '1px solid #86efac', borderRadius: 4, fontSize: 12, color: '#166534' }}>
                      <strong>📅 Geplante Jahresraten:</strong>{' '}
                      {Array.from({ length: oldRtwYears }, (_, idx) => {
                        const y = oldRtwStartYear + idx;
                        const s = getOldRtwAnnualShare(oldRtwShifts, oldRtwYears, idx);
                        const t = getOldRtwAnnualShare(oldRtwShiftsTag, oldRtwYears, idx);
                        const n = getOldRtwAnnualShare(oldRtwShiftsNacht, oldRtwYears, idx);
                        const tnText = t > 0 ? ` (+${t} Tag)` : n > 0 ? ` (+${n} Nacht)` : '';
                        return `${y}: ${s}${tnText}`;
                      }).join(' | ')}
                    </div>
                  )}
                  <div style={{ fontSize: 11, color: '#15803d', marginTop: 6 }}>
                    ℹ️ Gesamtzahl der noch zu fahrenden Altschichten (z. B. 10) und Tag/Nacht-Überhang (z. B. +2 Tag) sind unabhängig voneinander einstellbar.
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, opacity: hasYearCarryover ? 0.7 : 1 }}>
                  <label style={{ fontSize: 13, color: '#166534', fontWeight: 500 }}>
                    Alte Schichten gesamt:
                  </label>
                  <input
                    type="number"
                    disabled={hasYearCarryover}
                    value={oldRtwShifts === 0 ? '' : oldRtwShifts}
                    onChange={(e) => setOldRtwShifts(e.target.value === '' ? 0 : Number(e.target.value))}
                    placeholder="0"
                    style={{ width: 100, padding: '6px 8px', border: '1px solid #86efac', borderRadius: 4, background: hasYearCarryover ? '#f1f5f9' : '#fff' }}
                  />
                  <span style={{ fontSize: 12, color: '#15803d' }}>
                    (Wird im Dienstplan angezeigt, aber nicht zur aktuellen Ist-Berechnung addiert)
                  </span>
                </div>
              )}
            </div>
            );
          })()}

          {/* BEREICH 2: JÄHRLICHE SCHICHTÜBERNAHMEN (JAHRESÜBERTRAG) */}
          {showYearCarryoverFeature && (
            <div style={{ padding: 14, border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff' }}>
              <div style={{ marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 15, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span>🔄</span> Jährliche Schichtübernahmen (Jahresübertrag)
                </h3>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 3 }}>
                  Fortlaufende Übernahme zum Jahreswechsel (Schichtguthaben oder Rückstände). Für jedes Planungsjahr wird eine eigene Spalte geführt.
                </div>
              </div>

              {carryoverColumns.length === 0 ? (
                <div style={{ padding: 16, textAlign: 'center', color: '#64748b', background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: 6, marginBottom: 12, fontSize: 13 }}>
                  Keine Jahresübernahmen hinterlegt. Die Übernahme aus dem Vorjahr erfolgt in den Einstellungen (Vorplanungsdateien) des Dienstplans.
                </div>
              ) : (
                <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 6, marginBottom: 12 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, textAlign: 'left' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                        <th style={{ padding: '8px 12px', width: 160, color: '#475569', fontWeight: 600, borderRight: '1px solid #e2e8f0' }}>
                          Kennzahl / Saldo
                        </th>
                        {carryoverColumns.map(col => (
                          <th key={col.year} style={{ padding: '8px 12px', minWidth: 160, background: '#f0f9ff', color: '#0369a1', fontWeight: 600, borderRight: '1px solid #bae6fd' }}>
                            Übernahme {col.year}<br />
                            <span style={{ fontSize: 11, fontWeight: 'normal', color: '#0284c7' }}>aus Vorjahr {col.year - 1}</span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {/* 1. Zeile: Tagschichten */}
                      <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '8px 12px', fontWeight: 500, color: '#334155', borderRight: '1px solid #e2e8f0' }}>
                          ☀️ Tagschichten (Überhang)
                        </td>
                        {carryoverColumns.map((col, idx) => (
                          <td key={col.year} style={{ padding: '6px 12px', borderRight: '1px solid #e2e8f0', background: '#f0f9ff' }}>
                            <input
                              type="number"
                              value={col.carryover_tag === 0 ? '' : col.carryover_tag}
                              onChange={e => {
                                const val = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value));
                                const updated = [...carryoverColumns];
                                updated[idx] = {
                                  ...updated[idx],
                                  carryover_tag: val,
                                  carryover_nacht: val > 0 ? 0 : updated[idx].carryover_nacht
                                };
                                setCarryoverColumns(updated);
                              }}
                              placeholder="0"
                              style={{ width: '100%', padding: '5px 8px', border: '1px solid #7dd3fc', borderRadius: 4, fontSize: 13, boxSizing: 'border-box' }}
                            />
                          </td>
                        ))}
                      </tr>

                      {/* 2. Zeile: Nachtschichten */}
                      <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '8px 12px', fontWeight: 500, color: '#334155', borderRight: '1px solid #e2e8f0' }}>
                          🌙 Nachtschichten (Überhang)
                        </td>
                        {carryoverColumns.map((col, idx) => (
                          <td key={col.year} style={{ padding: '6px 12px', borderRight: '1px solid #e2e8f0', background: '#f0f9ff' }}>
                            <input
                              type="number"
                              value={col.carryover_nacht === 0 ? '' : col.carryover_nacht}
                              onChange={e => {
                                const val = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value));
                                const updated = [...carryoverColumns];
                                updated[idx] = {
                                  ...updated[idx],
                                  carryover_nacht: val,
                                  carryover_tag: val > 0 ? 0 : updated[idx].carryover_tag
                                };
                                setCarryoverColumns(updated);
                              }}
                              placeholder="0"
                              style={{ width: '100%', padding: '5px 8px', border: '1px solid #7dd3fc', borderRadius: 4, fontSize: 13, boxSizing: 'border-box' }}
                            />
                          </td>
                        ))}
                      </tr>

                      {/* 3. Zeile: WE-Schichten */}
                      <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '8px 12px', fontWeight: 500, color: '#334155', borderRight: '1px solid #e2e8f0' }}>
                          🏖️ WE-Schichten
                        </td>
                        {carryoverColumns.map((col, idx) => (
                          <td key={col.year} style={{ padding: '6px 12px', borderRight: '1px solid #e2e8f0', background: '#f0f9ff' }}>
                            <input
                              type="number"
                              value={col.carryover_weekend === 0 ? '' : col.carryover_weekend}
                              onChange={e => {
                                const val = e.target.value === '' ? 0 : Number(e.target.value);
                                const updated = [...carryoverColumns];
                                updated[idx] = { ...updated[idx], carryover_weekend: val };
                                setCarryoverColumns(updated);
                              }}
                              placeholder="0"
                              style={{ width: '100%', padding: '5px 8px', border: '1px solid #7dd3fc', borderRadius: 4, fontSize: 13, boxSizing: 'border-box' }}
                            />
                          </td>
                        ))}
                      </tr>

                      {/* 4. Zeile: Gesamt-Schichten */}
                      <tr style={{ borderBottom: '1px solid #f1f5f9', background: '#f8fafc' }}>
                        <td style={{ padding: '8px 12px', fontWeight: 600, color: '#1e293b', borderRight: '1px solid #e2e8f0' }}>
                          Gesamt-Schichten
                        </td>
                        {carryoverColumns.map((col, idx) => (
                          <td key={col.year} style={{ padding: '6px 12px', borderRight: '1px solid #e2e8f0', background: '#f0f9ff' }}>
                            <input
                              type="number"
                              value={col.carryover_shifts === 0 ? '' : col.carryover_shifts}
                              onChange={e => {
                                const val = e.target.value === '' ? 0 : Number(e.target.value);
                                const updated = [...carryoverColumns];
                                updated[idx] = { ...updated[idx], carryover_shifts: val };
                                setCarryoverColumns(updated);
                              }}
                              placeholder="0"
                              style={{ width: '100%', padding: '5px 8px', border: '1px solid #7dd3fc', borderRadius: 4, fontSize: 13, fontWeight: 700, boxSizing: 'border-box' }}
                            />
                          </td>
                        ))}
                      </tr>

                      {/* 5. Zeile: Notiz */}
                      <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '8px 12px', fontWeight: 500, color: '#475569', borderRight: '1px solid #e2e8f0' }}>
                          Notiz / Bemerkung
                        </td>
                        {carryoverColumns.map((col, idx) => (
                          <td key={col.year} style={{ padding: '6px 12px', borderRight: '1px solid #e2e8f0' }}>
                            <input
                              type="text"
                              value={col.note || ''}
                              onChange={e => {
                                const updated = [...carryoverColumns];
                                updated[idx] = { ...updated[idx], note: e.target.value };
                                setCarryoverColumns(updated);
                              }}
                              placeholder="z.B. Übertrag Vorjahr"
                              style={{ width: '100%', padding: '4px 6px', border: '1px solid #cbd5e1', borderRadius: 4, fontSize: 12, boxSizing: 'border-box' }}
                            />
                          </td>
                        ))}
                      </tr>

                      {/* 6. Zeile: Aktionen */}
                      <tr>
                        <td style={{ padding: '8px 12px', fontWeight: 500, color: '#64748b', borderRight: '1px solid #e2e8f0' }}>
                          Aktion
                        </td>
                        {carryoverColumns.map(col => (
                          <td key={col.year} style={{ padding: '6px 12px', borderRight: '1px solid #e2e8f0' }}>
                            <button
                              type="button"
                              onClick={() => removeYearColumn(col.year)}
                              style={{ padding: '3px 8px', fontSize: 11, background: '#fee2e2', border: '1px solid #fca5a5', borderRadius: 4, cursor: 'pointer', color: '#dc2626' }}
                            >
                              🗑️ Entfernen
                            </button>
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              <div style={{ marginTop: 10, padding: '8px 12px', background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 6, fontSize: 12, color: '#0369a1' }}>
                <strong>Saldo-Hinweis:</strong> Positiv = Guthaben, Negativ = Rückstand. Fließt in das Jahressaldo, die Tag/Nacht-Balance und das Wochenendkonto ein.
              </div>
            </div>
          )}

          {/* BEREICH 3: GEZIELTE SCHICHTÜBERNAHMEN */}
          {showShiftTransferFeature && (
            <div style={{ border: '1px solid #dee2e6', borderRadius: 8, padding: 12, background: '#f8f9fa' }}>
              <h4 style={{ marginTop: 0, marginBottom: 6, fontSize: 14 }}>Gezielte Schichtübernahmen</h4>
              <p style={{ marginTop: 0, marginBottom: 8, color: '#666', fontSize: 12 }}>
                Neue Übernahmen aus dieser Ansicht setzen automatisch <strong>{name || 'diese Person'}</strong> als Empfänger.
              </p>
              <button
                type="button"
                onClick={() => setShowShiftTransferManager(true)}
                style={{ padding: '6px 12px', background: '#007bff', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: 12 }}
              >
                Übernahmen verwalten
              </button>
            </div>
          )}
        </div>
      )}

      </div>

      <div
        style={{
          borderTop: '1px solid #eee',
          paddingTop: 12,
          paddingBottom: 12,
          background: 'var(--bg)',
          display: 'flex',
          gap: 8,
          justifyContent: 'flex-end',
          flexShrink: 0
        }}
      >
        <button onClick={handleSave} style={{ backgroundColor: '#007bff', color: 'white', padding: '8px 16px', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Speichern</button>
        <button onClick={() => window.close()} style={{ padding: '8px 16px', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer' }}>Abbrechen</button>
      </div>

      {showShiftTransferManager && (
        <ShiftTransferManager
          onClose={() => setShowShiftTransferManager(false)}
          fixedToPersonId={id}
        />
      )}
    </div>
  );
};

export default EditPerson;

// Mounten
import { createRoot } from 'react-dom/client';
const container = document.getElementById('edit-person-root');
if (container) {
  const root = createRoot(container);
  root.render(<EditPerson />);
}
