import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, KeyRound, PlayCircle, RefreshCw, ShieldAlert, Terminal, Users } from 'lucide-react';
import AbuseBadge from '../components/AbuseBadge';
import { useApi } from '../hooks/useApi';
import {
  Badge,
  Button,
  EmptyState,
  ErrorNotice,
  Page,
  PageHeader,
  Panel,
  SearchInput,
  ShowMore,
  Skeleton,
  Stat,
  StatGrid,
  flag,
  fmtAgo,
  fmtDateTime,
  fmtDuration,
  fmtNum,
  useNow,
} from '../components/ui';

interface BreachSession {
  session_id: string;
  source_ip: string;
  username: string;
  password: string;
  first_seen: string;
  last_seen: string;
  duration_sec: number;
  command_count: number;
  country_code?: string;
  city?: string;
}

interface BreachesData {
  breach_count: number;
  breach_status: boolean;
  items: BreachSession[];
}

const PAGE_SIZE = 24;

export default function Breaches() {
  useNow();
  const { data, loading, refreshing, error, reload } = useApi<BreachesData>('/api/v1/telemetry/breaches', 15000);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE_SIZE);
  const [onlyActive, setOnlyActive] = useState(false);

  const items = useMemo(() => (Array.isArray(data?.items) ? data!.items : []), [data]);
  const total = data?.breach_count ?? 0;

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter((i) => {
      if (onlyActive && i.command_count === 0) return false;
      if (!s) return true;
      return [i.source_ip, i.username, i.password, i.session_id, i.city, i.country_code]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(s));
    });
  }, [items, q, onlyActive]);

  const uniqueIps = useMemo(() => new Set(items.map((i) => i.source_ip)).size, [items]);
  const commands = useMemo(() => items.reduce((a, i) => a + (i.command_count || 0), 0), [items]);
  const avgStay = useMemo(
    () => (items.length ? items.reduce((a, i) => a + (i.duration_sec || 0), 0) / items.length : 0),
    [items]
  );

  return (
    <Page>
      <PageHeader
        eyebrow="Break-ins"
        icon={<ShieldAlert className="h-3.5 w-3.5" />}
        title="Attackers who got in"
        description={
          <>
            On purpose, this server lets attackers log in as root with almost any password. Once in, they land in a fake
            Linux shell and everything they type is recorded. Each card below is one of those sessions. Tap one to watch
            the replay.
          </>
        }
        actions={
          <Button onClick={reload} disabled={refreshing}>
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {error && <ErrorNotice onRetry={reload}>{error}</ErrorNotice>}

      <StatGrid>
        <Stat label="Break-ins" value={fmtNum(total)} tone="red" icon={<ShieldAlert className="h-4 w-4" />} loading={loading} />
        <Stat
          label="Different attackers"
          value={fmtNum(uniqueIps)}
          hint={total > items.length ? `In the latest ${items.length}` : undefined}
          icon={<Users className="h-4 w-4" />}
          loading={loading}
        />
        <Stat label="Commands typed" value={fmtNum(commands)} tone="amber" icon={<Terminal className="h-4 w-4" />} loading={loading} />
        <Stat label="Average stay" value={fmtDuration(avgStay)} tone="cyan" icon={<Clock className="h-4 w-4" />} loading={loading} />
      </StatGrid>

      <Panel bodyClassName="p-3 sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SearchInput
            value={q}
            onChange={(v) => {
              setQ(v);
              setShown(PAGE_SIZE);
            }}
            placeholder="Search IP, password, city…"
            className="w-full sm:max-w-sm"
          />
          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-400">
              <input
                type="checkbox"
                checked={onlyActive}
                onChange={(e) => setOnlyActive(e.target.checked)}
                className="h-4 w-4 rounded border-ink-500 bg-ink-800 accent-cyan-400"
              />
              Only ones that ran commands
            </label>
            <span className="whitespace-nowrap text-xs text-slate-500">{fmtNum(filtered.length)} shown</span>
          </div>
        </div>
      </Panel>

      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-44 rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Panel>
          <EmptyState
            title={q || onlyActive ? 'Nothing matches that filter' : 'No break-ins yet'}
            icon={<ShieldAlert className="h-5 w-5" />}
          >
            {q || onlyActive
              ? 'Try a different search or clear the filter.'
              : 'Plenty of bots are trying. When one gets in it will show up here within seconds.'}
          </EmptyState>
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filtered.slice(0, shown).map((s) => (
              <BreachCard key={s.session_id} s={s} />
            ))}
          </div>
          <ShowMore shown={shown} total={filtered.length} onMore={() => setShown((n) => n + PAGE_SIZE)} />
        </>
      )}
    </Page>
  );
}

function BreachCard({ s }: { s: BreachSession }) {
  const place = [s.city, s.country_code].filter(Boolean).join(', ');
  return (
    <article className="flex flex-col rounded-2xl border border-ink-700 bg-ink-900/80 p-4 transition-colors hover:border-rose-500/40">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-lg leading-none" aria-hidden="true">
              {flag(s.country_code)}
            </span>
            <span className="truncate font-mono text-[15px] font-semibold text-white">{s.source_ip}</span>
          </div>
          <p className="mt-1 truncate text-xs text-slate-500">{place || 'Unknown location'}</p>
        </div>
        <AbuseBadge ip={s.source_ip} />
      </div>

      <div className="mt-4 flex items-center gap-2 rounded-xl border border-ink-700 bg-ink-950/60 px-3 py-2 font-mono text-[13px]">
        <KeyRound className="h-3.5 w-3.5 shrink-0 text-rose-400" />
        <span className="truncate text-slate-300">
          <span className="text-emerald-300">{s.username || '?'}</span>
          <span className="text-slate-600"> / </span>
          <span className="text-amber-200">{s.password || '(empty)'}</span>
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-xs">
        <div>
          <dt className="text-slate-500">When</dt>
          <dd className="mt-0.5 text-slate-200" title={fmtDateTime(s.first_seen)}>
            {fmtAgo(s.first_seen)}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Stayed</dt>
          <dd className="mt-0.5 text-slate-200">{fmtDuration(s.duration_sec)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Commands</dt>
          <dd className="mt-0.5 text-slate-200">{fmtNum(s.command_count)}</dd>
        </div>
      </dl>

      <div className="mt-4 flex items-center justify-between border-t border-ink-700/70 pt-3">
        {s.command_count > 0 ? <Badge tone="amber">Ran commands</Badge> : <Badge>Looked and left</Badge>}
        <Link
          to={`/terminal?session=${encodeURIComponent(s.session_id)}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-cyan-300 hover:text-cyan-200"
        >
          <PlayCircle className="h-4 w-4" />
          Watch replay
        </Link>
      </div>
    </article>
  );
}
