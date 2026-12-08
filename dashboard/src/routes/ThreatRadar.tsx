import { FormEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ExternalLink, Fingerprint, Globe2, Radar, Search, Server, ShieldAlert, ShieldCheck, Waves } from 'lucide-react';
import useTelemetry, { resolveCountryName } from '../hooks/useTelemetry';
import { secureFetch } from '../api/client';
import { API_BASE_URL } from '../hooks/useApi';
import {
  Badge,
  Button,
  EmptyState,
  ErrorNotice,
  Page,
  PageHeader,
  Panel,
  Skeleton,
  SkeletonRows,
  Tabs,
  flag,
  fmtAgo,
  fmtNum,
  useNow,
} from '../components/ui';

interface AbuseData {
  score: number;
  total_reports?: number;
  num_distinct_users?: number;
  isp?: string;
  usage_type?: string;
  domain?: string;
  country_code?: string;
  last_reported_at?: string;
  unavailable?: boolean;
}

interface GreyNoiseData {
  noise: boolean;
  riot: boolean;
  classification: string;
  name: string;
  link?: string;
  last_seen?: string;
}

interface Intel {
  ip: string;
  abuseipdb?: AbuseData | null;
  greynoise?: GreyNoiseData | null;
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const looksLikeIP = (s: string) => IPV4.test(s) || (s.includes(':') && /^[0-9a-fA-F:]+$/.test(s));

type ListMode = 'top' | 'recent';

export default function ThreatRadar() {
  useNow();
  const { stats, hasLoaded } = useTelemetry();
  const isLoading = !hasLoaded;
  const [params, setParams] = useSearchParams();
  const [input, setInput] = useState(params.get('ip') || '');
  const [mode, setMode] = useState<ListMode>('top');
  const [intel, setIntel] = useState<Intel | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const current = params.get('ip') || '';
  const top = stats.top_source_ips || [];

  const recent = useMemo(() => {
    const seen = new Set<string>();
    const out: { ip: string; country_code?: string; city?: string; timestamp?: string }[] = [];
    for (const ev of stats.recent_feeds || []) {
      if (!ev.source_ip || seen.has(ev.source_ip)) continue;
      seen.add(ev.source_ip);
      out.push({ ip: ev.source_ip, country_code: ev.country_code, city: ev.city, timestamp: ev.timestamp });
      if (out.length === 10) break;
    }
    return out;
  }, [stats.recent_feeds]);

  // Default to the busiest attacker so the page isn't empty on first visit.
  useEffect(() => {
    if (!current && top.length) {
      setParams({ ip: top[0].ip }, { replace: true });
    }
  }, [current, top, setParams]);

  useEffect(() => {
    if (!current) return;
    setInput(current);
    if (!looksLikeIP(current)) {
      setErr("That doesn't look like an IP address.");
      setIntel(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setErr(null);
    secureFetch(`${API_BASE_URL}/api/v1/telemetry/radar?ip=${encodeURIComponent(current)}`)
      .then(async (res) => {
        if (res.status === 400) throw new Error('Only public IP addresses can be looked up.');
        if (res.status === 429) throw new Error('Too many lookups. Wait a few seconds and try again.');
        if (!res.ok) throw new Error(`Lookup failed (HTTP ${res.status}).`);
        return res.json();
      })
      .then((d: Intel) => alive && setIntel(d))
      .catch((e: Error) => alive && (setErr(e.message), setIntel(null)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [current]);

  const lookup = (ip: string) => {
    const v = ip.trim();
    if (!v) return;
    setParams({ ip: v });
    if (window.matchMedia('(max-width: 1023px)').matches) window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    lookup(input);
  };

  const local = top.find((t) => t.ip === current);
  const localRecent = recent.find((r) => r.ip === current);
  const cc = local?.country_code || localRecent?.country_code || intel?.abuseipdb?.country_code;
  const city = local?.city || localRecent?.city;

  return (
    <Page>
      <PageHeader
        eyebrow="IP reputation"
        icon={<Radar className="h-3.5 w-3.5" />}
        title="Who is this attacker?"
        description="Look up any IP address to see what the rest of the internet knows about it: how often it has been reported for abuse, what kind of network it comes from, and whether it is a known mass scanner that hits every server on the internet."
      />

      <form onSubmit={onSubmit} className="flex gap-2">
        <label className="relative flex-1">
          <span className="sr-only">IP address</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            inputMode="decimal"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Enter an IP address, e.g. 185.220.101.4"
            className="w-full rounded-xl border border-ink-600 bg-ink-850 py-3 pl-10 pr-3 font-mono text-[16px] text-slate-100 placeholder:font-sans placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none sm:text-sm"
          />
        </label>
        <Button type="submit" variant="primary" className="px-5">
          Look up
        </Button>
      </form>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          {err && <ErrorNotice>{err}</ErrorNotice>}

          {/* Identity */}
          <Panel>
            {loading && !intel ? (
              <div className="space-y-3">
                <Skeleton className="h-8 w-56" />
                <Skeleton className="h-4 w-40" />
              </div>
            ) : current ? (
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-3">
                    <span className="text-3xl leading-none" aria-hidden="true">
                      {flag(cc)}
                    </span>
                    <h2 className="break-all font-mono text-2xl font-semibold text-white">{current}</h2>
                  </div>
                  <p className="mt-2 text-sm text-slate-400">
                    {[city, cc ? resolveCountryName(cc) : null].filter(Boolean).join(', ') || 'Location unknown'}
                  </p>
                </div>
                <div className="sm:text-right">
                  <div className="text-xs text-slate-500">Attempts on this honeypot</div>
                  <div className="font-mono text-2xl font-semibold text-cyan-300">{local ? fmtNum(local.count) : localRecent ? 'Recent' : '0'}</div>
                </div>
              </div>
            ) : (
              <EmptyState title="Enter an IP to begin" icon={<Search className="h-5 w-5" />} />
            )}
          </Panel>

          {current && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <AbusePanel data={intel?.abuseipdb} loading={loading} ip={current} />
              <GreyNoisePanel data={intel?.greynoise} loading={loading} ip={current} />
            </div>
          )}

          {current && (
            <div className="flex flex-wrap gap-2 text-sm">
              <Link to={`/terminal`} className="rounded-xl border border-ink-700 bg-ink-900 px-3 py-2 text-slate-300 hover:border-ink-500 hover:text-white">
                See session replays
              </Link>
              <a
                href={`https://www.shodan.io/host/${encodeURIComponent(current)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-ink-700 bg-ink-900 px-3 py-2 text-slate-300 hover:border-ink-500 hover:text-white"
              >
                Shodan <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <a
                href={`https://ipinfo.io/${encodeURIComponent(current)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-ink-700 bg-ink-900 px-3 py-2 text-slate-300 hover:border-ink-500 hover:text-white"
              >
                ipinfo <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          )}
        </div>

        <Panel
          title="Attackers seen here"
          subtitle="Tap one to look it up"
          bodyClassName="p-3"
          className="lg:sticky lg:top-6 lg:self-start"
        >
          <Tabs<ListMode>
            value={mode}
            onChange={setMode}
            tabs={[
              { id: 'top', label: 'Most active' },
              { id: 'recent', label: 'Latest' },
            ]}
          />
          <ul className="mt-3 space-y-1">
            {isLoading ? (
              <SkeletonRows rows={8} />
            ) : (mode === 'top' ? top.slice(0, 10) : recent).length === 0 ? (
              <EmptyState title="No attackers yet" />
            ) : (
              (mode === 'top' ? top.slice(0, 10) : recent).map((row) => {
                const active = row.ip === current;
                return (
                  <li key={row.ip}>
                    <button
                      onClick={() => lookup(row.ip)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                        active ? 'bg-cyan-400/10 ring-1 ring-cyan-400/40' : 'hover:bg-ink-800'
                      }`}
                    >
                      <span aria-hidden="true">{flag(row.country_code)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-mono text-sm text-slate-100">{row.ip}</span>
                        <span className="block truncate text-xs text-slate-500">{row.city || resolveCountryName(row.country_code || '')}</span>
                      </span>
                      <span className="shrink-0 font-mono text-xs text-slate-400">
                        {'count' in row ? fmtNum((row as { count: number }).count) : fmtAgo((row as { timestamp?: string }).timestamp)}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </Panel>
      </div>
    </Page>
  );
}

function AbusePanel({ data, loading, ip }: { data?: AbuseData | null; loading: boolean; ip: string }) {
  const score = data?.score ?? 0;
  const tone = score >= 75 ? 'red' : score >= 25 ? 'amber' : 'green';
  const bar = score >= 75 ? 'bg-rose-500' : score >= 25 ? 'bg-amber-400' : 'bg-emerald-400';
  const verdict =
    score >= 75
      ? 'Widely reported as abusive'
      : score >= 25
        ? 'Some abuse reports'
        : (data?.total_reports ?? 0) > 0
          ? 'Few reports'
          : 'No abuse reports';

  return (
    <Panel
      title="Abuse reports"
      icon={<ShieldAlert className="h-4 w-4 text-rose-400" />}
      subtitle="From AbuseIPDB, where admins report bad IPs"
      action={
        <a
          href={`https://www.abuseipdb.com/check/${encodeURIComponent(ip)}`}
          target="_blank"
          rel="noreferrer"
          className="text-slate-500 hover:text-white"
          title="Open on AbuseIPDB"
        >
          <ExternalLink className="h-4 w-4" />
        </a>
      }
    >
      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-10 w-24" />
          <Skeleton className="h-2 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : !data || data.unavailable ? (
        <p className="text-sm text-slate-500">This lookup isn't available right now. Use the link above to check AbuseIPDB directly.</p>
      ) : (
        <div className="space-y-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="font-mono text-4xl font-semibold text-white">
                {score}
                <span className="text-lg text-slate-500">%</span>
              </div>
              <div className="text-xs text-slate-500">confidence this IP is abusive</div>
            </div>
            <Badge tone={tone}>{verdict}</Badge>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-ink-700">
            <div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.max(2, score)}%` }} />
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Field icon={<Server className="h-3.5 w-3.5" />} label="Network" value={data.isp || 'Unknown'} />
            <Field icon={<Globe2 className="h-3.5 w-3.5" />} label="Type" value={data.usage_type || 'Unknown'} />
            <Field label="Reports" value={fmtNum(data.total_reports ?? 0)} />
            <Field label="Last reported" value={data.last_reported_at ? fmtAgo(data.last_reported_at) : 'Never'} />
          </dl>
        </div>
      )}
    </Panel>
  );
}

function GreyNoisePanel({ data, loading, ip }: { data?: GreyNoiseData | null; loading: boolean; ip: string }) {
  const cls = (data?.classification || 'unknown').toLowerCase();
  const verdict = data?.riot
    ? { title: 'Known good service', body: 'This address belongs to a well-known business service, so the traffic is probably harmless.', tone: 'green' as const, Icon: ShieldCheck }
    : cls === 'malicious'
      ? { title: 'Known bad actor', body: 'Researchers have seen this IP attacking servers across the internet.', tone: 'red' as const, Icon: ShieldAlert }
      : data?.noise
        ? { title: 'Mass scanner', body: 'This IP sprays the whole internet. It is not targeting this server specifically.', tone: 'amber' as const, Icon: Waves }
        : { title: 'Not a known mass scanner', body: "GreyNoise hasn't seen this IP scanning the internet at large, so the activity may be more targeted.", tone: 'cyan' as const, Icon: Fingerprint };
  const { Icon } = verdict;

  return (
    <Panel
      title="Internet-wide scanning"
      icon={<Waves className="h-4 w-4 text-cyan-300" />}
      subtitle="From GreyNoise, which watches scanners across the internet"
      action={
        <a
          href={data?.link || `https://viz.greynoise.io/ip/${encodeURIComponent(ip)}`}
          target="_blank"
          rel="noreferrer"
          className="text-slate-500 hover:text-white"
          title="Open on GreyNoise"
        >
          <ExternalLink className="h-4 w-4" />
        </a>
      }
    >
      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-10 w-40" />
          <Skeleton className="h-4 w-full" />
        </div>
      ) : !data ? (
        <p className="text-sm text-slate-500">This lookup isn't available right now. Use the link above to check GreyNoise directly.</p>
      ) : (
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <span className={`rounded-xl p-2.5 ${verdict.tone === 'red' ? 'bg-rose-500/10 text-rose-400' : verdict.tone === 'amber' ? 'bg-amber-400/10 text-amber-300' : verdict.tone === 'green' ? 'bg-emerald-400/10 text-emerald-300' : 'bg-cyan-400/10 text-cyan-300'}`}>
              <Icon className="h-5 w-5" />
            </span>
            <div>
              <div className="font-semibold text-white">{verdict.title}</div>
              <p className="mt-1 text-sm text-slate-400">{verdict.body}</p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Field label="Label" value={data.name && data.name !== 'unknown' ? data.name : '—'} />
            <Field label="Classification" value={cls} />
            <Field label="Last seen" value={data.last_seen && data.last_seen !== 'N/A' ? data.last_seen : '—'} />
          </dl>
        </div>
      )}
    </Panel>
  );
}

function Field({ label, value, icon }: { label: string; value: ReactNode; icon?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1 text-xs text-slate-500">
        {icon}
        {label}
      </dt>
      <dd className="mt-0.5 truncate text-slate-200">{value}</dd>
    </div>
  );
}
