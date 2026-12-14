/**
 * Smart Input Parsing Helpers for Telegram Mini App (TMA)
 * Handles smart continuous strings for time, date, and monetary amounts.
 */

/**
 * Smart Time Input Parser
 * Parses input like '0605' -> '06:05', '0506' -> '05:06', '1430' -> '14:30', '9' -> '09:00', '6 5' -> '06:05'.
 */
export function parseSmartTime(input: string): string {
  if (!input) return '';
  const trimmed = input.trim();
  
  // If already matches HH:mm format exactly
  if (/^([01]?\d|2[0-3]):[0-5]\d$/.test(trimmed)) {
    const [h, m] = trimmed.split(':');
    return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
  }

  // Handle delimiters like spaces, dots, commas, colons
  if (/[.,\s:]/.test(trimmed)) {
    const parts = trimmed.split(/[.,\s:]+/).filter(Boolean);
    if (parts.length >= 2) {
      let h = parseInt(parts[0], 10);
      let m = parseInt(parts[1], 10);
      if (isNaN(h)) h = 0;
      if (isNaN(m)) m = 0;
      h = Math.min(23, Math.max(0, h));
      m = Math.min(59, Math.max(0, m));
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }

  // Strip non-digits
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  let h = 0;
  let m = 0;

  if (digits.length === 1) {
    h = parseInt(digits, 10);
    m = 0;
  } else if (digits.length === 2) {
    const num = parseInt(digits, 10);
    if (num <= 23) {
      h = num;
      m = 0;
    } else {
      h = Math.floor(num / 10);
      m = (num % 10) * 10;
    }
  } else if (digits.length === 3) {
    // e.g. "605" -> 6:05, "506" -> 5:06, "930" -> 9:30
    h = parseInt(digits.slice(0, 1), 10);
    m = parseInt(digits.slice(1), 10);
  } else {
    // 4 digits e.g. "0605" -> 06:05, "1430" -> 14:30
    h = parseInt(digits.slice(0, 2), 10);
    m = parseInt(digits.slice(2, 4), 10);
  }

  h = Math.min(23, Math.max(0, h));
  m = Math.min(59, Math.max(0, m));

  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Smart Date Input Parser
 * Parses continuous input into 'YYYY-MM-DD' and 'DD.MM.YYYY'.
 * Default Year: If year is omitted, defaults automatically to the current system year (e.g. 2026).
 */
export function parseSmartDate(input: string, fallbackYear?: number): { formatted: string; isoDate: string } {
  const currentYear = fallbackYear || new Date().getFullYear();
  if (!input) {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    return { formatted: `${dd}.${mm}.${yyyy}`, isoDate: `${yyyy}-${mm}-${dd}` };
  }

  const trimmed = input.trim();

  // If input is already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-');
    return { formatted: `${d}.${m}.${y}`, isoDate: trimmed };
  }

  // Handle separators (dots, slashes, spaces, hyphens)
  const parts = trimmed.split(/[./\s-]+/).filter(Boolean);
  let day = 1;
  let month = 1;
  let year = currentYear;

  if (parts.length >= 2) {
    day = parseInt(parts[0], 10) || 1;
    month = parseInt(parts[1], 10) || 1;
    if (parts[2]) {
      let yr = parseInt(parts[2], 10);
      if (yr < 100) yr += 2000;
      year = yr;
    }
  } else {
    // Pure numeric digits e.g. "0510" -> 05 Oct, "051026" -> 05 Oct 2026
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length >= 4) {
      day = parseInt(digits.slice(0, 2), 10) || 1;
      month = parseInt(digits.slice(2, 4), 10) || 1;
      if (digits.length >= 8) {
        year = parseInt(digits.slice(4, 8), 10);
      } else if (digits.length >= 6) {
        let yr = parseInt(digits.slice(4, 6), 10);
        if (yr < 100) yr += 2000;
        year = yr;
      }
    } else if (digits.length === 2) {
      day = parseInt(digits, 10);
      month = new Date().getMonth() + 1;
    }
  }

  // Bound checks
  month = Math.min(12, Math.max(1, month));
  day = Math.min(31, Math.max(1, day));
  if (year < 2000 || year > 2100) year = currentYear;

  const ddStr = String(day).padStart(2, '0');
  const mmStr = String(month).padStart(2, '0');
  const yyyyStr = String(year);

  return {
    formatted: `${ddStr}.${mmStr}.${yyyyStr}`,
    isoDate: `${yyyyStr}-${mmStr}-${ddStr}`
  };
}

/**
 * Smart Monetary Amount Input Parser
 * Handles commas, dots, spaces, auto-formatting with thousand separators.
 */
export function parseSmartAmount(input: string | number): { amount: number; formatted: string; rawString: string } {
  if (typeof input === 'number') {
    const num = isNaN(input) ? 0 : Math.round(input * 100) / 100;
    return {
      amount: num,
      formatted: num.toLocaleString('ru-RU', { minimumFractionDigits: num % 1 !== 0 ? 2 : 0, maximumFractionDigits: 2 }),
      rawString: String(num)
    };
  }

  const str = String(input || '').replace(',', '.').replace(/\s+/g, '').trim();
  const parsed = parseFloat(str);
  const num = isNaN(parsed) ? 0 : Math.max(0, Math.round(parsed * 100) / 100);

  return {
    amount: num,
    formatted: num.toLocaleString('ru-RU', { minimumFractionDigits: num % 1 !== 0 ? 2 : 0, maximumFractionDigits: 2 }),
    rawString: String(num)
  };
}
