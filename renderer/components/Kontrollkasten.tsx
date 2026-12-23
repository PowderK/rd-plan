import React from 'react';
import styles from './MonthTabs.module.css';

// Grid-Layout-Konstanten
const GRID_CONFIG = {
  columns: 'minmax(80px, auto) 55px 20px 20px 40px 72px',
  gap: 8,
  marginBottom: 6,
};

const WAAGE_CONFIG = {
  width: 48,
  height: 8,
  gap: 3,
};

interface KontrollkastenItem {
  key: string;
  name: string;
  target: number | string;
  count: number;
  cumDiff: number;
  nef: number;
  itw: number;
  weekend?: number;
  total: number;
  drivenYear?: number;
  tag?: number;
  nacht?: number;
  rdTag?: number; // RTW+NEF Tag ohne ITW (für dynamische Nachtdienstquote)
  rdNacht?: number; // RTW+NEF Nacht ohne ITW (für dynamische Nachtdienstquote)
  rest: number;
  ue50?: boolean;
  lpal?: boolean;
  hlfb?: boolean;
  taucher?: boolean;
  teilzeit?: number;
  presenceRemainingByPerson?: number;
  oldRtwShifts?: number;
  oldRtwTag?: number;
  oldRtwNacht?: number;
  oldRtwProgress?: any;
  carryover?: number;
  carryoverTag?: number;
  carryoverNacht?: number;
  carryoverWeekend?: number;
  effectiveYearSoll?: number;
  baseYearSoll?: number;
  hasTransfer?: boolean;
  isItwExternal?: boolean;
}

const MONTH_NAMES = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'
];

interface KontrollkastenProps {
  items: KontrollkastenItem[];
  highlightedPersonKey: string | null;
  setHighlightedPersonKey: (key: string | null) => void;
  mixColor: (t: number) => { r: number; g: number; b: number };
  minNR: number;
  maxNR: number;
  presenceRemainingByPerson: Record<string, number>;
  assignedRemainingByPerson: Record<string, number>;
  renderPresenceMeter: (value: number, height: number) => JSX.Element;
  showOldRtwShifts?: boolean;
  showWeekendShifts?: boolean;
  showItw?: boolean;
  availablePersonKeys?: Set<string>;
  currentMonth?: number;
  dynamicNightQuota?: number | null;
}

export const Kontrollkasten: React.FC<KontrollkastenProps> = ({
  items,
  highlightedPersonKey,
  setHighlightedPersonKey,
  mixColor,
  minNR,
  maxNR,
  presenceRemainingByPerson,
  assignedRemainingByPerson,
  renderPresenceMeter,
  showOldRtwShifts = false,
  showWeekendShifts = false,
  showItw = true,
  availablePersonKeys,
  currentMonth,
  dynamicNightQuota = null,
}) => {
  // Dynamisches Grid-Layout
  const wCol = showWeekendShifts ? '22px ' : '';
  const altCol = showOldRtwShifts ? '24px ' : '';
  const itwCol = showItw ? '20px ' : '';
  const columns = `max-content 55px 20px ${itwCol}${wCol}${altCol}40px 72px`;

  const { minWeekend, maxWeekend } = React.useMemo(() => {
    if (!showWeekendShifts) return { minWeekend: 0, maxWeekend: 0 };
    const eligible = items.filter(it => typeof it.weekend === 'number' && !it.ue50 && !it.lpal && !it.hlfb);
    const minW = eligible.length ? Math.min(...eligible.map(it => it.weekend!)) : 0;
    const maxW = eligible.length ? Math.max(...eligible.map(it => it.weekend!)) : 0;
    return { minWeekend: minW, maxWeekend: maxW };
  }, [items, showWeekendShifts]);

  return (
    <div className={styles.sidebarList} style={{
      display: 'grid',
      gridTemplateColumns: columns,
      alignItems: 'center',
      columnGap: GRID_CONFIG.gap,
      rowGap: GRID_CONFIG.marginBottom,
    }}>
      {/* Header-Zeile */}
      <div style={{ display: 'contents' }}>
        <span 
          style={{ textAlign: 'right', paddingRight: 4, fontWeight: 600, fontSize: 10, color: '#374151', paddingBottom: 1, borderBottom: '1px solid var(--line)', cursor: 'help' }}
          title="Mitarbeitername. Klick auf den Namen hebt die Person und ihre Dienste in der Einteilung hervor."
        >
          Name
        </span>
        <span 
          style={{ textAlign: 'center', paddingRight: 4, fontWeight: 600, fontSize: 10, color: '#374151', paddingBottom: 1, borderBottom: '1px solid var(--line)', cursor: 'help' }}
          title="Soll | Ist: Berechnetes Schichtsoll im Monat vs. tatsächlich eingeteilte Schichten. Die Mini-Waage darunter zeigt den kumulierten Jahrestrend (Rot nach links = im Rückstand, Grün nach rechts = im Vorsprung)."
        >
          Soll | Ist
        </span>
        <span 
          style={{ textAlign: 'center', paddingRight: 4, fontWeight: 600, fontSize: 10, color: '#374151', paddingBottom: 1, borderBottom: '1px solid var(--line)', cursor: 'help' }}
          title="NEF: Gesamtzahl der eingeteilten NEF-Schichten im Jahr."
        >
          NEF
        </span>
        {showItw && (
          <span 
            style={{ textAlign: 'center', paddingRight: 4, fontWeight: 600, fontSize: 10, color: '#374151', paddingBottom: 1, borderBottom: '1px solid var(--line)', cursor: 'help' }}
            title="ITW: Anzahl der eingeteilten ITW-Schichten im aktuellen Monat."
          >
            ITW
          </span>
        )}
        {showWeekendShifts && (
          <span 
            style={{ textAlign: 'center', paddingRight: 4, fontSize: 9, fontWeight: 600, color: '#374151', paddingBottom: 1, borderBottom: '1px solid var(--line)', cursor: 'help' }}
            title="WE: Geleistete Wochenendschichten im Vergleich zur Abteilung (Grün = überdurchschnittlich viele, Rot = unterdurchschnittlich viele)."
          >
            WE
          </span>
        )}
        {showOldRtwShifts && (
          <span 
            style={{ textAlign: 'center', paddingRight: 4, fontSize: 9, fontWeight: 600, color: '#374151', paddingBottom: 1, borderBottom: '1px solid var(--line)', cursor: 'help' }}
            title="Alt: Historische/alte RTW-Schichten."
          >
            Alt
          </span>
        )}
        <span 
          style={{ textAlign: 'center', paddingRight: 4, fontWeight: 600, fontSize: 10, color: '#374151', paddingBottom: 1, borderBottom: '1px solid var(--line)', cursor: 'help' }}
          title="Ges. (Jahressaldo): Differenz zwischen geleisteten Ist-Schichten und Soll-Schichten im Jahr (Gesamt). Negativ = noch Schichten offen, Positiv = Jahressoll übererfüllt. Ampelfarbe: Grün = guter Puffer, Gelb = mittlerer Bereich, Rot = kritisch. Bei Ü50/LPAL ohne Restwert."
        >
          Ges.
        </span>
        <span 
          style={{ textAlign: 'center', fontWeight: 600, fontSize: 10, color: '#374151', paddingBottom: 1, borderBottom: '1px solid var(--line)', cursor: 'help' }}
          title="T/N | Rest: Oben: Tag/Nacht-Verhältnis (Rot links = Tag-Überhang, Blau rechts = Nacht-Überhang). Unten: Restkapazität (Rest V) im Vergleich zum offenen Jahresbedarf (Dynamische Schwellen je nach Planungsmonat: Weiß = Jahressoll erfüllt, Grün = ausreichender Puffer, Gelb = knapp / auf Kante genäht, Rot = kritisch / Defizit)."
        >
          T/N | Rest
        </span>
      </div>

      {/* Items */}
      {
        items.map((it, idx) => {
          const isEligible = !it.ue50 && !it.lpal && !it.isItwExternal && typeof it.rest === 'number' && Number.isFinite(it.rest);
          let restStyle: React.CSSProperties | undefined = undefined;
          if (isEligible) {
            const fte = Math.max(0.01, (it.teilzeit || 100) / 100);
            const normRest = it.rest / fte;
            const t = maxNR > minNR ? (normRest - minNR) / (maxNR - minNR) : 0.5;
            const col = mixColor(t);
            const bg = `rgba(${col.r}, ${col.g}, ${col.b}, 0.18)`;
            const border = `1px solid rgba(${col.r}, ${col.g}, ${col.b}, 0.35)`;
            restStyle = { background: bg, borderRadius: 4, border, padding: '2px 6px' };
          }

          let weekendColor: string | undefined = undefined;
          if (showWeekendShifts && typeof it.weekend === 'number' && !it.ue50 && !it.lpal && !it.hlfb) {
            if (maxWeekend > minWeekend) {
              // INVERTED: 1 = max (Grün), 0 = min (Rot)
              const tW = (it.weekend - minWeekend) / (maxWeekend - minWeekend);
              const colW = mixColor(tW);
              weekendColor = `rgb(${colW.r}, ${colW.g}, ${colW.b})`;
            } else {
              const colW = mixColor(0.5);
              weekendColor = `rgb(${colW.r}, ${colW.g}, ${colW.b})`;
            }
          }

          const personMetaDetails = [
            it.teilzeit && it.teilzeit < 100 ? `${it.teilzeit}% Teilzeit` : null,
            it.ue50 ? 'Ü50' : null,
            it.lpal ? 'LPAL' : null,
            it.hlfb ? 'HLF-B' : null,
            it.taucher ? 'Fachgruppe' : null,
            it.isItwExternal ? 'ITW Extern' : null,
          ].filter(Boolean).join(' • ');

          const personTooltip = `${it.name}${personMetaDetails ? ` (${personMetaDetails})` : ''} — Klicken zum Hervorheben in der Einteilung`;

          const trendDiffText = it.cumDiff > 0 
            ? `${it.cumDiff} Schicht(en) im Rückstand / Nachholbedarf (Rot)` 
            : it.cumDiff < 0 
              ? `${Math.abs(it.cumDiff)} Schicht(en) im Vorsprung (Grün)` 
              : 'Genau im Plan (Soll = Ist)';

          const altInfo = it.oldRtwShifts ? ` (inkl. ${it.oldRtwShifts} offene Altschichten)` : '';
          const sollIstTooltip = `${it.name}: ${it.target === '' ? 0 : it.target} Soll | ${it.count} Ist im Monat${it.hasTransfer ? ' (inkl. Schichtübernahme)' : ''}${altInfo} — Jahrestrend: ${trendDiffText}`;

          return (
            <React.Fragment key={idx}>
              <div
                className={styles.sidebarItem}
                style={{ display: 'contents' }}
              >
                {/* Name */}
                <span
                  className={styles.sidebarName}
                  onClick={() => setHighlightedPersonKey(highlightedPersonKey === it.key ? null : it.key)}
                  title={personTooltip}
                  style={{
                    color: it.lpal ? '#fd7e14' : it.ue50 ? '#dc3545' : it.hlfb ? '#1565c0' : (it.isItwExternal ? '#6b7280' : undefined),
                    cursor: 'pointer',
                    fontWeight: highlightedPersonKey === it.key ? 700 : undefined,
                    backgroundColor: availablePersonKeys?.has(it.key) ? (it.isItwExternal ? '#f3f4f6' : '#e8f5e9') : (it.isItwExternal ? '#f9fafb' : undefined),
                    fontStyle: it.isItwExternal ? 'italic' : undefined,
                    textDecoration: highlightedPersonKey === it.key ? 'underline' : undefined,
                    whiteSpace: 'nowrap',
                    textAlign: 'right',
                    borderRight: it.taucher ? '3.5px solid #1976d2' : '1px solid var(--line)',
                    paddingRight: 4,
                  }}
                >
                  {it.name}
                </span>

                {/* Soll/Ist mit Waage */}
                <div 
                  title={sollIstTooltip}
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, borderRight: '1px solid var(--line)', paddingRight: 4, cursor: 'help' }}
                >
                  <span className={styles.sidebarVal} style={{ fontSize: 11, color: it.hasTransfer ? '#3b82f6' : undefined, fontWeight: it.hasTransfer ? 600 : undefined }}>
                    {(it.target === '' ? '–' : it.target) + ' | ' + it.count}
                  </span>
                  {renderPresenceMeter(it.cumDiff, 5)}
                </div>

                {/* NEF */}
                <span 
                  className={styles.sidebarVal} 
                  title={`${it.name}: ${it.nef} NEF-Schicht(en) im Jahr (Gesamt)`}
                  style={{ textAlign: 'center', fontSize: 11, borderRight: '1px solid var(--line)', paddingRight: 4, cursor: 'help' }}
                >
                  {it.nef}
                </span>

                {showItw && (
                  <span 
                    className={styles.sidebarVal} 
                    title={`${it.name}: ${it.itw} ITW-Schicht(en) in diesem Monat`}
                    style={{ textAlign: 'center', fontSize: 11, borderRight: '1px solid var(--line)', paddingRight: 4, cursor: 'help' }}
                  >
                    {it.itw}
                  </span>
                )}

                {/* WE */}
                {showWeekendShifts && (
                  <span 
                    className={styles.sidebarVal} 
                    title={
                      it.carryoverWeekend
                        ? `${it.name}: ${typeof it.weekend === 'number' ? it.weekend : 0} Wochenendschicht(en) (davon ${it.carryoverWeekend > 0 ? `+${it.carryoverWeekend}` : it.carryoverWeekend} Übertrag aus Vorjahr)`
                        : `${it.name}: ${typeof it.weekend === 'number' ? it.weekend : 0} Wochenendschicht(en)`
                    }
                    style={{ textAlign: 'center', fontSize: 11, borderRight: '1px solid var(--line)', paddingRight: 4, color: weekendColor, fontWeight: weekendColor ? 600 : undefined, cursor: 'help' }}
                  >
                    {typeof it.weekend === 'number' ? it.weekend : '–'}
                  </span>
                )}

                {/* Alte RTW-Schichten */}
                {showOldRtwShifts && (
                  <span 
                    className={styles.sidebarVal} 
                    title={(() => {
                      if (!it.oldRtwProgress) return `${it.name}: ${it.oldRtwShifts || 0} alte RTW-Schichten`;
                      const monthlyParts = Array.isArray(it.oldRtwProgress.completedByMonth)
                        ? it.oldRtwProgress.completedByMonth
                            .map((cnt: number, mIdx: number) => (cnt > 0 ? `${MONTH_NAMES[mIdx].slice(0, 3)}: ${cnt}` : null))
                            .filter(Boolean)
                        : [];
                      const monthlyLine = monthlyParts.length > 0 ? `\nAbgebaut in Monaten: ${monthlyParts.join(', ')}` : '';
                      return `${it.name}: Alte RTW-Schichten aus Altsystem: ${it.oldRtwProgress.initialTotal} (${it.oldRtwProgress.initialTag} Tag, ${it.oldRtwProgress.initialNacht} Nacht)\n` +
                        (it.oldRtwProgress.initialTotal < 0
                          ? `Guthaben (vom Jahressoll abgezogen): ${it.oldRtwProgress.addedToSoll} Schichten`
                          : `Bereits abgeleistet: ${it.oldRtwProgress.completedTotal} (${it.oldRtwProgress.completedTag} Tag, ${it.oldRtwProgress.completedNacht} Nacht)\n` +
                            `Noch offen: ${it.oldRtwProgress.remainingTotal} (${it.oldRtwProgress.remainingTag} Tag, ${it.oldRtwProgress.remainingNacht} Nacht)\n` +
                            `Auf Jahressoll addiert: +${it.oldRtwProgress.addedToSoll} Schichten${monthlyLine}`);
                    })()}
                    style={{
                      textAlign: 'center',
                      fontSize: 11,
                      borderRight: '1px solid var(--line)',
                      paddingRight: 4,
                      color: it.oldRtwProgress && (it.oldRtwProgress.initialTotal < 0 || (it.oldRtwProgress.remainingTotal === 0 && it.oldRtwProgress.initialTotal > 0)) ? '#16a34a' : '#666',
                      fontWeight: it.oldRtwProgress && (it.oldRtwProgress.initialTotal < 0 || (it.oldRtwProgress.remainingTotal === 0 && it.oldRtwProgress.initialTotal > 0)) ? 700 : undefined,
                      cursor: 'help'
                    }}
                  >
                    {it.oldRtwShifts || 0}
                  </span>
                )}

                {/* Gesamt */}
                {!it.ue50 && !it.lpal && (
                  <span 
                    className={styles.sidebarVal} 
                    title={(() => {
                      if (typeof it.rest !== 'number') return `${it.name} Jahressaldo: –`;
                      const oldTotal = it.oldRtwProgress ? it.oldRtwProgress.initialTotal : (it.oldRtwShifts || 0);
                      const oldSollStr = oldTotal > 0 ? ` + ${oldTotal} Altschichten = ${it.effectiveYearSoll}` : oldTotal < 0 ? ` - ${Math.abs(oldTotal)} Altschichten-Guthaben = ${it.effectiveYearSoll}` : '';
                      const carryoverStr = it.carryover ? ` | Übertrag Vorjahr: ${it.carryover > 0 ? `+${it.carryover}` : it.carryover}` : '';
                      return `${it.name} Jahressaldo (Gesamt): ${it.rest > 0 ? `+${it.rest}` : it.rest} Schichten\n` +
                        `(Geleistet: ${it.drivenYear ?? it.total ?? 0} | Jahressoll: ${it.baseYearSoll ?? '–'}${oldSollStr}${carryoverStr})`;
                    })()}
                    style={{ ...restStyle, textAlign: 'center', fontSize: 11, borderRight: '1px solid var(--line)', paddingRight: 4, cursor: 'help' }}
                  >
                    {Number.isFinite(it.rest) ? it.rest : '–'}
                  </span>
                )}
                {(it.ue50 || it.lpal) && (
                  <span 
                    className={styles.sidebarVal} 
                    title={`${it.name}: Kein fester Jahresrest (Sonderstatus ${it.ue50 ? 'Ü50' : 'LPAL'})`}
                    style={{ textAlign: 'center', fontSize: 11, borderRight: '1px solid var(--line)', paddingRight: 4, cursor: 'help' }}
                  >
                    –
                  </span>
                )}

                {/* Tag/Nacht Waage und Rest V untereinander */}
                {!it.ue50 && !it.lpal && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: WAAGE_CONFIG.gap, alignItems: 'center' }}>
                    {/* Tag/Nacht Waage */}
                    {(() => {
                      const useDynamicQuota = typeof dynamicNightQuota === 'number' && dynamicNightQuota > 0 && dynamicNightQuota < 1;
                      const tagCount = it.tag || 0;
                      const nachtCount = it.nacht || 0;
                      const quotaTagCount = it.rdTag ?? tagCount;
                      const quotaNachtCount = it.rdNacht ?? nachtCount;
                      const quotaTotal = quotaTagCount + quotaNachtCount;
                      const expectedNightCurrent = useDynamicQuota ? quotaTotal * (dynamicNightQuota as number) : 0;
                      const expectedNightYear = useDynamicQuota && typeof it.effectiveYearSoll === 'number'
                        ? Math.round(it.effectiveYearSoll * (dynamicNightQuota as number))
                        : null;
                      // Positiv = mehr Tag / weniger Nacht als Soll (rot links), Negativ = mehr Nacht als Soll (blau rechts)
                      const diff = useDynamicQuota
                        ? Number(((expectedNightCurrent - quotaNachtCount) * 2).toFixed(1))
                        : (tagCount - nachtCount);
                      const tnDiffText = useDynamicQuota
                        ? (Math.abs(expectedNightCurrent - quotaNachtCount) < 0.05
                            ? 'im Nacht-Soll'
                            : (expectedNightCurrent > quotaNachtCount
                                ? `${(expectedNightCurrent - quotaNachtCount).toFixed(1).replace('.', ',')} Nacht-Schicht(en) unter Quote`
                                : `${(quotaNachtCount - expectedNightCurrent).toFixed(1).replace('.', ',')} Nacht-Schicht(en) über Quote`))
                        : (diff > 0
                            ? `${diff} mehr Tag-Schicht(en)`
                            : diff < 0
                              ? `${Math.abs(diff)} mehr Nacht-Schicht(en)`
                              : 'ausgeglichen');

                      const tagParts: string[] = [];
                      if (it.carryoverTag) tagParts.push(`${it.carryoverTag > 0 ? `+${it.carryoverTag}` : it.carryoverTag} Übertrag`);
                      if (it.oldRtwTag) tagParts.push(`${it.oldRtwTag > 0 ? `+${it.oldRtwTag}` : it.oldRtwTag} Alt-Überhang`);
                      const tagDetail = tagParts.length > 0 ? ` (${tagParts.join(', ')})` : '';

                      const nachtParts: string[] = [];
                      if (it.carryoverNacht) nachtParts.push(`${it.carryoverNacht > 0 ? `+${it.carryoverNacht}` : it.carryoverNacht} Übertrag`);
                      if (it.oldRtwNacht) nachtParts.push(`${it.oldRtwNacht > 0 ? `+${it.oldRtwNacht}` : it.oldRtwNacht} Alt-Überhang`);
                      const nachtDetail = nachtParts.length > 0 ? ` (${nachtParts.join(', ')})` : '';

                      const quotaInfo = useDynamicQuota
                        ? `\nDynamische Quote: ${((dynamicNightQuota as number) * 100).toFixed(1).replace('.', ',')} % Nacht (ohne ITW)` +
                          `\nBisher Nacht-Soll: ${expectedNightCurrent.toFixed(1).replace('.', ',')} | Nacht-Ist: ${quotaNachtCount}` +
                          (expectedNightYear !== null ? `\nIndividuelles Jahres-Nachtsoll: ${expectedNightYear} Schichten` : '')
                        : '';
                      const tnTooltip = `${it.name} Tag/Nacht-Verhältnis: ${tagCount} Tag${tagDetail} / ${nachtCount} Nacht${nachtDetail} (${tnDiffText})${quotaInfo}`;

                      return (
                        <div
                          title={tnTooltip}
                          style={{
                            position: 'relative',
                            width: WAAGE_CONFIG.width,
                            height: WAAGE_CONFIG.height,
                            background: '#eef2f7',
                            borderRadius: 3,
                            cursor: 'help',
                          }}
                        >
                          <div
                            style={{
                              position: 'absolute',
                              left: '50%',
                              top: 0,
                              bottom: 0,
                              width: 1,
                              background: '#cbd5e1',
                              zIndex: 1,
                            }}
                          />
                          {(() => {
                            if (diff === 0 && tagCount === 0 && nachtCount === 0) return null;

                            const maxVal = 5;
                            const percentage = Math.min(1, Math.abs(diff) / maxVal);
                            const width = percentage * 50;

                            return (
                              <>
                                {/* Wenn mehr Tag-Schichten: Balken nach links (rot) */}
                                {diff > 0 && (
                                  <div
                                    style={{
                                      position: 'absolute',
                                      right: '50%',
                                      width: `${width}%`,
                                      top: 0,
                                      bottom: 0,
                                      background: '#ef4444',
                                      borderTopLeftRadius: 3,
                                      borderBottomLeftRadius: 3,
                                    }}
                                  />
                                )}
                                {/* Wenn mehr Nacht-Schichten: Balken nach rechts (blau) */}
                                {diff < 0 && (
                                  <div
                                    style={{
                                      position: 'absolute',
                                      left: '50%',
                                      width: `${width}%`,
                                      top: 0,
                                      bottom: 0,
                                      background: '#3b82f6',
                                      borderTopRightRadius: 3,
                                      borderBottomRightRadius: 3,
                                    }}
                                  />
                                )}
                              </>
                            );
                          })()}
                        </div>
                      );
                    })()}

                    {/* Rest V Anzeige */}
                    {(() => {
                      const isFulfilled = typeof it.rest === 'number' && it.rest >= 0;
                      const pres = presenceRemainingByPerson[it.key] || 0;
                      const assigned = assignedRemainingByPerson[it.key] || 0;
                      const remain = Math.max(0, pres - assigned);
                      const needed = typeof it.rest === 'number' && it.rest < 0 ? Math.abs(it.rest) : 0;
                      const distance = remain - needed;

                      // Wenn Jahresschichten erfüllt und im Plus: Anzeige nicht mehr benötigt, weißer Kasten
                      if (isFulfilled || needed <= 0) {
                        const restVTooltip = `${it.name} Restkapazität (Rest V): Jahressoll bereits erfüllt / im Plus (${typeof it.rest === 'number' && it.rest >= 0 ? `+${it.rest}` : it.rest} Schichten)`;
                        return (
                          <div
                            title={restVTooltip}
                            style={{
                              width: WAAGE_CONFIG.width,
                              height: WAAGE_CONFIG.height,
                              background: '#ffffff',
                              border: '1px solid #e2e8f0',
                              borderRadius: 3,
                              boxSizing: 'border-box',
                              cursor: 'help',
                            }}
                          />
                        );
                      }

                      // Dynamische Schwellenwerte je nach verbleibenden Monaten im Planungsjahr
                      const mIndex = typeof currentMonth === 'number' ? Math.max(0, Math.min(11, currentMonth)) : 0;
                      const monthsLeft = Math.max(1, 12 - mIndex);
                      const monthName = MONTH_NAMES[mIndex];

                      const fte = Math.max(0.2, (it.teilzeit || 100) / 100);

                      let barColor = '#34c759';
                      let statusText = 'ausreichend Puffer';
                      let thresholdInfo = '';

                      if (monthsLeft === 1) {
                        // Letzter Monat (Dezember):
                        // distance < 0: Rechnerisches Defizit (Soll kann nicht mehr erfüllt werden) -> ROT
                        // distance === 0: Genau passend, kein Ausfallpuffer -> GELB
                        // distance >= 1: Mindestens eine Schicht Puffer -> GRÜN
                        if (distance < 0) {
                          barColor = '#ef4444';
                          statusText = 'Defizit – Soll rechnerisch nicht mehr erreichbar';
                        } else if (distance === 0) {
                          barColor = '#f59e0b';
                          statusText = 'auf Kante genäht – kein Ausfallpuffer';
                        } else {
                          barColor = '#34c759';
                          statusText = 'Soll problemlos erreichbar';
                        }
                        thresholdInfo = 'Dezember-Modus: Rot < 0, Gelb = 0, Grün ≥ 1';
                      } else {
                        // 2 bis 12 Monate verbleibend: dynamisch mit Restmonaten & Teilzeit skaliert
                        const baseRed = Math.max(0, Math.floor((monthsLeft - 1) * 0.4));
                        const baseYellow = Math.max(1, Math.round(monthsLeft * 0.7));
                        const effRed = Math.max(0, Math.floor(baseRed * fte));
                        const effYellow = Math.max(effRed + 1, Math.round(baseYellow * fte));

                        if (distance < 0 || distance <= effRed) {
                          barColor = '#ef4444';
                          statusText = distance < 0 ? 'Defizit – Soll rechnerisch nicht mehr erreichbar' : 'kritisch geringer Puffer';
                        } else if (distance <= effYellow) {
                          barColor = '#f59e0b';
                          statusText = 'knapper Puffer';
                        } else {
                          barColor = '#34c759';
                          statusText = 'guter Puffer';
                        }
                        thresholdInfo = `Dynamische Schwelle (${monthName}, ${monthsLeft} Mon. verbleibend): Rot ≤ ${effRed}, Gelb ≤ ${effYellow}, Grün > ${effYellow}`;
                      }

                      const bufferStr = distance >= 0 ? `+${distance}` : `${distance}`;
                      const restVTooltip = `${it.name} Restkapazität (Rest V): ${remain} freie Schichten verfügbar vs. ${needed} noch benötigt (Puffer: ${bufferStr} Schichten | Status: ${statusText} | ${thresholdInfo})`;

                      return (
                        <div
                          title={restVTooltip}
                          style={{
                            width: WAAGE_CONFIG.width,
                            height: WAAGE_CONFIG.height,
                            background: barColor,
                            borderRadius: 3,
                            cursor: 'help',
                          }}
                        />
                      );
                    })()}
                  </div>
                )}
                {(it.ue50 || it.lpal) && <div></div>}
              </div>
            </React.Fragment>
          );
        })
      }
    </div >
  );
};
