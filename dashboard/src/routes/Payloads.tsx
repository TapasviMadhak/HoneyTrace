import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Biohazard,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode,
  HardDrive,
  Lock,
  RefreshCw,
  Server,
  X,
} from 'lucide-react';
import { downloadWithAuth, secureFetch } from '../api/client';
import { API_BASE_URL, useApi } from '../hooks/useApi';
import { OperatorKeyButton, useHasApiKey } from '../components/OperatorKey';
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
  Stat,
  StatGrid,
  Tabs,
  fmtAgo,
  fmtBytes,
  fmtDateTime,
  fmtNum,
  useNow,
} from '../components/ui';

interface PayloadItem {
  id: string;
  timestamp: string;
  source_ip: string;
  session_id?: string;
  url?: string;
  sha256?: string;
  file_path?: string;
  size_bytes: number;
  file_type?: string;
}

interface Inspection {
  id: string;
  sha256: string;
  md5: string;
  source_ip: string;
  timestamp: string;
  size_bytes: number;
  file_type: string;
  magic_bytes: string;
  hex_dump: string;
  is_binary: boolean;
  raw_script?: string;
  extracted_iocs: string[];
}

/** Make URLs and hosts unclickable and unmistakably not-for-visiting. */
function defang(s?: string): string {
  if (!s) return '';
  return s.replace(/^http/i, 'hxxp').replace(/\.(?=[^./]*(\/|:|$))/, '[.]');
}

function hostOf(url?: string): string {
  if (!url) return '';
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

function fileName(p: PayloadItem): string {
  const fromUrl = p.url?.split('?')[0].split('/').filter(Boolean).pop();
  if (fromUrl && !fromUrl.includes(':')) return fromUrl;
  return p.sha256 ? `${p.sha256.slice(0, 12)}…` : 'unknown file';
}

const PAGE = 20;

export default function Payloads() {
  useNow();
  const { data, loading, error, refreshing, reload } = useApi<{ items: PayloadItem[] }>('/api/v1/telemetry/payloads', 30000);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [inspect, setInspect] = useState<PayloadItem | null>(null);

  const items = useMemo(() => (Array.isArray(data?.items) ? data!.items : []), [data]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items;
    return items.filter((p) =>
      [p.source_ip, p.url, p.sha256, p.file_type].filter(Boolean).some((v) => String(v).toLowerCase().includes(s))
    );
  }, [items, q]);

  const unique = useMemo(() => new Set(items.map((p) => p.sha256).filter(Boolean)).size, [items]);
  const hosts = useMemo(() => new Set(items.map((p) => hostOf(p.url)).filter(Boolean)).size, [items]);
  const bytes = useMemo(() => {
    const seen = new Map<string, number>();
    for (const p of items) if (p.sha256) seen.set(p.sha256, p.size_bytes || 0);
    return [...seen.values()].reduce((a, b) => a + b, 0);
  }, [items]);

  return (
    <Page>
      <PageHeader
        eyebrow="Malware"
        icon={<Biohazard className="h-3.5 w-3.5" />}
        title="Malware attackers tried to install"
        description="After breaking in, most bots immediately download a program: usually a crypto miner or a botnet client that turns the server into another attacker. The honeypot lets the download happen, then locks the file away so it never runs. Here's what was caught."
        actions={
          <Button onClick={reload} disabled={refreshing}>
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {error && <ErrorNotice onRetry={reload}>{error}</ErrorNotice>}

      <StatGrid>
        <Stat label="Download attempts" value={fmtNum(items.length)} tone="red" icon={<Download className="h-4 w-4" />} loading={loading} />
        <Stat label="Different files" value={fmtNum(unique)} tone="violet" icon={<FileCode className="h-4 w-4" />} loading={loading} />
        <Stat label="Malware servers" value={fmtNum(hosts)} tone="amber" icon={<Server className="h-4 w-4" />} hint="Where files came from" loading={loading} />
        <Stat label="Stored safely" value={fmtBytes(bytes)} icon={<HardDrive className="h-4 w-4" />} loading={loading} />
      </StatGrid>

      <div className="flex items-start gap-3 rounded-xl border border-amber-400/20 bg-amber-400/5 px-4 py-3 text-sm text-amber-100/90">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <p>
          These are real, working malware samples. Web addresses are shown “defanged” (hxxp, [.]) so they can't be clicked by
          accident. Downloading the raw files is limited to the site owner.
        </p>
      </div>

      <Panel
        title="Captured files"
        subtitle="Newest first"
        action={<SearchInput value={q} onChange={setQ} placeholder="Search hash, IP, URL…" className="hidden w-64 sm:block" />}
        bodyClassName="p-0"
      >
        <div className="p-3 sm:hidden">
          <SearchInput value={q} onChange={setQ} placeholder="Search hash, IP, URL…" />
        </div>
        {loading ? (
          <div className="p-4">
            <SkeletonRows rows={6} />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState title={q ? 'No matches' : 'No malware caught yet'} icon={<Biohazard className="h-5 w-5" />}>
            {q ? 'Try a different search.' : 'When an attacker downloads a file after breaking in, it will appear here.'}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-ink-700/60">
            {filtered.slice(0, shown).map((p) => (
              <li key={p.id}>
                <button
                  onClick={() => setInspect(p)}
                  className="flex w-full flex-col gap-2 px-4 py-3.5 text-left transition-colors hover:bg-ink-800/50 sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="rounded-lg bg-fuchsia-400/10 p-2 text-fuchsia-300">
                      <FileCode className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-mono text-sm font-semibold text-white">{fileName(p)}</span>
                        {p.size_bytes > 0 ? <Badge>{fmtBytes(p.size_bytes)}</Badge> : <Badge tone="amber">link only</Badge>}
                      </div>
                      <div className="truncate font-mono text-xs text-slate-500">{defang(p.url) || p.file_path || '—'}</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 pl-11 text-xs text-slate-500 sm:pl-0">
                    <span className="font-mono text-slate-400">{p.source_ip}</span>
                    <span title={fmtDateTime(p.timestamp)}>{fmtAgo(p.timestamp)}</span>
                    <span className="font-medium text-brand-300">Details</span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="pb-4">
          <ShowMore shown={shown} total={filtered.length} onMore={() => setShown((s) => s + PAGE)} />
        </div>
      </Panel>

      {inspect && <InspectSheet item={inspect} onClose={() => setInspect(null)} />}
    </Page>
  );
}

type SheetTab = 'overview' | 'script' | 'hex' | 'iocs';

function InspectSheet({ item, onClose }: { item: PayloadItem; onClose: () => void }) {
  const isOperator = useHasApiKey();
  const [data, setData] = useState<Inspection | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<SheetTab>('overview');
  const [copied, setCopied] = useState<string | null>(null);
  const [dl, setDl] = useState<'idle' | 'busy' | 'auth' | 'error'>('idle');

  useEffect(() => {
    secureFetch(`${API_BASE_URL}/api/v1/telemetry/payloads/inspect?id=${encodeURIComponent(item.id || item.sha256 || '')}`)
      .then((r) => {
        if (!r.ok) throw new Error(`Couldn't load details (HTTP ${r.status}).`);
        return r.json();
      })
      .then(setData)
      .catch((e: Error) => setErr(e.message));
  }, [item]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const copy = (t: string, id: string) => {
    navigator.clipboard.writeText(t);
    setCopied(id);
    setTimeout(() => setCopied(null), 1500);
  };

  const sha = data?.sha256 || item.sha256 || '';
  const download = async () => {
    setDl('busy');
    const r = await downloadWithAuth(
      `${API_BASE_URL}/api/v1/telemetry/payloads/download?sha256=${encodeURIComponent(sha)}`,
      `malware-${sha.slice(0, 12)}.bin`
    );
    setDl(r === 'ok' ? 'idle' : r);
  };

  const tabs: { id: SheetTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    ...(data?.raw_script ? [{ id: 'script' as const, label: 'Script' }] : []),
    { id: 'hex', label: data?.is_binary ? 'Hex' : 'Raw' },
    { id: 'iocs', label: `Indicators${data ? ` (${data.extracted_iocs?.length || 0})` : ''}` },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Malware details"
    >
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-ink-600 bg-ink-900 shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-ink-700 px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-fuchsia-300">Malware sample</p>
            <h2 className="mt-1 truncate font-mono text-lg font-semibold text-white">{fileName(item)}</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Dropped by <span className="font-mono text-slate-300">{item.source_ip}</span> · {fmtDateTime(item.timestamp)}
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-ink-800 hover:text-white" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-ink-700 px-5 py-3">
          <Tabs<SheetTab> value={tab} onChange={setTab} tabs={tabs} />
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {err ? (
            <ErrorNotice>{err}</ErrorNotice>
          ) : !data ? (
            <div className="space-y-3">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-32 w-full" />
            </div>
          ) : tab === 'overview' ? (
            <dl className="space-y-4 text-sm">
              <HashRow label="SHA-256" value={sha} copied={copied === 'sha'} onCopy={() => copy(sha, 'sha')} />
              {data.md5 && <HashRow label="MD5" value={data.md5} copied={copied === 'md5'} onCopy={() => copy(data.md5, 'md5')} />}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <dt className="text-xs text-slate-500">Type</dt>
                  <dd className="mt-0.5 text-slate-200">{data.file_type || 'Unknown'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Size</dt>
                  <dd className="mt-0.5 text-slate-200">{data.size_bytes ? fmtBytes(data.size_bytes) : 'Not stored (link only)'}</dd>
                </div>
                {data.magic_bytes && (
                  <div className="col-span-2">
                    <dt className="text-xs text-slate-500">First bytes</dt>
                    <dd className="mt-0.5 font-mono text-xs text-slate-300">{data.magic_bytes}</dd>
                  </div>
                )}
              </div>
              {item.url && (
                <div>
                  <dt className="text-xs text-slate-500">Downloaded from (defanged)</dt>
                  <dd className="mt-0.5 break-all font-mono text-xs text-amber-200">{defang(item.url)}</dd>
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                {sha && (
                  <a
                    href={`https://www.virustotal.com/gui/file/${encodeURIComponent(sha)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl border border-ink-600 bg-ink-800 px-3.5 py-2 text-sm text-slate-200 hover:bg-ink-700"
                  >
                    Check on VirusTotal <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
                {isOperator ? (
                  <Button variant="danger" onClick={download} disabled={dl === 'busy' || !sha || !data.size_bytes}>
                    <Download className="h-4 w-4" />
                    {dl === 'busy' ? 'Downloading…' : 'Download sample'}
                  </Button>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-2 rounded-xl border border-ink-700 px-3.5 py-2 text-sm text-slate-500">
                      <Lock className="h-4 w-4" /> Raw download is owner-only
                    </span>
                    <OperatorKeyButton />
                  </>
                )}
              </div>
              {dl === 'auth' && (
                <div className="flex flex-wrap items-center gap-3">
                  <ErrorNotice>The owner key is missing or wrong.</ErrorNotice>
                  <OperatorKeyButton />
                </div>
              )}
              {dl === 'error' && <ErrorNotice>The download failed. The file may not be stored on the server.</ErrorNotice>}
            </dl>
          ) : tab === 'script' ? (
            <Code text={data.raw_script || ''} />
          ) : tab === 'hex' ? (
            <Code text={data.hex_dump || 'Nothing to show.'} />
          ) : (
            <div className="space-y-1.5">
              <p className="mb-3 text-sm text-slate-400">
                Addresses, URLs and hashes pulled out of the file. Security teams use these “indicators of compromise” to spot the
                same attack elsewhere.
              </p>
              {(data.extracted_iocs || []).length === 0 ? (
                <EmptyState title="No indicators found" />
              ) : (
                data.extracted_iocs.map((ioc) => (
                  <div key={ioc} className="flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-950/50 px-3 py-2">
                    <code className="min-w-0 flex-1 break-all font-mono text-xs text-slate-200">{defang(ioc)}</code>
                    <button onClick={() => copy(ioc, ioc)} className="text-slate-500 hover:text-white" aria-label="Copy">
                      {copied === ioc ? <Check className="h-3.5 w-3.5 text-signal-300" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function HashRow({ label, value, copied, onCopy }: { label: string; value: string; copied: boolean; onCopy: () => void }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 flex items-start gap-2">
        <code className="min-w-0 flex-1 break-all font-mono text-xs text-slate-200">{value || '—'}</code>
        {value && (
          <button onClick={onCopy} className="shrink-0 text-slate-500 hover:text-white" aria-label={`Copy ${label}`}>
            {copied ? <Check className="h-4 w-4 text-signal-300" /> : <Copy className="h-4 w-4" />}
          </button>
        )}
      </dd>
    </div>
  );
}

function Code({ text }: { text: string }) {
  return (
    <pre className="max-h-[55dvh] overflow-auto rounded-xl border border-ink-700 bg-[#07060f] p-4 font-mono text-xs leading-relaxed text-signal-300">
      {text}
    </pre>
  );
}
