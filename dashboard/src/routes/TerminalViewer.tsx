import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  Clock,
  ListVideo,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Terminal as TerminalIcon,
  User,
} from 'lucide-react';
import { secureFetch } from '../api/client';
import { API_BASE_URL, useApi } from '../hooks/useApi';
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
  SkeletonRows,
  Tabs,
  fmtAgo,
  fmtDateTime,
  fmtDuration,
  fmtNum,
  useNow,
} from '../components/ui';

interface CommandItem {
  id: string;
  timestamp: string;
  source_ip: string;
  session_id?: string;
  command: string;
}

interface Frame {
  time_offset_ms: number;
  direction: string;
  data: string;
}

interface Recording {
  id: string;
  source_ip: string;
  username: string;
  first_seen: string;
  duration_sec: number;
  size_bytes: number;
  command_list: string[];
  frames?: Frame[];
}

// Cowrie output can contain terminal escape codes; we render plain text.
// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07|\x1b[()][A-Z0-9]|[\x00-\x08\x0b\x0c\x0e-\x1a\x1c-\x1f]/g;
const clean = (s: string) => s.replace(ANSI, '').replace(/\r\n/g, '\n').replace(/\r/g, '');

const SPEEDS = [1, 2, 4, 8];
const LIST_PAGE = 40;

type Mode = 'replays' | 'commands';

export default function TerminalViewer() {
  useNow();
  const [params, setParams] = useSearchParams();
  const [mode, setMode] = useState<Mode>('replays');
  const recs = useApi<{ items: Recording[] }>('/api/v1/telemetry/sessions/recordings', 30000);
  const cmds = useApi<{ items: CommandItem[] }>('/api/v1/telemetry/commands', 30000);

  const recordings = useMemo(() => (Array.isArray(recs.data?.items) ? recs.data!.items : []), [recs.data]);
  const commands = useMemo(() => (Array.isArray(cmds.data?.items) ? cmds.data!.items : []), [cmds.data]);

  const selected = params.get('session') || '';
  const select = (id: string) => {
    const next = new URLSearchParams(params);
    if (id) next.set('session', id);
    else next.delete('session');
    setParams(next);
  };

  // Desktop: pick the newest session automatically so the player isn't empty.
  useEffect(() => {
    if (!selected && recordings.length && window.matchMedia('(min-width: 1024px)').matches) {
      const next = new URLSearchParams(params);
      next.set('session', recordings[0].id);
      setParams(next, { replace: true });
    }
  }, [recordings, selected, params, setParams]);

  const refreshing = recs.refreshing || cmds.refreshing;

  return (
    <Page>
      <PageHeader
        eyebrow="Session replays"
        icon={<TerminalIcon className="h-3.5 w-3.5" />}
        title="Watch attackers at the keyboard"
        description="Every session that gets past the login is recorded keystroke by keystroke. Press play to see exactly what the bot or person typed, at the speed they typed it. Nothing they run is real: the shell is a convincing fake."
        actions={
          <Button
            onClick={() => {
              recs.reload();
              cmds.reload();
            }}
            disabled={refreshing}
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      <Tabs<Mode>
        value={mode}
        onChange={setMode}
        tabs={[
          {
            id: 'replays',
            label: 'Replays',
            count: recs.loading ? undefined : recordings.length,
            icon: <ListVideo className="h-4 w-4" />,
          },
          {
            id: 'commands',
            label: 'Every command',
            count: cmds.loading ? undefined : commands.length,
            icon: <TerminalIcon className="h-4 w-4" />,
          },
        ]}
      />

      {mode === 'replays' ? (
        <>
          {recs.error && <ErrorNotice onRetry={recs.reload}>{recs.error}</ErrorNotice>}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
            <div className={`min-w-0 ${selected ? "hidden lg:block" : ""}`}>
              <SessionList recordings={recordings} loading={recs.loading} selected={selected} onSelect={select} />
            </div>
            <div className={`min-w-0 ${selected ? "" : "hidden lg:block"}`}>
              {selected ? (
                <Player id={selected} onBack={() => select('')} />
              ) : (
                <Panel>
                  <EmptyState title="Pick a session" icon={<ListVideo className="h-5 w-5" />}>
                    Choose a recording on the left to start watching.
                  </EmptyState>
                </Panel>
              )}
            </div>
          </div>
        </>
      ) : (
        <CommandLog
          commands={commands}
          loading={cmds.loading}
          error={cmds.error}
          reload={cmds.reload}
          onOpen={(id) => {
            setMode('replays');
            select(id);
          }}
        />
      )}
    </Page>
  );
}

function SessionList({
  recordings,
  loading,
  selected,
  onSelect,
}: {
  recordings: Recording[];
  loading: boolean;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(LIST_PAGE);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return recordings;
    return recordings.filter(
      (r) =>
        r.source_ip.toLowerCase().includes(s) ||
        (r.username || '').toLowerCase().includes(s) ||
        (r.command_list || []).some((c) => c.toLowerCase().includes(s))
    );
  }, [recordings, q]);

  return (
    <Panel title="Recorded sessions" subtitle="Newest first" bodyClassName="p-3" className="lg:sticky lg:top-6">
      <SearchInput value={q} onChange={setQ} placeholder="Search IP or command…" />
      <div className="mt-3 space-y-2 lg:max-h-[620px] lg:overflow-y-auto lg:pr-1">
        {loading ? (
          <SkeletonRows rows={6} />
        ) : filtered.length === 0 ? (
          <EmptyState title={q ? 'No matches' : 'No recordings yet'}>
            {q ? 'Try a different IP or command.' : 'Recordings appear as soon as an attacker logs in.'}
          </EmptyState>
        ) : (
          <>
            {filtered.slice(0, shown).map((r) => {
              const active = r.id === selected;
              const n = r.command_list?.length || 0;
              return (
                <button
                  key={r.id}
                  onClick={() => onSelect(r.id)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    active ? 'border-cyan-400/50 bg-cyan-400/10' : 'border-ink-700 bg-ink-850 hover:border-ink-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-sm font-semibold text-white">{r.source_ip}</span>
                    <span className="shrink-0 text-xs text-slate-500" title={fmtDateTime(r.first_seen)}>
                      {fmtAgo(r.first_seen)}
                    </span>
                  </div>
                  <div className="mt-1.5 truncate rounded-md bg-ink-950/70 px-2 py-1 font-mono text-xs text-emerald-300">
                    {n ? `$ ${r.command_list[0]}` : <span className="text-slate-500">no commands typed</span>}
                  </div>
                  <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-500">
                    <span>
                      {n} command{n === 1 ? '' : 's'}
                    </span>
                    <span>{fmtDuration(r.duration_sec)}</span>
                    {r.username && <span className="truncate">as {r.username}</span>}
                  </div>
                </button>
              );
            })}
            <ShowMore shown={shown} total={filtered.length} onMore={() => setShown((s) => s + LIST_PAGE)} />
          </>
        )}
      </div>
    </Panel>
  );
}

function Player({ id, onBack }: { id: string; onBack: () => void }) {
  const [rec, setRec] = useState<Recording | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const screenRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr(null);
    setRec(null);
    setIdx(0);
    setPlaying(false);
    secureFetch(`${API_BASE_URL}/api/v1/telemetry/sessions/replay?id=${encodeURIComponent(id)}`)
      .then(async (res) => {
        if (res.status === 404) throw new Error('There is no recording for this session.');
        if (res.status === 429) throw new Error('Too many requests. Give it a few seconds and try again.');
        if (!res.ok) throw new Error(`Couldn't load the recording (HTTP ${res.status}).`);
        return res.json();
      })
      .then((d: Recording) => {
        if (!alive) return;
        setRec(d);
        setIdx(d.frames?.length ? 1 : 0);
        setPlaying(true);
      })
      .catch((e: Error) => alive && setErr(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id]);

  const frames = useMemo(() => rec?.frames || [], [rec]);
  const done = idx >= frames.length;

  useEffect(() => {
    if (!playing) return;
    if (done) {
      setPlaying(false);
      return;
    }
    const prev = idx > 0 ? frames[idx - 1].time_offset_ms : 0;
    const gap = Math.max(0, frames[idx].time_offset_ms - prev);
    const delay = Math.min(1800, Math.max(25, gap / speed));
    const t = setTimeout(() => setIdx((i) => i + 1), delay);
    return () => clearTimeout(t);
  }, [playing, idx, frames, speed, done]);

  const text = useMemo(() => clean(frames.slice(0, idx).map((f) => f.data).join('')), [frames, idx]);

  useEffect(() => {
    const el = screenRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [text]);

  const pct = frames.length ? Math.round((idx / frames.length) * 100) : 0;
  const elapsed = idx > 0 && frames.length ? frames[Math.min(idx, frames.length) - 1].time_offset_ms / 1000 : 0;
  const totalSec = frames.length ? frames[frames.length - 1].time_offset_ms / 1000 : 0;

  const toggle = () => {
    if (done) {
      setIdx(frames.length ? 1 : 0);
      setPlaying(true);
    } else setPlaying((p) => !p);
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-ink-700 bg-ink-900/80">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-700/70 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <button
            onClick={onBack}
            className="-ml-1 rounded-lg p-1 text-slate-400 hover:bg-ink-800 hover:text-white lg:hidden"
            aria-label="Back to sessions"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <div className="truncate font-mono text-sm font-semibold text-white">{rec?.source_ip || '…'}</div>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              {rec?.username && (
                <span className="flex items-center gap-1">
                  <User className="h-3 w-3" />
                  {rec.username}
                </span>
              )}
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {fmtDuration(totalSec)}
              </span>
            </div>
          </div>
        </div>
        {rec?.source_ip && (
          <Link
            to={`/radar?ip=${encodeURIComponent(rec.source_ip)}`}
            className="text-xs font-medium text-cyan-300 hover:text-cyan-200"
          >
            Look up this IP
          </Link>
        )}
      </div>

      <div className="bg-[#05070a]">
        <div className="flex items-center gap-1.5 border-b border-white/5 px-4 py-2">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
          <span className="ml-2 truncate font-mono text-[11px] text-slate-500">decoy shell · nothing here is real</span>
        </div>
        <div
          ref={screenRef}
          className="h-[52vh] min-h-[280px] overflow-y-auto px-4 py-3 font-mono text-[12.5px] leading-relaxed text-emerald-300 sm:h-[480px] sm:text-[13px]"
        >
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ) : err ? (
            <p className="text-amber-300">{err}</p>
          ) : frames.length === 0 ? (
            <p className="text-slate-500">This session was recorded but has no terminal output.</p>
          ) : (
            <pre className="whitespace-pre-wrap break-words">
              {text}
              {!done && <span className="ml-px inline-block h-4 w-2 translate-y-0.5 animate-pulse bg-emerald-300/80" />}
            </pre>
          )}
        </div>
      </div>

      <div className="h-1 bg-ink-800">
        <div className="h-full bg-gradient-to-r from-honey-400 to-honey-300 transition-[width] duration-150" style={{ width: `${pct}%` }} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2">
          <Button variant="primary" onClick={toggle} disabled={!frames.length}>
            {playing ? <Pause className="h-4 w-4" /> : done ? <RotateCcw className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {playing ? 'Pause' : done ? 'Replay' : 'Play'}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setIdx(frames.length);
              setPlaying(false);
            }}
            disabled={!frames.length || done}
            title="Skip to the end"
          >
            <SkipForward className="h-4 w-4" />
            <span className="hidden sm:inline">Skip to end</span>
          </Button>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs tabular-nums text-slate-500">
            {fmtDuration(elapsed)} / {fmtDuration(totalSec)}
          </span>
          <div className="flex rounded-lg border border-ink-700 bg-ink-850 p-0.5" role="group" aria-label="Playback speed">
            {SPEEDS.map((s) => (
              <button
                key={s}
                onClick={() => setSpeed(s)}
                aria-pressed={speed === s}
                className={`rounded-md px-2 py-1 font-mono text-xs ${
                  speed === s ? 'bg-ink-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>
      </div>

      {rec?.command_list?.length ? (
        <div className="border-t border-ink-700/70 px-4 py-3">
          <p className="mb-2 text-xs font-medium text-slate-400">Commands in this session</p>
          <div className="flex flex-wrap gap-1.5">
            {rec.command_list.map((c, i) => (
              <code
                key={i}
                className="max-w-full truncate rounded-md border border-ink-700 bg-ink-950/70 px-2 py-1 font-mono text-xs text-emerald-300"
              >
                {c}
              </code>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function CommandLog({
  commands,
  loading,
  error,
  reload,
  onOpen,
}: {
  commands: CommandItem[];
  loading: boolean;
  error: string | null;
  reload: () => void;
  onOpen: (sessionId: string) => void;
}) {
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(50);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return commands;
    return commands.filter((c) => c.command.toLowerCase().includes(s) || c.source_ip.includes(s));
  }, [commands, q]);

  return (
    <Panel
      title="Every command, newest first"
      subtitle={`${fmtNum(commands.length)} commands recorded`}
      action={<SearchInput value={q} onChange={setQ} placeholder="Filter…" className="hidden w-56 sm:block" />}
      bodyClassName="p-0"
    >
      <div className="p-3 sm:hidden">
        <SearchInput value={q} onChange={setQ} placeholder="Filter commands…" />
      </div>
      {error && (
        <div className="p-3">
          <ErrorNotice onRetry={reload}>{error}</ErrorNotice>
        </div>
      )}
      {loading ? (
        <div className="p-4">
          <SkeletonRows rows={8} />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title={q ? 'No matches' : 'No commands yet'} />
      ) : (
        <ul className="divide-y divide-ink-700/60">
          {filtered.slice(0, shown).map((c) => (
            <li key={c.id} className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
              <code className="min-w-0 flex-1 break-all font-mono text-[13px] text-emerald-300">
                <span className="select-none text-slate-600">$ </span>
                {c.command}
              </code>
              <div className="flex shrink-0 items-center gap-3 text-xs text-slate-500">
                <span className="font-mono text-slate-400">{c.source_ip}</span>
                <span title={fmtDateTime(c.timestamp)}>{fmtAgo(c.timestamp)}</span>
                {c.session_id && (
                  <button onClick={() => onOpen(c.session_id!)} aria-label="Watch the replay of this session">
                    <Badge tone="cyan">
                      <Play className="h-3 w-3" />
                      Replay
                    </Badge>
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="pb-4">
        <ShowMore shown={shown} total={filtered.length} onMore={() => setShown((s) => s + 50)} />
      </div>
    </Panel>
  );
}
