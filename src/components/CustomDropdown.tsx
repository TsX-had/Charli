import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { UserStatus, EmployeeRole } from '../types';

export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
}

export const USER_STATUS_OPTIONS: DropdownOption<UserStatus>[] = [
  {
    value: 'active',
    label: 'В сети',
    icon: <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />,
  },
  {
    value: 'busy',
    label: 'Занят',
    icon: <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />,
  },
  {
    value: 'vacation',
    label: 'В отпуске',
    icon: <span className="w-1.5 h-1.5 rounded-full bg-purple-400 shrink-0" />,
  },
  {
    value: 'offline',
    label: 'Оффлайн',
    icon: <span className="w-1.5 h-1.5 rounded-full bg-zinc-600 shrink-0" />,
  },
  {
    value: 'blocked',
    label: 'Заблокирован',
    icon: <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />,
  },
];

export const EMPLOYEE_ROLE_OPTIONS: DropdownOption<EmployeeRole>[] = [
  { value: 'admin', label: 'Администратор' },
  { value: 'manager', label: 'Руководитель' },
  { value: 'employee', label: 'Участник' },
];

interface CustomDropdownProps<T extends string = string> {
  id?: string;
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  className?: string;
  menuClassName?: string;
  minMenuWidth?: number;
  disabled?: boolean;
}

export default function CustomDropdown<T extends string = string>({
  id,
  value,
  options,
  onChange,
  size = 'sm',
  className = '',
  menuClassName = '',
  minMenuWidth = 280,
  disabled = false,
}: CustomDropdownProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === value) || options[0];

  const updateMenuPosition = () => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const placeAbove = spaceBelow < 260 && rect.top > 260;

    const calcWidth = Math.max(rect.width, minMenuWidth);
    const computedLeft = Math.max(12, Math.min(rect.left, window.innerWidth - calcWidth - 12));

    const style: React.CSSProperties = {
      position: 'fixed',
      left: `${computedLeft}px`,
      width: `${calcWidth}px`,
      zIndex: 999999,
    };

    if (placeAbove) {
      style.bottom = `${window.innerHeight - rect.top + 6}px`;
      style.top = 'auto';
    } else {
      style.top = `${rect.bottom + 6}px`;
      style.bottom = 'auto';
    }

    setMenuStyle(style);
  };

  const toggleDropdown = () => {
    if (!isOpen) {
      updateMenuPosition();
    }
    setIsOpen((prev) => !prev);
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        // Check if event target is inside fixed menu
        const fixedMenu = document.getElementById(`custom-dropdown-menu-${id || 'fixed'}`);
        if (fixedMenu && fixedMenu.contains(event.target as Node)) {
          return;
        }
        setIsOpen(false);
      }
    }

    function handleScrollOrResize() {
      if (isOpen) {
        updateMenuPosition();
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('scroll', handleScrollOrResize, true);
      window.addEventListener('resize', handleScrollOrResize);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isOpen, id]);

  return (
    <div className="relative inline-block text-left" ref={containerRef}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={toggleDropdown}
        className={`bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-200 font-semibold focus:outline-none focus:border-emerald-500/50 cursor-pointer transition-all flex items-center justify-between gap-2 rounded-xl ${
          size === 'sm' ? 'px-2.5 py-1 text-[10px]' : 'px-3 py-2 text-xs'
        } ${className}`}
      >
        <span className="truncate flex items-center gap-1.5">
          {selectedOption?.icon}
          {selectedOption?.label}
        </span>
        <ChevronDown
          className={`w-3 h-3 text-zinc-500 transition-transform duration-150 shrink-0 ${
            isOpen ? 'rotate-180 text-emerald-400' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          id={`custom-dropdown-menu-${id || 'fixed'}`}
          style={menuStyle}
          className={`bg-[#0e0e11]/98 backdrop-blur-xl border border-zinc-800 rounded-2xl p-1.5 shadow-2xl space-y-0.5 animate-in fade-in zoom-in-95 duration-150 max-h-72 overflow-y-auto ${menuClassName}`}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-emerald-500/10 text-emerald-400 font-bold border border-emerald-500/20'
                    : 'text-zinc-300 hover:bg-zinc-900 hover:text-zinc-100 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2 font-medium">
                  {opt.icon}
                  <span>{opt.label}</span>
                </span>
                {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 ml-2" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
