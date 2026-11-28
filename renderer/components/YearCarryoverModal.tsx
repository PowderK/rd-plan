import React, { useEffect, useState } from 'react';
import { calculateYearEndCarryovers, CarryoverCandidate } from '../utils/carryoverCalculator';

interface YearCarryoverModalProps {
    isOpen: boolean;
    onClose: () => void;
    prevYear: number;
    targetYear: number;
    departmentName: string;
    onApplied?: () => void;
}

export const YearCarryoverModal: React.FC<YearCarryoverModalProps> = ({
    isOpen,
    onClose,
    prevYear,
    targetYear,
    departmentName,
    onApplied
}) => {
    const [isLoading, setIsLoading] = useState(false);
    const [candidates, setCandidates] = useState<CarryoverCandidate[]>([]);
    const [isApplying, setIsApplying] = useState(false);
    const [updateOldShifts, setUpdateOldShifts] = useState(true);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [filter, setFilter] = useState('');

    useEffect(() => {
        if (!isOpen) {
            setCandidates([]);
            setErrorMsg(null);
            return;
        }

        let isMounted = true;
        const load = async () => {
            setIsLoading(true);
            setErrorMsg(null);
            try {
                const list = await calculateYearEndCarryovers(prevYear, departmentName);
                if (isMounted) {
                    setCandidates(list);
                }
            } catch (err: any) {
                if (isMounted) {
                    setErrorMsg(err?.message || 'Fehler beim Berechnen der Jahresüberträge.');
                }
            } finally {
                if (isMounted) setIsLoading(false);
            }
        };

        load();
        return () => { isMounted = false; };
    }, [isOpen, prevYear, departmentName]);

    if (!isOpen) return null;

    const countSurplus = candidates.filter(c => c.finalRest > 0).length;
    const countDeficit = candidates.filter(c => c.finalRest < 0).length;
    const countBalanced = candidates.filter(c => c.finalRest === 0).length;

    const filtered = candidates.filter(c =>
        c.personName.toLowerCase().includes(filter.toLowerCase())
    );

    const handleApply = async () => {
        const api = (window as any).api;
        if (!api) return;

        const confirmMsg = `Möchten Sie die berechneten Jahresüberträge für ${candidates.length} Mitarbeiter verbindlich in das Planungsjahr ${targetYear} übernehmen?`;
        if (!window.confirm(confirmMsg)) return;

        setIsApplying(true);
        try {
            for (const c of candidates) {
                // Speichere in year_carryovers
                await api.setYearCarryover?.(
                    c.personId,
                    targetYear,
                    c.finalRest,
                    c.remainingOldTag,
                    c.remainingOldNacht,
                    `Übertrag aus ${prevYear}`
                );

                // Wenn gewünscht, aktualisiere die offenen alten RTW-Schichten auf Personalebene
                if (updateOldShifts) {
                    try {
                        const person = await api.getPerson?.(c.personId);
                        if (person) {
                            person.old_rtw_shifts_tag = c.remainingOldTag;
                            person.old_rtw_shifts_nacht = c.remainingOldNacht;
                            person.old_rtw_shifts = c.remainingOldTotal;
                            await api.updatePerson?.(person);
                        }
                    } catch { }
                }
            }

            alert(`Jahresübertrag für ${candidates.length} Mitarbeiter aus dem Jahr ${prevYear} erfolgreich in das Jahr ${targetYear} übernommen!`);
            onApplied?.();
            onClose();
        } catch (err: any) {
            alert(`Fehler beim Speichern der Überträge: ${err?.message || err}`);
        } finally {
            setIsApplying(false);
        }
    };

    return (
        <div style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(3px)',
            zIndex: 10000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20
        }}>
            <div style={{
                background: '#ffffff',
                borderRadius: 12,
                width: '100%',
                maxWidth: 850,
                maxHeight: '90vh',
                display: 'flex',
                flexDirection: 'column',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                overflow: 'hidden'
            }}>
                {/* Header */}
                <div style={{
                    padding: '18px 24px',
                    borderBottom: '1px solid #e2e8f0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: '#f8fafc'
                }}>
                    <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <h2 style={{ margin: 0, fontSize: 18, color: '#0f172a', fontWeight: 700 }}>
                                🔄 1-Klick-Jahresübertrag
                            </h2>
                            <span style={{
                                background: '#e0f2fe',
                                color: '#0369a1',
                                padding: '2px 8px',
                                borderRadius: 4,
                                fontSize: '0.8em',
                                fontWeight: 600
                            }}>
                                {departmentName}
                            </span>
                        </div>
                        <div style={{ fontSize: '0.85em', color: '#64748b', marginTop: 4 }}>
                            Finale Endsalden aus Vorjahr <strong>{prevYear}</strong> berechnen und in Planungsjahr <strong>{targetYear}</strong> übernehmen.
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isApplying}
                        style={{
                            background: 'none',
                            border: 'none',
                            fontSize: 22,
                            color: '#94a3b8',
                            cursor: 'pointer',
                            padding: '4px 8px'
                        }}
                    >
                        ✕
                    </button>
                </div>

                {/* Content */}
                <div style={{ padding: 24, overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {isLoading ? (
                        <div style={{ textAlign: 'center', padding: '60px 0', color: '#64748b' }}>
                            <div style={{ fontSize: 32, marginBottom: 12 }}>⏳</div>
                            <div style={{ fontWeight: 600 }}>Berechne Jahresendsalden für {prevYear}...</div>
                            <div style={{ fontSize: '0.85em', marginTop: 4 }}>Hamilton-Soll, Ist-Schichten und Altschichten-Tilgung werden ermittelt.</div>
                        </div>
                    ) : errorMsg ? (
                        <div style={{ padding: 16, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, color: '#991b1b' }}>
                            <strong>Fehler bei der Berechnung:</strong> {errorMsg}
                        </div>
                    ) : (
                        <>
                            {/* KPI Banner */}
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
                                <div style={{ background: '#f8fafc', padding: '10px 14px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                                    <div style={{ fontSize: '0.75em', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>Mitarbeiter</div>
                                    <div style={{ fontSize: 20, fontWeight: 700, color: '#0f172a', marginTop: 2 }}>{candidates.length}</div>
                                </div>
                                <div style={{ background: '#f0fdf4', padding: '10px 14px', borderRadius: 8, border: '1px solid #bbf7d0' }}>
                                    <div style={{ fontSize: '0.75em', color: '#166534', textTransform: 'uppercase', fontWeight: 600 }}>Guthaben (+)</div>
                                    <div style={{ fontSize: 20, fontWeight: 700, color: '#15803d', marginTop: 2 }}>{countSurplus} Kollege(n)</div>
                                </div>
                                <div style={{ background: '#fef2f2', padding: '10px 14px', borderRadius: 8, border: '1px solid #fecaca' }}>
                                    <div style={{ fontSize: '0.75em', color: '#991b1b', textTransform: 'uppercase', fontWeight: 600 }}>Rückstand (−)</div>
                                    <div style={{ fontSize: 20, fontWeight: 700, color: '#dc2626', marginTop: 2 }}>{countDeficit} Kollege(n)</div>
                                </div>
                                <div style={{ background: '#f8fafc', padding: '10px 14px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                                    <div style={{ fontSize: '0.75em', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>Ausgeglichen (0)</div>
                                    <div style={{ fontSize: 20, fontWeight: 700, color: '#475569', marginTop: 2 }}>{countBalanced} Kollege(n)</div>
                                </div>
                            </div>

                            {/* Search */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                                <input
                                    type="text"
                                    placeholder="🔍 Mitarbeiter filtern..."
                                    value={filter}
                                    onChange={(e) => setFilter(e.target.value)}
                                    style={{
                                        padding: '6px 12px',
                                        borderRadius: 6,
                                        border: '1px solid #cbd5e1',
                                        fontSize: '0.9em',
                                        width: 250
                                    }}
                                />
                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.85em', color: '#475569', cursor: 'pointer' }}>
                                    <input
                                        type="checkbox"
                                        checked={updateOldShifts}
                                        onChange={(e) => setUpdateOldShifts(e.target.checked)}
                                    />
                                    Verbleibende alte RTW-Schichten in Stammdaten fortschreiben
                                </label>
                            </div>

                            {/* Table */}
                            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85em' }}>
                                    <thead>
                                        <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                                            <th style={{ padding: '8px 12px' }}>Mitarbeiter</th>
                                            <th style={{ padding: '8px 12px', textAlign: 'center' }}>Ist ({prevYear})</th>
                                            <th style={{ padding: '8px 12px', textAlign: 'center' }}>Soll ({prevYear})</th>
                                            <th style={{ padding: '8px 12px', textAlign: 'center' }}>Vorübertrag</th>
                                            <th style={{ padding: '8px 12px', textAlign: 'center' }}>Übertrag für {targetYear}</th>
                                            <th style={{ padding: '8px 12px', textAlign: 'center' }}>Offene Altschichten</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filtered.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} style={{ padding: '24px 0', textAlign: 'center', color: '#94a3b8' }}>
                                                    Keine Mitarbeiter gefunden.
                                                </td>
                                            </tr>
                                        ) : (
                                            filtered.map((c, idx) => {
                                                const isEven = idx % 2 === 0;
                                                return (
                                                    <tr key={c.personId} style={{ background: isEven ? '#fff' : '#f8fafc', borderBottom: '1px solid #f1f5f9' }}>
                                                        <td style={{ padding: '8px 12px', fontWeight: 600, color: '#1e293b' }}>
                                                            {c.personName}
                                                        </td>
                                                        <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                                                            {c.prevIst}
                                                        </td>
                                                        <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                                                            {c.effectiveSoll} {c.effectiveSoll !== c.prevSoll && <small style={{ color: '#0369a1' }} title="Inkl. Tilgung alter Schichten">({c.prevSoll} + {c.effectiveSoll - c.prevSoll})</small>}
                                                        </td>
                                                        <td style={{ padding: '8px 12px', textAlign: 'center', color: c.prevCarryover > 0 ? '#16a34a' : (c.prevCarryover < 0 ? '#dc2626' : '#64748b') }}>
                                                            {c.prevCarryover > 0 ? `+${c.prevCarryover}` : c.prevCarryover}
                                                        </td>
                                                        <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                                                            {c.finalRest > 0 ? (
                                                                <span style={{ background: '#dcfce7', color: '#166534', padding: '3px 8px', borderRadius: 4, fontWeight: 700 }}>
                                                                    +{c.finalRest} (Guthaben)
                                                                </span>
                                                            ) : c.finalRest < 0 ? (
                                                                <span style={{ background: '#fee2e2', color: '#991b1b', padding: '3px 8px', borderRadius: 4, fontWeight: 700 }}>
                                                                    {c.finalRest} (Rückstand)
                                                                </span>
                                                            ) : (
                                                                <span style={{ background: '#f1f5f9', color: '#475569', padding: '3px 8px', borderRadius: 4, fontWeight: 600 }}>
                                                                    0 (Ausgeglichen)
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                                                            {c.remainingOldTotal > 0 ? (
                                                                <span style={{ color: '#0284c7', fontWeight: 600 }} title={`☀️ ${c.remainingOldTag} Tag / 🌙 ${c.remainingOldNacht} Nacht`}>
                                                                    ☀️ {c.remainingOldTag} / 🌙 {c.remainingOldNacht}
                                                                </span>
                                                            ) : (
                                                                <span style={{ color: '#94a3b8' }}>–</span>
                                                            )}
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                </div>

                {/* Footer */}
                <div style={{
                    padding: '16px 24px',
                    borderTop: '1px solid #e2e8f0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    gap: 12,
                    background: '#f8fafc'
                }}>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isApplying}
                        style={{
                            padding: '8px 16px',
                            background: '#fff',
                            border: '1px solid #cbd5e1',
                            borderRadius: 6,
                            fontWeight: 600,
                            color: '#475569',
                            cursor: isApplying ? 'not-allowed' : 'pointer'
                        }}
                    >
                        Abbrechen
                    </button>
                    <button
                        type="button"
                        onClick={handleApply}
                        disabled={isApplying || isLoading || candidates.length === 0}
                        style={{
                            padding: '8px 18px',
                            background: '#16a34a',
                            border: 'none',
                            borderRadius: 6,
                            fontWeight: 600,
                            color: '#fff',
                            cursor: (isApplying || isLoading || candidates.length === 0) ? 'not-allowed' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                            opacity: (isApplying || isLoading || candidates.length === 0) ? 0.6 : 1
                        }}
                    >
                        {isApplying ? '⏳ Übernehme Überträge...' : `✓ Jetzt für ${targetYear} übernehmen`}
                    </button>
                </div>
            </div>
        </div>
    );
};
