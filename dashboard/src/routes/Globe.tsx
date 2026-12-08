import { lazy, ReactNode, Suspense, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Globe2,
  Maximize2,
  RefreshCw,
  ShieldAlert,
  Target,
  Users,
  X,
} from "lucide-react";
import type { ThreatMarker } from "../components/CyberGlobe";
import useTelemetry, {
  HourlyStat,
  resolveCountryName,
} from "../hooks/useTelemetry";
import {
  Badge,
  Button,
  EmptyState,
  LiveDot,
  Panel,
  Skeleton,
  SkeletonRows,
  CountUp,
  flag,
  fmtAgo,
  fmtCompact,
  useNow,
} from "../components/ui";

// three.js + react-globe.gl are ~1.7 MB; load them after the page so stats show immediately.
const CyberGlobe = lazy(() => import("../components/CyberGlobe"));

function eventLabel(type?: string): {
  text: string;
  tone: "red" | "amber" | "cyan" | "default" | "violet";
} {
  switch (type) {
    case "cowrie.login.success":
      return { text: "Logged in", tone: "red" };
    case "cowrie.login.failed":
      return { text: "Login failed", tone: "default" };
    case "cowrie.command.input":
      return { text: "Ran a command", tone: "amber" };
    case "cowrie.session.file_download":
      return { text: "Downloaded malware", tone: "violet" };
    case "cowrie.session.connect":
      return { text: "Connected", tone: "cyan" };
    case "cowrie.session.closed":
      return { text: "Disconnected", tone: "default" };
    case "cowrie.client.version":
      return { text: "SSH handshake", tone: "default" };
    case "cowrie.client.kex":
      return { text: "Key exchange", tone: "default" };
    default:
      return {
        text: type
          ? type.replace("cowrie.", "").replace(/[._]/g, " ")
          : "Event",
        tone: "default",
      };
  }
}

function ActivityChart({
  data,
  loading,
  height = 112,
}: {
  data: HourlyStat[];
  loading: boolean;
  height?: number;
}) {
  if (loading) return <Skeleton className="w-full" />;
  const max = Math.max(1, ...data.map((d) => d.count));
  const total = data.reduce((a, d) => a + d.count, 0);
  if (total === 0)
    return (
      <p className="py-4 text-center text-xs text-slate-500">
        No activity in the last 24 hours
      </p>
    );
  return (
    <div>
      <div
        className="flex items-end gap-[3px]"
        style={{ height }}
        role="img"
        aria-label="Attempts per hour, last 24 hours"
      >
        {data.map((d, i) => (
          <div key={i} className="group relative flex-1">
            <div
              className={`w-full rounded-t-[3px] bg-gradient-to-t transition-all group-hover:brightness-125 ${
                i === data.length - 1 ? 'from-signal-600 to-signal-300 shadow-[0_0_12px_rgba(57, 232, 121,0.55)]' : 'from-brand-700/70 to-fuchsia-400'
              }`}
              style={{ height: `${Math.max(3, (d.count / max) * height)}px` }}
            />
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink-700 px-2 py-1 text-[11px] text-white group-hover:block">
              {d.hour}: {d.count.toLocaleString()}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-slate-500">
        <span>24h ago</span>
        <span>Now</span>
      </div>
    </div>
  );
}

export default function Globe() {
  const {
    stats,
    markers,
    liveArcs,
    liveDelta,
    isRefreshing,
    hasLoaded,
    isOnline,
    fetchTelemetry,
  } = useTelemetry();
  const [selectedIP, setSelectedIP] = useState<string | null>(null);
  useNow();

  const loading = !hasLoaded;
  const attempts =
    (stats.total_attempts || stats.total_attacks || 0) + liveDelta;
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
      return {
        lat: Number(top.latitude),
        lng: Number(top.longitude),
        city: top.city,
        country: top.country_code,
        ip: top.ip,
      };
    }
    const feed = stats.recent_feeds?.find((e) => e.source_ip === selectedIP);
    if (feed && (feed.latitude || feed.longitude)) {
      return {
        lat: Number(feed.latitude),
        lng: Number(feed.longitude),
        city: feed.city,
        country: feed.country_code,
        ip: feed.source_ip,
      };
    }
    return null;
  }, [selectedIP, stats]);

  const countryCounts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const c of stats.by_country) {
      const cc = (c.country_code || "").toUpperCase();
      if (cc.length === 2) out[cc] = (out[cc] || 0) + (c.count || 0);
    }
    return out;
  }, [stats.by_country]);

  const toggleIP = (ip: string) =>
    setSelectedIP((cur) => (cur === ip ? null : ip));
  const maxTop = Math.max(1, ...stats.top_source_ips.map((t) => t.count));
  const [fullGlobe, setFullGlobe] = useState(false);

  useEffect(() => {
    if (!fullGlobe) return;
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" && setFullGlobe(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullGlobe]);

  const globe = (
    <Suspense
      fallback={
        <div className="flex h-full items-center justify-center">
          <div className="aspect-square w-[min(70%,420px)] animate-pulse rounded-full border border-brand-400/20 bg-[radial-gradient(circle_at_35%_35%,rgba(49, 223, 113,0.12),transparent_60%)]" />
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
        countryCounts={countryCounts}
      />
    </Suspense>
  );

  // Decorative viewfinder + the most recent real event as a "latest intercept" toast.
  const latest = stats.recent_feeds[0];
  const latestLabel = latest ? eventLabel(latest.event_type) : null;
  const globeOverlay = (
    <>
      <span className="hud-corner tl" />
      <span className="hud-corner tr" />
      <span className="hud-corner bl" />
      <span className="hud-corner br" />
      <span
        className="pointer-events-none absolute inset-x-6 h-px animate-sweep bg-gradient-to-r from-transparent via-brand-300/50 to-transparent"
        aria-hidden="true"
      />
      {latest && latestLabel && (
        <div className="pointer-events-none absolute bottom-4 left-4 z-10 max-w-[calc(100%-2rem)]">
          <div
            key={latest.id}
            className="animate-ticker-in flex items-center gap-3 rounded-2xl border border-white/10 bg-ink-950/70 py-2 pl-3 pr-4 shadow-[0_12px_40px_-12px_rgba(92, 141, 246,0.7)] backdrop-blur-xl"
          >
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-radar-ping rounded-full bg-hot-400/70" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-hot-400" />
            </span>
            <div className="min-w-0">
              <div className="text-[10px] font-medium uppercase tracking-[0.16em] text-slate-400">Latest intercept</div>
              <div className="truncate text-[13px] text-white">
                <span aria-hidden="true">{flag(latest.country_code)}</span>{" "}
                <span className="font-medium">{latest.city && latest.city !== "Unknown" ? latest.city : resolveCountryName(latest.country_code)}</span>
                <span className="text-slate-400"> → {stats.sensor_location.split(",")[0]} · </span>
                <span className="text-brand-200">{latestLabel.text}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );

  const globeChips = (
    <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
      <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-white/10 bg-ink-950/60 px-3 py-1.5 text-xs text-slate-300 backdrop-blur-md">
        <Target className="h-3.5 w-3.5 text-signal-300" />
        Target: <span className="text-white">{stats.sensor_location}</span>
      </div>
      <div className="pointer-events-auto flex items-center gap-2">
        {selectedIP && (
          <button
            onClick={() => setSelectedIP(null)}
            className="flex items-center gap-1.5 rounded-xl border border-brand-400/50 bg-brand-500/15 px-3 py-1.5 font-mono text-xs text-brand-200 backdrop-blur-md hover:border-brand-300"
          >
            Tracking {selectedIP}
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          onClick={() => setFullGlobe((f) => !f)}
          className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-ink-950/60 px-3 py-1.5 text-xs text-slate-200 backdrop-blur-md hover:border-brand-400/50"
          aria-label={
            fullGlobe ? "Close full-screen globe" : "View globe full screen"
          }
        >
          {fullGlobe ? (
            <X className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
          {fullGlobe ? "Close" : "View globe"}
        </button>
      </div>
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 pb-10 lg:h-[calc(100dvh-3.5rem)] lg:pb-0">
      {/* Header */}
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-signal-300">
            <LiveDot tone={isOnline === false ? "red" : "green"} />
            Live from the Mumbai sensor
          </div>
          <h1 className="mt-1.5 text-[1.4rem] font-bold leading-tight tracking-tight text-white sm:text-[1.75rem]">
            Every attack on this server, <span className="text-gradient">as it happens</span>
          </h1>
          <p className="mt-1 max-w-3xl text-[13px] leading-snug text-slate-400 sm:text-sm">
            A fake SSH server on the open internet. Countries glow by how much they
            attack it; every arc is a live connection.
          </p>
        </div>
        <Button
          onClick={() => fetchTelemetry(true)}
          disabled={isRefreshing}
          title="Refresh"
        >
          <RefreshCw
            className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
          />
          <span className="hidden sm:inline">Refresh</span>
        </Button>
      </header>

      {/* Stat strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat
          label="Login attempts"
          value={<CountUp value={attempts} />}
          icon={<Activity className="h-4 w-4" />}
          tone="text-gradient"
          glow="bg-brand-500/50"
          loading={loading}
          hint={liveDelta > 0 ? `+${liveDelta} since you arrived` : "All time"}
        />
        <MiniStat
          label="Unique attackers"
          value={<CountUp value={stats.unique_ips || 0} />}
          icon={<Users className="h-4 w-4" />}
          tone="text-white"
          glow="bg-slate-300/20"
          loading={loading}
          hint="Distinct IPs"
        />
        <MiniStat
          label="Countries"
          value={<CountUp value={countries} />}
          icon={<Globe2 className="h-4 w-4" />}
          tone="text-fuchsia-300"
          glow="bg-fuchsia-500/45"
          loading={loading}
          hint="Where attacks come from"
        />
        <MiniStat
          label="Break-ins"
          value={<CountUp value={breaches} />}
          icon={<ShieldAlert className="h-4 w-4" />}
          tone="text-hot-400"
          glow="bg-hot-500/45"
          loading={loading}
          hint="Got a shell"
        />
      </div>

      {/* Cockpit: fits one screen on desktop, stacks on phones */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)]">
        {/* Left: attackers + countries */}
        <div className="order-3 flex min-h-0 flex-col gap-4 lg:order-1">
          <Panel
            title="Most persistent attackers"
            subtitle="Tap one to follow it on the globe"
            className="flex min-h-0 flex-col lg:flex-[3]"
            bodyClassName="min-h-0 flex-1 overflow-y-auto p-2"
          >
            {loading ? (
              <div className="p-2">
                <SkeletonRows rows={5} />
              </div>
            ) : stats.top_source_ips.length === 0 ? (
              <EmptyState title="No attackers yet" />
            ) : (
              <ul>
                {stats.top_source_ips.map((t, i) => (
                  <li key={t.ip}>
                    <button
                      onClick={() => toggleIP(t.ip)}
                      className={`grid w-full grid-cols-[1.25rem_1fr_auto] items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-ink-800 ${
                        selectedIP === t.ip ? "bg-brand-400/10" : ""
                      }`}
                    >
                      <span className="font-mono text-[11px] text-slate-500">
                        {i + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                          <span aria-hidden="true">{flag(t.country_code)}</span>
                          <span className="truncate font-mono text-[13px] text-slate-100">
                            {t.ip}
                          </span>
                        </span>
                        <span className="mt-1 block h-1 overflow-hidden rounded-full bg-ink-700">
                          <span
                            className="block h-full rounded-full bg-hot-400/80"
                            style={{ width: `${(t.count / maxTop) * 100}%` }}
                          />
                        </span>
                      </span>
                      <span className="text-right font-mono text-xs tabular-nums text-hot-300">
                        {fmtCompact(t.count)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title="Top countries"
            className="flex min-h-0 flex-col lg:flex-[2]"
            bodyClassName="min-h-0 flex-1 overflow-y-auto px-4 py-3"
          >
            {loading ? (
              <SkeletonRows rows={4} />
            ) : stats.by_country.length === 0 ? (
              <EmptyState title="No location data yet" />
            ) : (
              <ul className="space-y-2.5">
                {stats.by_country.slice(0, 8).map((c) => (
                  <li key={c.country_code}>
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="truncate text-slate-200">
                        {flag(c.country_code)}{" "}
                        {resolveCountryName(c.country_code, c.country_name)}
                      </span>
                      <span className="shrink-0 font-mono text-xs text-slate-400">
                        {c.percentage}%
                      </span>
                    </div>
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-ink-700">
                      <div
                        className="h-full rounded-full bg-fuchsia-400/80"
                        style={{
                          width: `${Math.max(2, Math.min(100, c.percentage))}%`,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        {/* Centre: globe + 24h activity */}
        <section className="relative order-1 flex min-h-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[radial-gradient(ellipse_at_50%_46%,rgba(40, 96, 217,0.34)_0%,rgba(43, 43, 43,0.55)_42%,rgba(12, 12, 12,0.7)_78%)] shadow-[0_0_90px_-30px_rgba(92, 141, 246,0.55)] lg:order-2">
          <div className="relative h-[340px] sm:h-[440px] lg:h-auto lg:min-h-0 lg:flex-1">
            {!fullGlobe && globe}
            {globeOverlay}
            {globeChips}
          </div>
          <div className="border-t border-white/[0.07] bg-ink-950/50 px-4 py-2.5 backdrop-blur">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">Last 24 hours</span>
              <span className="text-slate-500">Login attempts per hour</span>
            </div>
            <ActivityChart data={hourly} loading={loading} height={48} />
          </div>
        </section>

        {/* Right: live feed */}
        <Panel
          title="Live feed"
          action={
            <Badge tone="green">
              <LiveDot /> Live
            </Badge>
          }
          className="order-2 flex min-h-0 flex-col lg:order-3 max-lg:max-h-[480px]"
          bodyClassName="min-h-0 flex-1 overflow-y-auto p-2"
        >
          {loading ? (
            <div className="p-2">
              <SkeletonRows rows={6} />
            </div>
          ) : stats.recent_feeds.length === 0 ? (
            <EmptyState title="Waiting for the next attacker">
              New connections appear here within seconds.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-ink-700/60">
              {stats.recent_feeds.slice(0, 25).map((ev, i) => {
                const label = eventLabel(ev.event_type);
                return (
                  <li key={ev.id || i} className={i < 3 ? 'animate-rise-in' : ''}>
                    <button
                      onClick={() => toggleIP(ev.source_ip)}
                      className={`w-full rounded-lg px-2.5 py-2 ${i === 0 ? 'animate-flash-in' : ''} text-left transition-colors hover:bg-ink-800 ${
                        selectedIP === ev.source_ip ? "bg-brand-400/10" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[13px] text-slate-100">
                          {ev.source_ip}
                        </span>
                        <Badge tone={label.tone}>{label.text}</Badge>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-slate-400">
                          {flag(ev.country_code)}{" "}
                          {ev.city || resolveCountryName(ev.country_code)}
                          {ev.username && (
                            <span className="ml-1.5 font-mono text-slate-500">
                              {ev.username}
                              {ev.password ? ` / ${ev.password}` : ""}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 text-[11px] text-slate-500">
                          {fmtAgo(ev.timestamp)}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      {fullGlobe && (
        <div
          className="fixed inset-0 z-50 bg-[radial-gradient(ellipse_at_center,#2a1668_0%,#0b0a16_55%,#06050d_85%)]"
          role="dialog"
          aria-modal="true"
          aria-label="Globe"
        >
          <div className="relative h-full w-full">
            {globe}
            {globeOverlay}
            {globeChips}
          </div>
        </div>
      )}
    </div>
  );
}

function MiniStat({
  label,
  value,
  hint,
  icon,
  tone,
  glow,
  loading,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon: ReactNode;
  tone: string;
  glow: string;
  loading: boolean;
}) {
  return (
    <div className="glass group relative overflow-hidden rounded-2xl px-3.5 py-2.5 transition-transform sm:px-4 sm:py-3  duration-300 hover:-translate-y-0.5">
      <span
        className={`pointer-events-none absolute -right-6 -top-10 h-28 w-28 rounded-full opacity-60 blur-2xl transition-opacity duration-300 group-hover:opacity-100 ${glow}`}
        aria-hidden="true"
      />
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-xs font-medium text-slate-400">{label}</div>
          <div className={`mt-1 font-display text-[1.65rem] font-semibold leading-none tabular-nums tracking-tight sm:text-[2rem] ${tone}`}>
            {loading ? <Skeleton className="mt-1 h-7 w-20" /> : value}
          </div>
        </div>
        <span className="hidden rounded-xl border border-white/[0.08] bg-white/[0.04] p-2 text-slate-300 sm:block">{icon}</span>
      </div>
      {hint && <div className="relative mt-1.5 truncate text-[11px] text-slate-500">{hint}</div>}
    </div>
  );
}
