import React, { useState, useEffect } from 'react';
import './styles.css';

interface QualificationPeriod {
  qualType: string;
  startYM: string;
  endYM: string;
  active: boolean;
}

// Qualification Form Component für neue Person
interface QualificationFormProps {
  qualification?: QualificationPeriod;
  onSave: (qualification: QualificationPeriod) => void;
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

  useEffect(() => {
    const loadQualificationTypes = async () => {
      try {
        const types = await (window as any).api.getQualificationTypes();
        const activeTypes = types.filter((t: any) => t.active).map((t: any) => t.name);
        setQualificationTypes(activeTypes);
      } catch (error) {
        // console.error('Failed to load qualification types:', error);
        setQualificationTypes([
          'Fahrzeugführer',
          'Fahrzeugführer HLF-B',
          'NEF',
          'ITW Maschinist',
          'ITW Fahrzeugführer'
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

    onSave({
      qualType,
      startYM,
      endYM: isUnlimited ? '' : endYM,
      active: true
    });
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
              <option value="">{loading ? 'Lade...' : 'Bitte wählen...'}</option>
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
              Hinzufügen
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface DepartmentPeriod {
  department: string;
  startDate: string;
  endDate: string | null;
}

const DepartmentPeriodForm: React.FC<{
  onSave: (p: DepartmentPeriod) => void;
  onCancel: () => void;
  title: string;
}> = ({ onSave, onCancel, title }) => {
  const [department, setDepartment] = useState('1. Abteilung');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [isUnlimited, setIsUnlimited] = useState(true);

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
      <div style={{ background: 'white', padding: '24px', borderRadius: '8px', width: '480px' }}>
        <h3 style={{ marginTop: 0, marginBottom: '20px' }}>{title}</h3>
        <div style={{ marginBottom: '16px' }}>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>Abteilung *</label>
          <select value={department} onChange={e => setDepartment(e.target.value)} style={{ width: '100%', padding: '8px' }}>
            <option value="1. Abteilung">1. Abteilung</option>
            <option value="2. Abteilung">2. Abteilung</option>
            <option value="3. Abteilung">3. Abteilung</option>
            <option value="all">Abteilungsübergreifend (Alle Abteilungen)</option>
          </select>
        </div>
        <div style={{ marginBottom: '16px' }}>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>Start-Datum *</label>
          <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} style={{ width: '100%', padding: '8px' }} />
        </div>
        <div style={{ marginBottom: '16px' }}>
          <label style={{ display: 'flex', alignItems: 'center', marginBottom: '6px' }}>
            <input type="checkbox" checked={isUnlimited} onChange={e => setIsUnlimited(e.target.checked)} style={{ marginRight: '8px' }} />
            Laufend
          </label>
          {!isUnlimited && <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} style={{ width: '100%', padding: '8px' }} />}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
          <button onClick={onCancel} style={{ background: '#6c757d', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '4px' }}>Abbrechen</button>
          <button onClick={() => onSave({ department, startDate, endDate: isUnlimited ? null : endDate })} style={{ background: '#007bff', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '4px' }}>Hinzufügen</button>
        </div>
      </div>
    </div>
  );
};

const AddPerson: React.FC = () => {
  const [name, setName] = useState('');
  const [vorname, setVorname] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [teilzeit, setTeilzeit] = useState(100);
  const [department, setDepartment] = useState('1. Abteilung');
  const [personnelNumber, setPersonnelNumber] = useState('');
  const [roleId, setRoleId] = useState<number | ''>('');
  const [oldRtwShifts, setOldRtwShifts] = useState<number>(0);
  const [oldRtwShiftsTag, setOldRtwShiftsTag] = useState<number>(0);
  const [oldRtwShiftsNacht, setOldRtwShiftsNacht] = useState<number>(0);
  const [showOldRtwShiftsFeature, setShowOldRtwShiftsFeature] = useState(false);
  const [showOldRtwCalcFeature, setShowOldRtwCalcFeature] = useState(false);
  const [roles, setRoles] = useState<Array<{ id: number; name: string }>>([]);
  const [qualifications, setQualifications] = useState<QualificationPeriod[]>([]);
  const [departmentPeriods, setDepartmentPeriods] = useState<DepartmentPeriod[]>([]);
  const [showAddQualification, setShowAddQualification] = useState(false);
  const [showAddDepartment, setShowAddDepartment] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [rolesLoading, setRolesLoading] = useState(true);

  useEffect(() => {
    const loadRoles = async () => {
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
            const raw = await (window as any).api.getSetting('roles');
            if (raw) {
              const parsed = JSON.parse(String(raw));
              list = Array.isArray(parsed) ? parsed : [];
            }
          } catch (error) {
            console.warn('Failed to load legacy roles from settings:', error);
            list = [];
          }
        }

        setRoles(list.map((r: any) => ({ id: Number(r.id), name: String(r.name || r.id) })));
      } catch (error) {
        console.warn('Unexpected error loading roles:', error);
        setRoles([]);
      } finally {
        setRolesLoading(false);
      }
    };
    const loadSettings = async () => {
      try {
        const feat = await (window as any).api.getSetting(`feature_old_rtw_shifts_${department}`);
        setShowOldRtwShiftsFeature(feat === 'true' || feat === true);
        const calcFeat = await (window as any).api.getSetting(`feature_old_rtw_calc_${department}`);
        setShowOldRtwCalcFeature(calcFeat === 'true' || calcFeat === true);
      } catch (error) {
        console.warn('Failed to load feature_old_rtw_shifts setting:', error);
      }
    };

    loadRoles();
    loadSettings();
  }, [department]);

  const handleAddQualification = (qual: QualificationPeriod) => {
    if (editingIndex !== null) {
      const updated = [...qualifications];
      updated[editingIndex] = qual;
      setQualifications(updated);
      setEditingIndex(null);
    } else {
      setQualifications([...qualifications, qual]);
    }
    setShowAddQualification(false);
  };

  const handleEditQualification = (index: number) => {
    setEditingIndex(index);
    setShowAddQualification(true);
  };

  const handleDeleteQualification = (index: number) => {
    setQualifications(qualifications.filter((_, i) => i !== index));
  };

  const handleAddDepartment = (p: DepartmentPeriod) => {
    setDepartmentPeriods([...departmentPeriods, p]);
    setShowAddDepartment(false);
  };

  const handleSave = async () => {
    if (!name.trim() || !vorname.trim()) {
      alert('Bitte Name und Vorname eingeben.');
      return;
    }

    if (!personnelNumber.trim()) {
      alert('Bitte eine Personalnummer eingeben.');
      return;
    }

    if (roleId === '') {
      alert('Bitte eine Rolle auswählen.');
      return;
    }

    try {
      // Person erstellen
      const result = await (window as any).api.addPerson({ 
        name, 
        vorname, 
        birthDate: birthDate || null,
        teilzeit,
        department: departmentPeriods.length > 0 ? departmentPeriods[0].department : '1. Abteilung',
        personnelNumber: personnelNumber.trim(),
        roleId,
        oldRtwShifts: showOldRtwCalcFeature ? (oldRtwShiftsTag + oldRtwShiftsNacht) : oldRtwShifts,
        oldRtwShiftsTag,
        oldRtwShiftsNacht,
        fahrzeugfuehrer: false,
        fahrzeugfuehrerHLFB: false,
        nef: false,
        itwMaschinist: false,
        itwFahrzeugfuehrer: false
      });

      // Automatisch Aktivitätszeitraum ab aktuellem Monat erstellen
      if (result && result.id) {
        const now = new Date();
        const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        
        await (window as any).api.addPersonnelActivePeriod({
          personId: result.id,
          startYM: currentYM,
          endYM: null,
          description: 'Erstellung',
          active: true
        });
      }

      // Qualifikationen hinzufügen
      if (result && result.id && qualifications.length > 0) {
        for (const qual of qualifications) {
          await (window as any).api.addQualificationPeriod({
            personId: result.id,
            ...qual
          });
        }
      }

      // Abteilungsperioden hinzufügen
      if (result && result.id && departmentPeriods.length > 0) {
        for (const dp of departmentPeriods) {
          await (window as any).api.addPersonnelDepartmentPeriod({
            personId: result.id,
            department: dp.department,
            startDate: dp.startDate,
            endDate: dp.endDate
          });
        }
      }
      
      if (window.opener) window.opener.postMessage('personnel-updated', '*');
      window.close();
    } catch (error) {
      // console.error('Fehler beim Hinzufügen der Person:', error);
      alert('Fehler beim Speichern!');
    }
  };

  return (
    <div style={{ padding: '24px', fontFamily: 'Arial, sans-serif' }}>
      <h2 style={{ marginTop: 0, marginBottom: '24px', color: '#333' }}>Personal hinzufügen</h2>
      
      <div style={{ marginBottom: '16px' }}>
        <label style={{ display: 'block', marginBottom: '6px', fontWeight: 500 }}>
          Name *
        </label>
        <input
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Nachname"
          style={{
            width: '100%',
            padding: '10px',
            border: '1px solid #ddd',
            borderRadius: '4px',
            fontSize: '14px',
            boxSizing: 'border-box'
          }}
        />
      </div>

      <div style={{ marginBottom: '16px' }}>
        <label style={{ display: 'block', marginBottom: '6px', fontWeight: 500 }}>
          Vorname *
        </label>
        <input
          type="text"
          value={vorname}
          onChange={e => setVorname(e.target.value)}
          placeholder="Vorname"
          style={{
            width: '100%',
            padding: '10px',
            border: '1px solid #ddd',
            borderRadius: '4px',
            fontSize: '14px',
            boxSizing: 'border-box'
          }}
        />
      </div>

      <div style={{ marginBottom: '16px' }}>
        <label style={{ display: 'block', marginBottom: '6px', fontWeight: 500 }}>
          Geburtsdatum
        </label>
        <input
          type="date"
          value={birthDate}
          onChange={e => setBirthDate(e.target.value)}
          style={{
            width: '100%',
            padding: '10px',
            border: '1px solid #ddd',
            borderRadius: '4px',
            fontSize: '14px',
            boxSizing: 'border-box'
          }}
        />
      </div>

      <div style={{ marginBottom: '24px' }}>
        <label style={{ display: 'block', marginBottom: '6px', fontWeight: 500 }}>
          Teilzeit (%)
        </label>
        <input
          type="number"
          value={teilzeit}
          min={0}
          max={100}
          onChange={e => setTeilzeit(Number(e.target.value))}
          style={{
            width: '100%',
            padding: '10px',
            border: '1px solid #ddd',
            borderRadius: '4px',
            fontSize: '14px',
            boxSizing: 'border-box'
          }}
        />
      </div>

      {showOldRtwShiftsFeature && (
        <div style={{ marginBottom: '24px', padding: '12px', border: '1px solid #dee2e6', borderRadius: '4px', background: '#f8f9fa' }}>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>
            Alte RTW-Schichten (aus Altsystem)
          </label>
          {showOldRtwCalcFeature ? (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 8 }}>
                <div>
                  <label style={{ fontSize: '13px', display: 'block', marginBottom: 4 }}>☀️ Noch zu fahrende Tagschichten:</label>
                  <input
                    type="number"
                    value={oldRtwShiftsTag === 0 ? '' : oldRtwShiftsTag}
                    onChange={e => setOldRtwShiftsTag(e.target.value === '' ? 0 : Number(e.target.value))}
                    min="0"
                    placeholder="0"
                    style={{ width: '100%', padding: '8px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '13px', display: 'block', marginBottom: 4 }}>🌙 Noch zu fahrende Nachtschichten:</label>
                  <input
                    type="number"
                    value={oldRtwShiftsNacht === 0 ? '' : oldRtwShiftsNacht}
                    onChange={e => setOldRtwShiftsNacht(e.target.value === '' ? 0 : Number(e.target.value))}
                    min="0"
                    placeholder="0"
                    style={{ width: '100%', padding: '8px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
              <div style={{ fontSize: '0.85em', color: '#475569', marginTop: 4 }}>
                Gesamt: <strong>{oldRtwShiftsTag + oldRtwShiftsNacht}</strong> Schichten. Sobald das berechnete Jahressoll im laufenden Jahr erfüllt ist, werden diese noch zu fahrenden Schichten sukzessive auf das Soll addiert, bis alle Altschichten abgeleistet wurden.
              </div>
            </div>
          ) : (
            <>
              <input
                type="number"
                value={oldRtwShifts === 0 ? '' : oldRtwShifts}
                onChange={e => setOldRtwShifts(e.target.value === '' ? 0 : Number(e.target.value))}
                min="0"
                placeholder="0"
                style={{
                  width: '100%',
                  padding: '10px',
                  border: '1px solid #ddd',
                  borderRadius: '4px',
                  fontSize: '14px',
                  boxSizing: 'border-box'
                }}
              />
              <div style={{ fontSize: '0.85em', color: '#666', marginTop: '4px' }}>
                Dieser Wert wird im Dienstplan angezeigt, aber <strong>nicht</strong> zur aktuellen Ist-Berechnung addiert.
              </div>
            </>
          )}
        </div>
      )}

      <div style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <h3 style={{ margin: 0, fontSize: '16px' }}>Abteilungs-Zugehörigkeit *</h3>
          <button type="button" onClick={() => setShowAddDepartment(true)} style={{ background: '#28a745', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '4px', cursor: 'pointer', fontSize: '13px' }}>
            + Abteilung
          </button>
        </div>
        {departmentPeriods.length > 0 ? (
          <div style={{ border: '1px solid #ddd', borderRadius: '4px' }}>
            {departmentPeriods.map((dp, i) => (
              <div key={i} style={{ padding: '12px', borderBottom: i < departmentPeriods.length - 1 ? '1px solid #eee' : 'none', display: 'flex', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontWeight: 500 }}>{dp.department === 'all' ? 'Abteilungsübergreifend (Alle Abteilungen)' : dp.department}</div>
                  <div style={{ fontSize: '13px', color: '#666' }}>{dp.startDate} bis {dp.endDate || 'Laufend'}</div>
                </div>
                <button type="button" onClick={() => setDepartmentPeriods(departmentPeriods.filter((_, idx) => idx !== i))} style={{ background: '#dc3545', color: 'white', border: 'none', padding: '4px 8px', borderRadius: '3px', fontSize: '12px' }}>Löschen</button>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ padding: '16px', background: '#f8f9fa', border: '1px dashed #ddd', borderRadius: '4px', textAlign: 'center', color: '#dc3545', fontSize: '14px' }}>
            Bitte mindestens eine Abteilung hinzufügen!
          </div>
        )}
      </div>

      <div style={{ marginBottom: '16px' }}>
        <label style={{ display: 'block', marginBottom: '6px', fontWeight: 500 }}>
          Personalnummer *
        </label>
        <input
          type="text"
          value={personnelNumber}
          onChange={e => setPersonnelNumber(e.target.value)}
          placeholder="z.B. H123456"
          style={{
            width: '100%',
            padding: '10px',
            border: '1px solid #ddd',
            borderRadius: '4px',
            fontSize: '14px',
            boxSizing: 'border-box'
          }}
        />
      </div>

      <div style={{ marginBottom: '24px' }}>
        <label style={{ display: 'block', marginBottom: '6px', fontWeight: 500 }}>
          Rolle *
        </label>
        <select
          value={roleId}
          onChange={e => setRoleId(e.target.value === '' ? '' : Number(e.target.value))}
          disabled={rolesLoading}
          style={{
            width: '100%',
            padding: '10px',
            border: '1px solid #ddd',
            borderRadius: '4px',
            fontSize: '14px',
            boxSizing: 'border-box'
          }}
        >
          <option value="">{rolesLoading ? 'Lade Rollen...' : 'Bitte wählen'}</option>
          {roles.map(r => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
        </select>
      </div>

      {/* Qualifikationen Sektion */}
      <div style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <h3 style={{ margin: 0, fontSize: '16px' }}>Qualifikationen</h3>
          <button
            type="button"
            onClick={() => {
              setEditingIndex(null);
              setShowAddQualification(true);
            }}
            style={{
              background: '#28a745',
              color: 'white',
              border: 'none',
              padding: '6px 12px',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '13px'
            }}
          >
            + Qualifikation
          </button>
        </div>

        {qualifications.length > 0 ? (
          <div style={{ border: '1px solid #ddd', borderRadius: '4px' }}>
            {qualifications.map((qual, index) => (
              <div
                key={index}
                style={{
                  padding: '12px',
                  borderBottom: index < qualifications.length - 1 ? '1px solid #eee' : 'none',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 500, marginBottom: '4px' }}>{qual.qualType}</div>
                  <div style={{ fontSize: '13px', color: '#666' }}>
                    {qual.startYM} {qual.endYM ? `bis ${qual.endYM}` : '(unbegrenzt)'}
                    {!qual.active && <span style={{ color: '#dc3545', marginLeft: '8px' }}>(Inaktiv)</span>}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => handleEditQualification(index)}
                    style={{
                      background: '#007bff',
                      color: 'white',
                      border: 'none',
                      padding: '6px 12px',
                      borderRadius: '4px',
                      cursor: 'pointer',
                      fontSize: '12px'
                    }}
                  >
                    Bearbeiten
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteQualification(index)}
                    style={{
                      background: '#dc3545',
                      color: 'white',
                      border: 'none',
                      padding: '6px 12px',
                      borderRadius: '4px',
                      cursor: 'pointer',
                      fontSize: '12px'
                    }}
                  >
                    Löschen
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{
            padding: '16px',
            background: '#f8f9fa',
            border: '1px dashed #ddd',
            borderRadius: '4px',
            textAlign: 'center',
            color: '#666',
            fontSize: '14px'
          }}>
            Noch keine Qualifikationen hinzugefügt
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          onClick={handleSave}
          style={{
            flex: 1,
            background: '#007bff',
            color: 'white',
            border: 'none',
            padding: '12px 24px',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '14px',
            fontWeight: 500
          }}
        >
          Speichern
        </button>
        <button
          onClick={() => window.close()}
          style={{
            flex: 1,
            background: '#6c757d',
            color: 'white',
            border: 'none',
            padding: '12px 24px',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '14px',
            fontWeight: 500
          }}
        >
          Abbrechen
        </button>
      </div>

      {/* Qualifikations-Form Modal */}
      {showAddQualification && (
        <QualificationForm
          qualification={editingIndex !== null ? qualifications[editingIndex] : undefined}
          onSave={handleAddQualification}
          onCancel={() => {
            setShowAddQualification(false);
            setEditingIndex(null);
          }}
          title={editingIndex !== null ? 'Qualifikation bearbeiten' : 'Qualifikation hinzufügen'}
        />
      )}

      {/* Abteilungs-Form Modal */}
      {showAddDepartment && (
        <DepartmentPeriodForm
          onSave={handleAddDepartment}
          onCancel={() => setShowAddDepartment(false)}
          title="Abteilung hinzufügen"
        />
      )}
    </div>
  );
};

export default AddPerson;

// Mounten
import { createRoot } from 'react-dom/client';
const container = document.getElementById('add-person-root');
if (container) {
  const root = createRoot(container);
  root.render(<AddPerson />);
}
