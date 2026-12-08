import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import {
  Globe2,
  ShieldAlert,
  KeyRound,
  Crosshair,
  Bug,
  PlaySquare,
  Sparkles,
  ChevronsLeft,
  ChevronsRight,
  Menu,
  X,
  Terminal,
  Copy,
  Check,
} from 'lucide-react';
import HoneyTraceLogo from './components/HoneyTraceLogo';
import useTelemetry from './hooks/useTelemetry';
import { LiveDot, fmtCompact } from './components/ui';

// Each page (and its heavy deps like three.js / recharts / markdown) loads on demand.
const Globe = lazy(() => import('./routes/Globe'));
const Breaches = lazy(() => import('./routes/Breaches'));
const CapturedAttacks = lazy(() => import('./routes/CapturedAttacks'));
const Payloads = lazy(() => import('./routes/Payloads'));
const TerminalViewer = lazy(() => import('./routes/TerminalViewer'));
const Intel = lazy(() => import('./routes/Intel'));
const ThreatRadar = lazy(() => import('./routes/ThreatRadar'));

const SSH_TARGET = 'ssh root@honeytrace.tapasvimadhak.works';

const NAV = [
  { path: '/', label: 'Live map', icon: Globe2, title: 'Live attack map' },
  { path: '/breaches', label: 'Break-ins', icon: ShieldAlert, title: 'Break-ins' },
  { path: '/terminal', label: 'Session replays', icon: PlaySquare, title: 'Session replays' },
  { path: '/wordlist', label: 'Passwords & commands', icon: KeyRound, title: 'Passwords & commands' },
  { path: '/payloads', label: 'Malware', icon: Bug, title: 'Captured malware' },
  { path: '/radar', label: 'IP reputation', icon: Crosshair, title: 'IP reputation' },
  { path: '/intel', label: 'AI analyst', icon: Sparkles, title: 'AI analyst' },
] as const;

function TryItCard({ compact }: { compact: boolean }) {
  const [copied, setCopied] = useState(false);
  if (compact) return null;
  return (
    <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
        <Terminal className="h-3.5 w-3.5 text-brand-300" />
        Try it yourself
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
        Connect to the honeypot. Log in as root with almost any password and you'll show up on the map. Be nice.
      </p>
      <button
        onClick={() => {
          navigator.clipboard?.writeText(SSH_TARGET);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        className="mt-2 flex w-full items-center justify-between gap-2 rounded-lg border border-ink-600 bg-ink-950 px-2 py-1.5 text-left font-mono text-[10.5px] text-brand-200 hover:border-brand-400/50"
        title="Copy command"
      >
        <span className="truncate">{SSH_TARGET}</span>
        {copied ? <Check className="h-3.5 w-3.5 shrink-0 text-signal-400" /> : <Copy className="h-3.5 w-3.5 shrink-0 text-slate-500" />}
      </button>
    </div>
  );
}

export default function App() {
  const location = useLocation();
  const [isCollapsed, setIsCollapsed] = useState(
    () => typeof window !== 'undefined' && localStorage.getItem('honeytrace_sidebar_collapsed') === '1',
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const { stats, isOnline } = useTelemetry();

  useEffect(() => {
    localStorage.setItem('honeytrace_sidebar_collapsed', isCollapsed ? '1' : '0');
  }, [isCollapsed]);

  // Close the mobile drawer on navigation, scroll to top, and set the tab title.
  useEffect(() => {
    setMobileOpen(false);
    document.getElementById('main')?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
    const page = NAV.find((n) => n.path === location.pathname);
    document.title = page ? `${page.title} · HoneyTrace` : 'HoneyTrace · Live SSH honeypot';
  }, [location.pathname]);

  // Lock body scroll while the mobile drawer is open.
  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
  }, [mobileOpen]);

  const collapsed = isCollapsed && !mobileOpen;
  const statusTone = isOnline === null ? 'gray' : isOnline ? 'green' : 'red';
  const statusLabel = isOnline === null ? 'Connecting…' : isOnline ? 'Sensor online' : 'Sensor offline';

  return (
    <div className="flex min-h-[100dvh] w-full text-slate-100 md:h-[100dvh] md:overflow-hidden">
      {/* Mobile top bar */}
      <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b border-white/[0.07] bg-ink-950/80 px-3 backdrop-blur-xl md:hidden">
        <button
          onClick={() => setMobileOpen(true)}
          className="rounded-lg p-2 text-slate-300 hover:bg-ink-800 hover:text-white"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>
        <Link to="/" className="flex items-center">
          <HoneyTraceLogo size={26} showText />
        </Link>
        <span className="flex w-9 justify-center" title={statusLabel}>
          <LiveDot tone={statusTone} />
        </span>
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden" onClick={() => setMobileOpen(false)} aria-hidden="true" />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-full flex-col border-r border-white/[0.06] bg-ink-900 md:bg-ink-950/55 md:backdrop-blur-2xl transition-[transform,width] duration-200 md:sticky md:top-0 md:z-auto md:h-[100dvh] md:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } ${collapsed ? 'w-[68px]' : 'w-72 md:w-64'}`}
        aria-label="Main navigation"
      >
        <div className={`flex h-16 items-center border-b border-ink-700 px-4 ${collapsed ? 'justify-center' : 'justify-between'}`}>
          <Link to="/" className="flex items-center overflow-hidden">
            <HoneyTraceLogo size={28} showText={!collapsed} />
          </Link>
          <button
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-ink-800 hover:text-white md:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.path;
            const badge = item.path === '/breaches' && stats.breach_count > 0 ? fmtCompact(stats.breach_count) : null;
            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={active ? 'page' : undefined}
                title={collapsed ? item.label : undefined}
                aria-label={collapsed ? item.label : undefined}
                className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${
                  active ? 'bg-gradient-to-r from-brand-500/25 via-fuchsia-500/10 to-transparent text-white' : 'text-slate-400 hover:bg-ink-800 hover:text-slate-100'
                } ${collapsed ? 'justify-center px-0' : ''}`}
              >
                {active && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-gradient-to-b from-brand-300 to-fuchsia-400 shadow-[0_0_12px_rgba(181, 204, 253,0.9)]" />}
                <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-brand-300' : 'text-slate-500 group-hover:text-slate-300'}`} />
                {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                {badge && !collapsed && (
                  <span className="rounded-md bg-hot-500/15 px-1.5 py-0.5 font-mono text-[11px] text-hot-300">{badge}</span>
                )}
                {badge && collapsed && <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-hot-500" />}
              </Link>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-ink-700 p-3">
          <TryItCard compact={collapsed} />
          <div className={`flex items-center gap-2 px-1 text-xs text-slate-500 ${collapsed ? 'justify-center' : ''}`} title={statusLabel}>
            <LiveDot tone={statusTone} />
            {!collapsed && (
              <span className="truncate">
                {statusLabel} · Mumbai, AWS
              </span>
            )}
          </div>
          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className={`hidden w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:bg-ink-800 hover:text-slate-200 md:flex ${collapsed ? 'justify-center' : ''}`}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
            {!collapsed && 'Collapse'}
          </button>
        </div>
      </aside>

      <main id="main" className="relative min-w-0 flex-1 overflow-x-hidden px-4 pb-6 pt-20 sm:px-6 md:overflow-y-auto md:pt-8 lg:px-10">
        <Suspense
          fallback={
            <div className="flex h-[60vh] items-center justify-center text-sm text-slate-500">
              <span className="animate-pulse">Loading…</span>
            </div>
          }
        >
          <Routes>
            <Route path="/" element={<Globe />} />
            <Route path="/breaches" element={<Breaches />} />
            <Route path="/wordlist" element={<CapturedAttacks />} />
            <Route path="/radar" element={<ThreatRadar />} />
            <Route path="/payloads" element={<Payloads />} />
            <Route path="/terminal" element={<TerminalViewer />} />
            <Route path="/intel" element={<Intel />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}
