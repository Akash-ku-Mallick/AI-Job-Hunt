import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Globe, ChevronDown, Check } from 'lucide-react';
import { SUPPORTED_LANGUAGES, SupportedLanguageCode } from '../../i18n/config';

export interface LanguageSelectorProps {
  compact?: boolean;
  placement?: 'auto' | 'top' | 'bottom';
  align?: 'auto' | 'left' | 'right';
}

interface MenuPosition {
  left: number;
  width: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
  placement: 'top' | 'bottom';
  align: 'left' | 'right';
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  compact = false,
  placement = 'auto',
  align = 'auto',
}) => {
  const { i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const currentLang =
    SUPPORTED_LANGUAGES.find((l) => l.code === i18n.language) || SUPPORTED_LANGUAGES[0];

  const computePosition = useCallback((): MenuPosition | null => {
    if (!triggerRef.current || typeof window === 'undefined') return null;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const gutter = 12;
    const gap = 8;
    const width = Math.min(340, viewportW - gutter * 2);

    const spaceBelow = viewportH - rect.bottom - gutter;
    const spaceAbove = rect.top - gutter;

    const resolvedPlacement: 'top' | 'bottom' =
      placement === 'auto'
        ? spaceBelow < 280 && spaceAbove > spaceBelow
          ? 'top'
          : 'bottom'
        : placement === 'top' && spaceAbove < 200 && spaceBelow > spaceAbove
          ? 'bottom'
          : placement;

    const spaceRight = viewportW - rect.left - gutter;
    const spaceLeft = rect.right - gutter;
    const resolvedAlign: 'left' | 'right' =
      align === 'auto'
        ? spaceRight >= width || spaceRight >= spaceLeft
          ? 'left'
          : 'right'
        : align;

    const rawLeft = resolvedAlign === 'left' ? rect.left : rect.right - width;
    const left = Math.max(gutter, Math.min(rawLeft, viewportW - width - gutter));

    if (resolvedPlacement === 'top') {
      return {
        left,
        width,
        bottom: viewportH - rect.top + gap,
        maxHeight: Math.max(160, spaceAbove - gap),
        placement: 'top',
        align: resolvedAlign,
      };
    }

    return {
      left,
      width,
      top: rect.bottom + gap,
      maxHeight: Math.max(160, spaceBelow - gap),
      placement: 'bottom',
      align: resolvedAlign,
    };
  }, [align, placement]);

  const handleToggle = () => {
    if (!isOpen) {
      setMenuPos(computePosition());
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  const handleSelect = (code: SupportedLanguageCode) => {
    i18n.changeLanguage(code);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('ai_job_hunt_lang', code);
    }
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!isOpen) return;

    const updatePos = () => {
      const next = computePosition();
      if (next) setMenuPos(next);
    };

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !dropdownRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, { capture: true, passive: true });
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [isOpen, computePosition]);

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const buttons = optionRefs.current.filter(Boolean) as HTMLButtonElement[];
    if (!buttons.length) return;
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = currentIndex >= 0 ? (currentIndex + 1) % buttons.length : 0;
      buttons[next]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = currentIndex > 0 ? currentIndex - 1 : buttons.length - 1;
      buttons[prev]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      buttons[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      buttons[buttons.length - 1]?.focus();
    }
  };

  const originClass =
    menuPos?.placement === 'top'
      ? menuPos.align === 'left'
        ? 'origin-bottom-left'
        : 'origin-bottom-right'
      : menuPos?.align === 'left'
        ? 'origin-top-left'
        : 'origin-top-right';

  let runningOptionIndex = 0;

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        className="ui-btn inline-flex items-center gap-2 px-3 py-2 min-h-[36px] text-xs font-medium rounded-lg border border-white/[0.08] bg-dark-800 hover:bg-dark-700 hover:border-white/[0.14] text-dark-100 cursor-pointer"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-label={`Language: ${currentLang.label}`}
      >
        <Globe className="w-3.5 h-3.5 text-accent shrink-0" strokeWidth={1.75} />
        <span>{compact ? currentLang.code.toUpperCase() : currentLang.native}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-dark-300 transition-transform duration-150 ease-out shrink-0 ${
            isOpen ? 'rotate-180' : ''
          }`}
          strokeWidth={1.75}
        />
      </button>

      {isOpen &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label="Select language"
            onKeyDown={handleListKeyDown}
            style={{
              position: 'fixed',
              left: `${menuPos.left}px`,
              width: `${menuPos.width}px`,
              maxHeight: `${menuPos.maxHeight}px`,
              ...(menuPos.top !== undefined ? { top: `${menuPos.top}px` } : {}),
              ...(menuPos.bottom !== undefined ? { bottom: `${menuPos.bottom}px` } : {}),
              zIndex: 80,
              backgroundColor: '#141418',
            }}
            className={`popover-enter ${originClass} overflow-y-auto overscroll-contain rounded-xl border border-white/[0.12] shadow-dark-lg p-2 text-left`}
          >
            <div className="grid grid-cols-2 gap-2 items-start">
              {(['International', 'Indian'] as const).map((groupName) => (
                <div key={groupName} className="min-w-0">
                  <div className="px-2 py-1 text-xs font-mono text-dark-300">
                    {groupName}
                  </div>
                  <div className="space-y-0.5">
                    {SUPPORTED_LANGUAGES.filter((l) => l.group === groupName).map((lang) => {
                      const isSelected = i18n.language === lang.code;
                      const idx = runningOptionIndex++;
                      return (
                        <button
                          key={lang.code}
                          ref={(el) => {
                            optionRefs.current[idx] = el;
                          }}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => handleSelect(lang.code)}
                          className={`ui-btn w-full flex items-center justify-between gap-1.5 px-2.5 py-2 min-h-[38px] rounded-lg text-xs cursor-pointer ${
                            isSelected
                              ? 'bg-accent text-white font-semibold'
                              : 'text-dark-100 hover:bg-dark-700 hover:text-dark-50'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`font-mono text-[11px] uppercase shrink-0 ${
                                isSelected ? 'text-white/85' : 'text-dark-300'
                              }`}
                            >
                              {lang.code}
                            </span>
                            <span className="truncate">{lang.native}</span>
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 text-white shrink-0" strokeWidth={2} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default LanguageSelector;
