import React, { useState, useEffect } from 'react';
import { ShieldAlert, ShieldCheck, AlertTriangle, ExternalLink, Activity, Globe, Server } from 'lucide-react';
import { secureFetch } from '../api/client';

interface ReputationData {
  ip: string;
  score: number;
  total_reports?: number;
  num_distinct_users?: number;
  isp?: string;
  usage_type?: string;
  domain?: string;
  country_code?: string;
  is_whitelisted?: boolean;
  last_reported_at?: string;
  /** Set when the lookup failed or no intel feed is configured. Never show a made-up score. */
  unavailable?: boolean;
}

// Global in-memory cache to prevent redundant HTTP requests across table rows
const reputationCache: Record<string, ReputationData | undefined> = {};
const pendingRequests: Record<string, Promise<ReputationData> | undefined> = {};

// Tables can render hundreds of badges; run lookups a few at a time so the
// API's per-IP rate limit isn't blown in one burst.
const MAX_CONCURRENT = 3;
let active = 0;
const queue: Array<() => void> = [];
function schedule<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      active++;
      task()
        .then(resolve, reject)
        .finally(() => {
          active--;
          queue.shift()?.();
        });
    };
    if (active < MAX_CONCURRENT) run();
    else queue.push(run);
  });
}

export async function fetchReputation(ip: string): Promise<ReputationData> {
  if (!ip) {
    return { ip, score: 0, isp: 'Unknown', usage_type: 'Unknown' };
  }

  const cached = reputationCache[ip];
  if (cached) {
    return cached;
  }

  const pending = pendingRequests[ip];
  if (pending) {
    return pending;
  }

  const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
  const promise = schedule(() => secureFetch(`${API_BASE}/api/v1/telemetry/ip-intel?ip=${encodeURIComponent(ip)}`))
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((data: ReputationData) => {
      reputationCache[ip] = data;
      delete pendingRequests[ip];
      return data;
    })
    .catch(() => {
      // Don't cache failures (e.g. a 429): a later render can retry.
      const fallback: ReputationData = { ip, score: 0, unavailable: true };
      delete pendingRequests[ip];
      return fallback;
    });

  pendingRequests[ip] = promise;
  return promise;
}

interface AbuseBadgeProps {
  ip: string;
  className?: string;
  showDetails?: boolean;
}

export const AbuseBadge: React.FC<AbuseBadgeProps> = ({ ip, className = '', showDetails = true }) => {
  const [rep, setRep] = useState<ReputationData | null>(reputationCache[ip] || null);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(!reputationCache[ip]);

  useEffect(() => {
    if (!ip) return;
    let isMounted = true;

    if (reputationCache[ip]) {
      setRep(reputationCache[ip]);
      setLoading(false);
    } else {
      setLoading(true);
      fetchReputation(ip).then((data) => {
        if (isMounted) {
          setRep(data);
          setLoading(false);
        }
      });
    }

    return () => {
      isMounted = false;
    };
  }, [ip]);

  const score = rep?.score ?? 0;

  if (loading) {
    return <span className={`inline-block h-5 w-16 animate-pulse rounded-md bg-ink-700/70 ${className}`} aria-hidden="true" />;
  }

  // No feed configured or lookup failed: show nothing rather than a made-up score.
  if (!rep || rep.unavailable) return null;

  const tier =
    score >= 75
      ? { label: `${score}% abusive`, cls: 'border-rose-500/40 bg-rose-500/10 text-rose-300', bar: 'bg-rose-500', Icon: ShieldAlert }
      : score >= 25
        ? { label: `${score}% abusive`, cls: 'border-amber-400/40 bg-amber-400/10 text-amber-200', bar: 'bg-amber-400', Icon: AlertTriangle }
        : { label: score === 0 ? 'No reports' : `${score}% abusive`, cls: 'border-ink-600 bg-ink-800 text-slate-300', bar: 'bg-emerald-400', Icon: ShieldCheck };
  const { Icon } = tier;

  return (
    <div className="relative inline-block shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
        onMouseEnter={() => showDetails && setIsOpen(true)}
        onMouseLeave={() => showDetails && setIsOpen(false)}
        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${tier.cls} ${className}`}
        title={`AbuseIPDB confidence of abuse: ${score}%`}
        aria-expanded={isOpen}
      >
        <Icon className="h-3 w-3" />
        <span>{tier.label}</span>
      </button>

      {isOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-ink-600 bg-ink-850 p-3 text-xs text-slate-200 shadow-2xl shadow-black/60"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono font-semibold text-white">{ip}</span>
            <a
              href={`https://www.abuseipdb.com/check/${encodeURIComponent(ip)}`}
              target="_blank"
              rel="noreferrer"
              className="text-cyan-300 hover:text-white"
              title="Open the full AbuseIPDB report"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
          <div className="mb-1 flex justify-between text-slate-400">
            <span>Abuse confidence</span>
            <span className="font-medium text-slate-100">{score}%</span>
          </div>
          <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-ink-700">
            <div className={`h-full rounded-full ${tier.bar}`} style={{ width: `${Math.max(score, 3)}%` }} />
          </div>
          <dl className="space-y-1.5">
            <div className="flex justify-between gap-3">
              <dt className="flex items-center gap-1 text-slate-400"><Server className="h-3 w-3" /> Network</dt>
              <dd className="truncate text-right" title={rep.isp}>{rep.isp || 'Unknown'}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="flex items-center gap-1 text-slate-400"><Globe className="h-3 w-3" /> Type</dt>
              <dd className="truncate text-right">{rep.usage_type || 'Unknown'}</dd>
            </div>
            {rep.total_reports !== undefined && (
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">Reports</dt>
                <dd>
                  {rep.total_reports.toLocaleString()}
                  {rep.num_distinct_users ? ` from ${rep.num_distinct_users} people` : ''}
                </dd>
              </div>
            )}
          </dl>
          <p className="mt-2.5 border-t border-ink-700 pt-2 text-[10px] text-slate-500">Source: AbuseIPDB</p>
        </div>
      )}
    </div>
  );
};

export default AbuseBadge;
