import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/components/theme-provider';

export function ThemeToggle({ compact = false, className = '' }: { compact?: boolean; className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <button
      type="button"
      role="switch"
      aria-label="Dark mode"
      aria-checked={dark}
      title={label}
      onClick={toggleTheme}
      className={`inline-flex h-9 shrink-0 items-center justify-center gap-2 border border-hair bg-chalk text-ink mono text-[11px] tracking-[0.06em] uppercase snap hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal ${compact ? 'w-9' : 'px-3'} ${className}`}
      data-testid="button-theme-toggle"
    >
      {dark ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
      {!compact && <span>{dark ? 'Light mode' : 'Dark mode'}</span>}
    </button>
  );
}
