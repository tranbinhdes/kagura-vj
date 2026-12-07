import type { CSSProperties, KeyboardEvent } from 'react';

export interface ProSliderProps {
  label: string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  formatValue?: (value: number) => string;
  disabled?: boolean;
  ariaLabel: string;
  title?: string;
  className?: string;
}

export function ProSlider({
  label,
  value,
  defaultValue,
  min,
  max,
  step,
  onChange,
  formatValue,
  disabled = false,
  ariaLabel,
  title,
  className
}: ProSliderProps) {
  const display = formatValue ? formatValue(value) : `${Math.round(value * 100)}%`;
  const isModified = Math.abs(value - defaultValue) >= step * 0.5;
  const pct = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;

  const resetToDefault = () => {
    if (!disabled) onChange(defaultValue);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!disabled && (e.key === 'Home' || e.key === 'Backspace')) {
      e.preventDefault();
      onChange(defaultValue);
    }
  };

  return (
    <div
      className={className ? `pro-slider ${className}` : 'pro-slider'}
      data-modified={isModified ? 'true' : 'false'}
      data-disabled={disabled ? 'true' : 'false'}
    >
      <span className="pro-slider-label" title={title ? `${label} — ${title}` : label}>
        {label}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-valuetext={display}
        title={title}
        style={{ '--slider-pct': `${pct.toFixed(1)}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={resetToDefault}
        onKeyDown={handleKeyDown}
      />
      <span
        className="pro-slider-val tnum"
        title={title}
        onDoubleClick={resetToDefault}
      >
        {display}
      </span>
    </div>
  );
}
