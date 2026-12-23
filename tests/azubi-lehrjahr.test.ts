import { describe, it, expect } from 'vitest';
import { getAzubiLehrjahrForDate, getAzubiLehrjahrForMonth } from '../renderer/utils/personPeriods';

describe('Azubi-Lehrjahr nach Planungszeitraum', () => {
  const azubi = {
    lehrjahr: 2, // statischer Wert aus aktuellem Datum (z. B. Juli)
    periods: [
      { start_date: '2025-08-01', end_date: '2026-07-31', lehrjahr: 2 },
      { start_date: '2026-08-01', end_date: '2027-07-31', lehrjahr: 3 },
    ],
  };

  it('liefert im Juli 2026 das 2. Lehrjahr und ab August 2026 das 3. Lehrjahr (auch wenn heute Juli ist)', () => {
    expect(getAzubiLehrjahrForDate(azubi, '2026-07-31')).toBe(2);
    expect(getAzubiLehrjahrForDate(azubi, '2026-08-01')).toBe(3);

    expect(getAzubiLehrjahrForMonth(azubi, 2026, 6)).toBe(2); // Juli (0-basiert = 6)
    expect(getAzubiLehrjahrForMonth(azubi, 2026, 7)).toBe(3); // August (0-basiert = 7)
  });

  it('fällt ohne Zeiträume sauber auf das statische Lehrjahr zurück', () => {
    expect(getAzubiLehrjahrForDate({ lehrjahr: 1 }, '2026-08-15')).toBe(1);
    expect(getAzubiLehrjahrForMonth({ lehrjahr: 1 }, 2026, 7)).toBe(1);
  });
});
