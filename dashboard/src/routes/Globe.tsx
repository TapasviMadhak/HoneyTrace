import { lazy, Suspense, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, Globe2, KeyRound, RefreshCw, ShieldAlert, Target, Users, X } from 'lucide-react';
import type { ThreatMarker } from '../components/CyberGlobe';
import useTelemetry, { HourlyStat, resolveCountryName } from '../hooks/useTelemetry';
import {
  Badge,
  Button,
  EmptyState,
  LiveDot,
  Page,
  PageHeader,
  Panel,
  Skeleton,
  SkeletonRows,
  Stat,
  StatGrid,
  flag,
  fmtAgo,
  fmtCompact,
  fmtNum,
  useNow,
} from '../components/ui';

// three.js + react-globe.gl are ~1.7 MB; load them after the page so stats show immediately.
const CyberGlobe = lazy(() => import('../components/CyberGlobe'));

function eventLabel(type?: string): { text: string; tone: 'red' | 'amber' | 'cyan' | 'default' | 'violet' } {
  switch (type) {
    case 'cowrie.login.success':
      return { text: 'Logged in', tone: 'red' };
    case 'cowrie.login.failed':
      return { text: 'Login failed', tone: 'default' };
    case 'cowrie.command.input':
      return { text: 'Ran a command', tone: 'amber' };
    case 'cowrie.session.file_download':
      return { text: 'Downloaded malware', tone: 'violet' };
    case 'cowrie.session.connect':
      return { text: 'Connected', tone: 'cyan' };
    case 'cowrie.session.closed':
      return { text: 'Disconnected', tone: 'default' };
    case 'cowrie.client.version':
      return { text: 'SSH handshake', tone: 'default' };
    case 'cowrie.client.kex':
      return { text: 'Key exchange', tone: 'default' };
    default:
      return { text: type ? type.replace('cowrie.', '').replace(/[._]/g, ' ') : 'Event', tone: 'default' };
  }
}

function ActivityChart({ data, loading }: { data: HourlyStat[]; loading: boolean }) {
  if (loading) return <Skeleton className="h-28 w-full" />;
  const max = Math.max(1, ...data.map((d) => d.count));
  const total = data.reduce((a, d) => a + d.count, 0);
  if (total === 0) return <EmptyState title="No activity in the last 24 hours" />;
  return (
    <div>
      <div className="flex h-28 items-end gap-[3px]" role="img" aria-label="Attempts per hour, last 24 hours">
        {data.map((d, i) => (
          <div key={i} className="group relative flex-1">
            <div
              className="w-full rounded-t-sm bg-cyan-400/70 transition-colors group-hover:bg-cyan-300"
              style={{ height: `${Math.max(3, (d.count / max) * 112)}px` }}
            />
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink-700 px-2 py-1 text-[11px] text-white group-hover:block">
              {d.hour}: {d.count.toLocaleString()}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-slate-500">
        <span>24h ago</span>
        <span>Now</span>
      </div>
    </div>
  );
}

export default function Globe() {
  const { stats, markers, liveArcs, liveDelta, isRefreshing, hasLoaded, isOnline, fetchTelemetry } = useTelemetry();
  const [selectedIP, setSelectedIP] = useState<string | null>(null);
  useNow();

  const loading = !hasLoaded;
  const attempts = (stats.total_attempts || stats.total_attacks || 0) + liveDelta;
  const countries = stats.total_countries || stats.by_country.length || 0;
  const breaches = stats.breach_count || stats.total_breaches || 0;

  const hourly: HourlyStat[] =
    stats.attempts_per_hour?.length > 0
      ? stats.attempts_per_hour
      : stats.hourly_series && stats.hourly_series.length > 0
        ? stats.hourly_series
        : [];

  const selectedIPCoords = useMemo(() => {
    if (!selectedIP) return null;
    const top = stats.top_source_ips?.find((t) => t.ip === selectedIP);
    if (top && (top.latitude || top.longitude)) {
      return { lat: Number(top.latitude), lng: Number(top.longitude), city: top.city, country: top.country_code, ip: top.ip };
    }
    const feed = stats.recent_feeds?.find((e) => e.source_ip === selectedIP);
    if (feed && (feed.latitude || feed.longitude)) {
      return { lat: Number(feed.latitude), lng: Number(feed.longitude), city: feed.city, country: feed.country_code, ip: feed.source_ip };
    }
    return null;
  }, [selectedIP, stats]);

  const toggleIP = (ip: string) => setSelectedIP((cur) => (cur === ip ? null : ip));
  const maxTop = Math.max(1, ...stats.top_source_ips.map((t) => t.count));

  return (
    <Page>
      <PageHeader
        eyebrow="Live from the Mumbai sensor"
        icon={<LiveDot tone={isOnline === false ? 'red' : 'green'} />}
        title="Every attack on this server, as it happens"
        description={
          <>
            HoneyTrace runs a fake SSH server on the open internet. Bots find it within minutes and try to break in. Every
            dot on the globe is a real attacker; every arc is a live connection.
          </>
        }
        actions={
          <Button onClick={() => fetchTelemetry(true)} disabled={isRefreshing}>
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      <StatGrid>
        <Stat label="Login attempts" value={fmtNum(attempts)} icon={<Activity className="h-4 w-4" />} tone="cyan" loading={loading}
          hint={liveDelta > 0 ? `+${liveDelta} since you opened this page` : 'All time'} />
        <Stat label="Unique attackers" value={fmtNum(stats.unique_ips)} icon={<Users className="h-4 w-4" />} loading={loading} hint="Distinct IP addresses" />
        <Stat label="Countries" value={fmtNum(countries)} icon={<Globe2 className="h-4 w-4" />} tone="violet" loading={loading} hint="Where attacks come from" />
        <Stat label="Break-ins" value={fmtNum(breaches)} icon={<ShieldAlert className="h-4 w-4" />} tone="red" loading={loading} hint="Sessions that got a shell" />
      </StatGrid>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Globe */}
        <section className="relative overflow-hidden rounded-2xl border border-ink-700 bg-[radial-gradient(ellipse_at_center,#0f1a24_0%,#07090d_70%)] lg:col-span-2">
          <div className="h-[340px] sm:h-[440px] lg:h-[560px]">
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center">
                  <div className="aspect-square w-[min(70%,420px)] animate-pulse rounded-full border border-cyan-400/20 bg-[radial-gradient(circle_at_35%_35%,rgba(34,211,238,0.12),transparent_60%)]" />
                </div>
              }
            >
              <CyberGlobe
                markers={markers}
                liveArcs={liveArcs}
                targetCoords={stats.sensor_coords}
                selectedIP={selectedIP}
                selectedIPCoords={selectedIPCoords}
                onSelectMarker={(m: ThreatMarker) => m.ip && setSelectedIP(m.ip)}
              />
            </Suspense>
          </div>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 sm:p-4">
            <div className="pointer-events-auto rounded-xl border border-ink-700 bg-ink-950/80 px-3 py-2 text-xs text-slate-300 backdrop-blur">
              <div className="flex items-center gap-2">
                <Target className="h-3.5 w-3.5 text-cyan-300" />
                <span>
                  Target: <span className="text-white">{stats.sensor_location}</span>
                </span>
              </div>
            </div>
            {selectedIP && (
              <button
                onClick={() => setSelectedIP(null)}
                className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-ink-950/80 px-3 py-2 font-mono text-xs text-cyan-200 backdrop-blur hover:border-cyan-300"
              >
                Tracking {selectedIP}
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </section>

        {/* Live feed */}
        <Panel
          title="Live feed"
          subtitle="Newest events first"
          action={<Badge tone="green"><LiveDot /> Live</Badge>}
          className="flex flex-col lg:max-h-[562px]"
          bodyClassName="flex-1 overflow-y-auto p-2"
        >
          {loading ? (
            <div className="p-2"><SkeletonRows rows={6} /></div>
          ) : stats.recent_feeds.length === 0 ? (
            <EmptyState title="Waiting for the next attacker">New connections appear here within seconds.</EmptyState>
          ) : (
            <ul className="divide-y divide-ink-700/60">
              {stats.recent_feeds.slice(0, 25).map((ev, i) => {
                const label = eventLabel(ev.event_type);
                return (
                  <li key={ev.id || i}>
                    <button
                      onClick={() => toggleIP(ev.source_ip)}
                      className={`w-full rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-ink-800 ${
                        selectedIP === ev.source_ip ? 'bg-cyan-400/10' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-sm text-slate-100">{ev.source_ip}</span>
                        <span className="shrink-0 text-[11px] text-slate-500">{fmtAgo(ev.timestamp)}</span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="truncate text-xs text-slate-400">
                          {flag(ev.country_code)} {ev.city || resolveCountryName(ev.country_code)}
                          {ev.username && (
                            <span className="ml-1.5 font-mono text-slate-500">
                              {ev.username}
                              {ev.password ? ` / ${ev.password}` : ''}
                            </span>
                          )}
                        </span>
                        <Badge tone={label.tone}>{label.text}</Badge>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel title="Most persistent attackers" subtitle="Tap one to follow it on the globe" className="lg:col-span-2" bodyClassName="p-2">
          {loading ? (
            <div className="p-2"><SkeletonRows rows={5} /></div>
          ) : stats.top_source_ips.length === 0 ? (
            <EmptyState title="No attackers yet" />
          ) : (
            <ul className="space-y-1">
              {stats.top_source_ips.map((t, i) => (
                <li key={t.ip}>
                  <button
                    onClick={() => toggleIP(t.ip)}
                    className={`grid w-full grid-cols-[1.5rem_1fr_auto] items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-ink-800 ${
                      selectedIP === t.ip ? 'bg-cyan-400/10' : ''
                    }`}
                  >
                    <span className="font-mono text-xs text-slate-500">{i + 1}</span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-mono text-sm text-slate-100">{t.ip}</span>
                        <span className="truncate text-xs text-slate-500">
                          {flag(t.country_code)} {t.city || resolveCountryName(t.country_code)}
                        </span>
                      </span>
                      <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-ink-700">
                        <span className="block h-full rounded-full bg-rose-400/80" style={{ width: `${(t.count / maxTop) * 100}%` }} />
                      </span>
                    </span>
                    <span className="text-right font-mono text-sm tabular-nums text-rose-300">{fmtCompact(t.count)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Top countries" subtitle="Share of all login attempts">
          {loading ? (
            <SkeletonRows rows={5} />
          ) : stats.by_country.length === 0 ? (
            <EmptyState title="No location data yet" />
          ) : (
            <ul className="space-y-3">
              {stats.by_country.slice(0, 8).map((c) => (
                <li key={c.country_code}>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate text-slate-200">
                      {flag(c.country_code)} {resolveCountryName(c.country_code, c.country_name)}
                    </span>
                    <span className="shrink-0 font-mono text-xs text-slate-400">
                      {c.percentage}% · {fmtCompact(c.count)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-700">
                    <div className="h-full rounded-full bg-violet-400/80" style={{ width: `${Math.max(2, Math.min(100, c.percentage))}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel title="Activity, last 24 hours" subtitle="Login attempts per hour" className="lg:col-span-2">
          <ActivityChart data={hourly} loading={loading} />
        </Panel>
        <Panel title="Dig deeper">
          <ul className="space-y-1 text-sm">
            {[
              { to: '/breaches', icon: ShieldAlert, text: 'See who actually got in', tone: 'text-rose-300' },
              { to: '/terminal', icon: Activity, text: 'Watch what they typed', tone: 'text-amber-300' },
              { to: '/wordlist', icon: KeyRound, text: 'Passwords bots try most', tone: 'text-cyan-300' },
            ].map((l) => (
              <li key={l.to}>
                <Link to={l.to} className="group flex items-center justify-between rounded-lg px-3 py-2.5 text-slate-300 hover:bg-ink-800 hover:text-white">
                  <span className="flex items-center gap-2.5">
                    <l.icon className={`h-4 w-4 ${l.tone}`} />
                    {l.text}
                  </span>
                  <ArrowRight className="h-4 w-4 text-slate-600 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-300" />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </Page>
  );
}
