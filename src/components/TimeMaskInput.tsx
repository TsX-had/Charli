import React, { useEffect, useRef } from 'react';
import { Clock } from 'lucide-react';

interface TimeMaskInputProps {
  id?: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
  showPresets?: boolean;
  disabled?: boolean;
}

export function formatTimeWithMask(input: string): string {
  // Strip all non-digit characters and limit to 4 digits
  const digits = input.replace(/\D/g, '').slice(0, 4);
  if (!digits) return '';

  let hStr = '';
  let mStr = '';

  if (digits.length === 1) {
    const d0 = parseInt(digits[0], 10);
    // If first digit is > 2 (e.g. 3..9), user is entering single digit hour like '9' -> '09:'
    if (d0 > 2) {
      return `0${d0}:`;
    }
    return digits;
  }

  if (digits.length >= 2) {
    let h = parseInt(digits.slice(0, 2), 10);
    if (h > 23) h = 23;
    hStr = String(h).padStart(2, '0');
  }

  if (digits.length === 2) {
    // Automatically insert colon after 2nd digit
    return `${hStr}:`;
  }

  if (digits.length === 3) {
    let m0 = parseInt(digits[2], 10);
    if (m0 > 5) m0 = 5;
    return `${hStr}:${m0}`;
  }

  if (digits.length === 4) {
    let m = parseInt(digits.slice(2, 4), 10);
    if (m > 59) m = 59;
    mStr = String(m).padStart(2, '0');
    return `${hStr}:${mStr}`;
  }

  return hStr ? `${hStr}:` : digits;
}

export default function TimeMaskInput({
  id = 'time-mask-input',
  value = '',
  onChange,
  placeholder = '14:20',
  className = '',
  showPresets = true,
  disabled = false
}: TimeMaskInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const safeVal = value || '';

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // Allow deleting down to empty
    if (!raw) {
      onChange('');
      return;
    }

    // If previous value was "HH:" and raw is "HH" (user deleted the colon via backspace),
    // delete the second hour digit too to prevent getting stuck in "HH:" loop
    if (safeVal.length === 3 && safeVal.endsWith(':') && raw.length === 2 && !raw.includes(':')) {
      onChange(raw.slice(0, 1));
      return;
    }

    const formatted = formatTimeWithMask(raw);
    onChange(formatted);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // If backspacing right after colon (e.g. '14:'), delete the previous digit too
    if (e.key === 'Backspace' && safeVal.endsWith(':')) {
      e.preventDefault();
      const next = safeVal.slice(0, -2);
      onChange(next);
    }
  };

  const handleBlur = () => {
    if (!safeVal) return;
    // When leaving input, normalize partial like '14' or '9' to '14:00' or '09:00'
    const digits = safeVal.replace(/\D/g, '');
    if (digits.length === 1) {
      onChange(`0${digits}:00`);
    } else if (digits.length === 2) {
      let h = parseInt(digits, 10);
      if (h > 23) h = 23;
      onChange(`${String(h).padStart(2, '0')}:00`);
    } else if (digits.length === 3) {
      let h = parseInt(digits.slice(0, 2), 10);
      let m = parseInt(digits[2], 10) * 10;
      if (h > 23) h = 23;
      if (m > 59) m = 50;
      onChange(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    } else if (digits.length === 4) {
      let h = parseInt(digits.slice(0, 2), 10);
      let m = parseInt(digits.slice(2, 4), 10);
      if (h > 23) h = 23;
      if (m > 59) m = 59;
      onChange(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  };

  const presets = ['09:00', '10:00', '12:00', '14:00', '16:00', '18:00'];

  return (
    <div className="space-y-1.5">
      <div className="relative flex items-center">
        <Clock className="w-4 h-4 text-zinc-500 absolute left-3 pointer-events-none" />
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="numeric"
          pattern="[0-9:]*"
          maxLength={5}
          value={safeVal}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          disabled={disabled}
          placeholder={placeholder}
          className={`w-full pl-9 pr-3 py-2 bg-zinc-950 border border-zinc-900 focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/30 rounded-xl text-zinc-100 placeholder-zinc-700 text-xs font-mono font-bold transition-all outline-none ${className}`}
        />
        {safeVal && !disabled && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="absolute right-2.5 text-zinc-600 hover:text-zinc-300 text-xs font-mono px-1 py-0.5 rounded cursor-pointer"
            title="Очистить время"
          >
            ×
          </button>
        )}
      </div>

      {showPresets && !disabled && (
        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          <span className="text-[9px] font-mono text-zinc-600 uppercase tracking-wider mr-0.5">Быстро:</span>
          {presets.map(time => (
            <button
              key={time}
              type="button"
              onClick={() => onChange(time)}
              className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold transition-all cursor-pointer border ${
                safeVal === time
                  ? 'bg-emerald-500 text-black border-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.3)]'
                  : 'bg-zinc-900 hover:bg-zinc-850 text-zinc-400 hover:text-zinc-200 border-zinc-800'
              }`}
            >
              {time}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
