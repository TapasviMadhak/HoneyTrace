import { ReactNode, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Inbox, Search, X } from 'lucide-react';

/* ------------------------------------------------------------------ */
/* Formatting helpers                                                  */
/* ------------------------------------------------------------------ */

export const fmtNum = (n?: number | null) => (typeof n === 'number' ? n.toLocaleString() : '—');

export function fmtCompact(n?: number | null): string {
  if (typeof n !== 'number') return '—';
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

export function fmtBytes(b?: number | null): string {
  if (!b || b <= 0) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
  return `${(b / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${u[i]}`;
}

export function fmtDuration(sec?: number | null): string {
  const s = Math.max(0, Math.round(sec || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function fmtAgo(iso?: string | null): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '—';
  const diff = Math.max(0, (Date.now() - t) / 1000);
  if (diff < 45) return 'just now';
  if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.round(diff / 86400)}d ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function flag(cc?: string | null): string {
  if (!cc || cc.length !== 2 || !/^[A-Za-z]{2}$/.test(cc)) return '🌐';
  return String.fromCodePoint(...cc.toUpperCase().split('').map((c) => 127397 + c.charCodeAt(0)));
}

/** Re-render every `ms` so relative times ("3m ago") stay fresh. */
export function useNow(ms = 30000) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

export function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-7xl space-y-5 pb-12">{children}</div>;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  icon,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1.5">
        {eyebrow && (
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-brand-300">
            {icon}
            <span>{eyebrow}</span>
          </div>
        )}
        <h1 className="text-2xl font-semibold tracking-tight text-white">{title}</h1>
        {description && <p className="max-w-3xl text-sm leading-relaxed text-slate-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
  bodyClassName = '',
  icon,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  icon?: ReactNode;
}) {
  return (
    <section className={`glass rounded-2xl ${className}`}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] px-4 py-3 sm:px-5">
          <div className="min-w-0">
            {title && (
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold tracking-wide text-slate-100">
                {icon}
                <span className="truncate">{title}</span>
              </h2>
            )}
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </div>
      )}
      <div className={bodyClassName || 'p-4 sm:p-5'}>{children}</div>
    </section>
  );
}

type Tone = 'default' | 'cyan' | 'red' | 'amber' | 'green' | 'violet';
const toneText: Record<Tone, string> = {
  default: 'text-white',
  cyan: 'text-brand-300',
  red: 'text-hot-400',
  amber: 'text-amber-300',
  green: 'text-signal-300',
  violet: 'text-fuchsia-300',
};
const toneGlow: Record<Tone, string> = {
  default: 'bg-slate-400/20',
  cyan: 'bg-brand-500/50',
  red: 'bg-hot-500/40',
  amber: 'bg-amber-400/30',
  green: 'bg-signal-400/30',
  violet: 'bg-fuchsia-500/40',
};
const toneIcon: Record<Tone, string> = {
  default: 'bg-ink-700 text-slate-300',
  cyan: 'bg-brand-400/10 text-brand-300',
  red: 'bg-hot-500/10 text-hot-400',
  amber: 'bg-amber-400/10 text-amber-300',
  green: 'bg-signal-400/10 text-signal-300',
  violet: 'bg-fuchsia-400/10 text-fuchsia-300',
};

export function Stat({
  label,
  value,
  hint,
  icon,
  tone = 'default',
  loading,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: Tone;
  loading?: boolean;
}) {
  return (
    <div className="glass group relative overflow-hidden rounded-2xl px-4 py-3 transition-transform duration-300 hover:-translate-y-0.5">
      <span className={`pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full opacity-60 blur-2xl transition-opacity group-hover:opacity-100 ${toneGlow[tone]}`} aria-hidden="true" />
      <div className="relative flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-400">{label}</span>
        {icon && <span className={`rounded-lg p-1.5 ${toneIcon[tone]}`}>{icon}</span>}
      </div>
      <div className={`relative mt-1 font-display text-2xl font-semibold tabular-nums tracking-tight sm:text-[1.7rem] ${toneText[tone]}`}>
        {loading ? <Skeleton className="h-7 w-20" /> : value}
      </div>
      {hint && <div className="relative mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>;
}

/* ------------------------------------------------------------------ */
/* Controls                                                            */
/* ------------------------------------------------------------------ */

export function Button({
  children,
  onClick,
  variant = 'secondary',
  disabled,
  type = 'button',
  title,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  type?: 'button' | 'submit';
  title?: string;
  className?: string;
}) {
  const styles = {
    primary: 'bg-gradient-to-br from-brand-500 via-fuchsia-500 to-hot-500 text-white font-semibold shadow-[0_8px_24px_-8px_rgba(97, 83, 226,0.7)] hover:brightness-110',
    secondary: 'border border-white/10 bg-white/[0.04] text-slate-200 hover:border-brand-400/40 hover:bg-white/[0.08]',
    ghost: 'text-slate-400 hover:bg-ink-800 hover:text-white',
    danger: 'border border-hot-500/40 bg-hot-500/10 text-hot-300 hover:bg-hot-500/20',
  }[variant];
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  className = '',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <label className={`relative block ${className}`}>
      <span className="sr-only">{placeholder}</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-ink-600 bg-ink-850 py-2.5 pl-9 pr-9 text-sm text-slate-200 placeholder:text-slate-500 focus:border-brand-400/60 focus:outline-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:text-white"
          aria-label="Clear search"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </label>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: T; label: string; count?: number; icon?: ReactNode }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="tablist">
      <div className="inline-flex min-w-full gap-1 rounded-xl border border-white/[0.07] bg-ink-900/70 p-1 backdrop-blur sm:min-w-0">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={value === t.id}
            onClick={() => onChange(t.id)}
            className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors sm:flex-none ${
              value === t.id ? 'bg-white/[0.08] text-white shadow-[inset_0_-2px_0_0_#8baefa]' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.icon}
            {t.label}
            {typeof t.count === 'number' && (
              <span className="rounded-md bg-ink-950/60 px-1.5 py-0.5 font-mono text-[11px] text-slate-400">
                {t.count.toLocaleString()}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Feedback                                                            */
/* ------------------------------------------------------------------ */

export function Skeleton({ className = '' }: { className?: string }) {
  return <span className={`block animate-pulse rounded-md bg-ink-700/70 ${className}`} aria-hidden="true" />;
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-12 w-full rounded-xl" />
      ))}
    </div>
  );
}

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <div className="rounded-xl bg-ink-800 p-3 text-slate-500">{icon || <Inbox className="h-5 w-5" />}</div>
      <p className="text-sm font-medium text-slate-300">{title}</p>
      {children && <p className="max-w-sm text-sm text-slate-500">{children}</p>}
    </div>
  );
}

export function ErrorNotice({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-amber-400/5 px-4 py-3 text-sm text-amber-200">
      <span className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
        {children}
      </span>
      {onRetry && (
        <button onClick={onRetry} className="text-sm font-medium text-amber-300 underline-offset-2 hover:underline">
          Try again
        </button>
      )}
    </div>
  );
}

export function Badge({ children, tone = 'default' }: { children: ReactNode; tone?: Tone }) {
  const s: Record<Tone, string> = {
    default: 'border-ink-600 bg-ink-800 text-slate-300',
    cyan: 'border-brand-400/30 bg-brand-400/10 text-brand-300',
    red: 'border-hot-500/30 bg-hot-500/10 text-hot-300',
    amber: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
    green: 'border-signal-400/30 bg-signal-400/10 text-signal-300',
    violet: 'border-fuchsia-400/30 bg-fuchsia-400/10 text-fuchsia-300',
  };
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${s[tone]}`}>
      {children}
    </span>
  );
}

export function LiveDot({ tone = 'green' }: { tone?: 'green' | 'red' | 'gray' }) {
  const c = tone === 'green' ? 'bg-signal-400' : tone === 'red' ? 'bg-hot-500' : 'bg-slate-500';
  return (
    <span className="relative inline-flex h-2 w-2">
      {tone === 'green' && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${c}`} />}
      <span className={`relative inline-flex h-2 w-2 rounded-full ${c}`} />
    </span>
  );
}

export function ShowMore({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  if (shown >= total) return null;
  return (
    <div className="flex justify-center pt-2">
      <Button onClick={onMore}>Show more ({(total - shown).toLocaleString()} left)</Button>
    </div>
  );
}

/** Animates a number from its previous value to the new one (respects reduced motion). */
export function CountUp({ value, format = fmtNum }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const start = from.current;
    if (reduce || start === value) {
      setShown(value);
      from.current = value;
      return;
    }
    const t0 = performance.now();
    const dur = start === 0 ? 900 : 400;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(start + (value - start) * eased));
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      from.current = value;
    };
  }, [value]);
  return <>{format(shown)}</>;
}
