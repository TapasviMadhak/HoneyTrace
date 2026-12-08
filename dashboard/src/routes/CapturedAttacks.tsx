import { ReactNode, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  KeyRound,
  ListOrdered,
  RefreshCw,
  Terminal,
  User,
  Users,
} from "lucide-react";
import { secureFetch } from "../api/client";
import { API_BASE_URL, useApi } from "../hooks/useApi";
import { explainCommand } from "../lib/explainCommand";
import {
  Badge,
  Button,
  EmptyState,
  ErrorNotice,
  Page,
  PageHeader,
  Panel,
  SearchInput,
  Skeleton,
  SkeletonRows,
  Stat,
  StatGrid,
  Tabs,
  fmtNum,
} from "../components/ui";

interface NamedCount {
  value: string;
  count: number;
}

interface WordlistSummary {
  total_unique_passwords: number;
  total_unique_users: number;
  top_passwords: string[];
  password_counts?: NamedCount[];
  username_counts?: NamedCount[];
  top_pairs?: {
    username: string;
    password: string;
    count: number;
    worked: number;
  }[];
}

interface CommandItem {
  id: string;
  command: string;
  source_ip: string;
}

type Tab = "passwords" | "usernames" | "pairs";

export default function CapturedAttacks() {
  const summary = useApi<WordlistSummary>(
    "/api/v1/telemetry/wordlist/summary",
    60000,
  );
  const cmds = useApi<{ items: CommandItem[] }>(
    "/api/v1/telemetry/commands",
    60000,
  );
  const [tab, setTab] = useState<Tab>("passwords");

  const s = summary.data;
  const topCommands = useMemo(() => {
    const counts = new Map<string, { n: number; ips: Set<string> }>();
    for (const c of cmds.data?.items || []) {
      const key = c.command.trim();
      if (!key) continue;
      const e = counts.get(key) || { n: 0, ips: new Set<string>() };
      e.n++;
      e.ips.add(c.source_ip);
      counts.set(key, e);
    }
    return [...counts.entries()]
      .map(([command, e]) => ({ command, count: e.n, ips: e.ips.size }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
  }, [cmds.data]);

  const totalCommands = cmds.data?.items?.length;
  const topPassword = s?.password_counts?.[0]?.value || s?.top_passwords?.[0];

  return (
    <Page>
      <PageHeader
        eyebrow="Passwords & commands"
        icon={<KeyRound className="h-3.5 w-3.5" />}
        title="What bots try, and what they do once inside"
        description="Every login attempt reveals the username and password a bot guessed. Together they form a live list of the passwords attackers are spraying across the internet right now. If yours is on it, change it."
        actions={
          <>
            <a
              href={`${API_BASE_URL}/api/v1/telemetry/wordlist/download`}
              download="honeytrace-attacker-passwords.txt"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-b from-honey-300 to-honey-500 px-3.5 py-2 text-sm font-semibold text-ink-950 shadow-[0_6px_20px_-6px_rgba(246,180,64,0.55)] hover:from-honey-200 hover:to-honey-400"
            >
              <Download className="h-4 w-4" />
              Download password list
            </a>
            <Button
              onClick={() => {
                summary.reload();
                cmds.reload();
              }}
              disabled={summary.refreshing || cmds.refreshing}
              title="Refresh"
            >
              <RefreshCw
                className={`h-4 w-4 ${summary.refreshing || cmds.refreshing ? "animate-spin" : ""}`}
              />
            </Button>
          </>
        }
      />

      {summary.error && (
        <ErrorNotice onRetry={summary.reload}>{summary.error}</ErrorNotice>
      )}

      <StatGrid>
        <Stat
          label="Different passwords"
          value={fmtNum(s?.total_unique_passwords)}
          tone="cyan"
          icon={<KeyRound className="h-4 w-4" />}
          loading={summary.loading}
        />
        <Stat
          label="Different usernames"
          value={fmtNum(s?.total_unique_users)}
          icon={<Users className="h-4 w-4" />}
          loading={summary.loading}
        />
        <Stat
          label="Most guessed password"
          value={
            <span className="block truncate text-xl">{topPassword || "—"}</span>
          }
          tone="amber"
          loading={summary.loading}
        />
        <Stat
          label="Commands typed"
          value={fmtNum(totalCommands)}
          tone="green"
          icon={<Terminal className="h-4 w-4" />}
          loading={cmds.loading}
        />
      </StatGrid>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Panel
            title="Top guesses"
            subtitle="Counted across every login attempt"
            bodyClassName="p-3 sm:p-4"
          >
            <Tabs<Tab>
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "passwords", label: "Passwords" },
                { id: "usernames", label: "Usernames" },
                { id: "pairs", label: "Pairs" },
              ]}
            />
            <div className="mt-4">
              {summary.loading ? (
                <SkeletonRows rows={8} />
              ) : tab === "pairs" ? (
                <PairList pairs={s?.top_pairs || []} />
              ) : (
                <BarList
                  items={
                    (tab === "passwords"
                      ? s?.password_counts
                      : s?.username_counts) || []
                  }
                  icon={
                    tab === "passwords" ? (
                      <KeyRound className="h-3.5 w-3.5" />
                    ) : (
                      <User className="h-3.5 w-3.5" />
                    )
                  }
                />
              )}
            </div>
          </Panel>
          <FullWordlist total={s?.total_unique_passwords} />
        </div>

        <Panel
          title="Most common commands after a break-in"
          subtitle="With a plain-English note on what each one is for"
          bodyClassName="p-0"
        >
          {cmds.loading ? (
            <div className="p-4">
              <SkeletonRows rows={8} />
            </div>
          ) : topCommands.length === 0 ? (
            <EmptyState
              title="No commands yet"
              icon={<Terminal className="h-5 w-5" />}
            >
              Commands show up here once an attacker gets in and starts typing.
            </EmptyState>
          ) : (
            <ol className="divide-y divide-ink-700/60">
              {topCommands.map((c, i) => {
                const note = explainCommand(c.command);
                return (
                  <li key={c.command} className="flex gap-3 px-4 py-2.5">
                    <span className="w-5 shrink-0 pt-0.5 text-right font-mono text-xs text-slate-600">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <code
                        className="block truncate font-mono text-[13px] text-emerald-300"
                        title={c.command}
                      >
                        {c.command}
                      </code>
                      {note && (
                        <p className="mt-0.5 truncate text-xs text-slate-400">
                          {note}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-sm text-slate-200">
                        {fmtNum(c.count)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {c.ips} IP{c.ips === 1 ? "" : "s"}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>
      </div>
    </Page>
  );
}

function BarList({ items, icon }: { items: NamedCount[]; icon: ReactNode }) {
  if (!items.length) return <EmptyState title="Nothing captured yet" />;
  const max = items[0].count || 1;
  return (
    <ol className="space-y-0.5">
      {items.slice(0, 10).map((it, i) => (
        <li
          key={it.value}
          className="grid grid-cols-[1.25rem_1rem_1fr_auto] items-center gap-x-2.5 rounded-lg px-2 py-1.5 hover:bg-ink-800/60"
        >
          <span className="text-right font-mono text-xs text-slate-500">
            {i + 1}
          </span>
          <span className="text-slate-500">{icon}</span>
          <span className="min-w-0">
            <span className="block truncate font-mono text-sm text-slate-100">
              {it.value}
            </span>
            <span className="mt-1 block h-1 overflow-hidden rounded-full bg-ink-700">
              <span
                className="block h-full rounded-full bg-cyan-400/70"
                style={{ width: `${(it.count / max) * 100}%` }}
              />
            </span>
          </span>
          <span className="font-mono text-xs text-slate-400">
            {fmtNum(it.count)}
          </span>
        </li>
      ))}
    </ol>
  );
}

function PairList({
  pairs,
}: {
  pairs: {
    username: string;
    password: string;
    count: number;
    worked: number;
  }[];
}) {
  if (!pairs.length) return <EmptyState title="Nothing captured yet" />;
  return (
    <ol className="space-y-1.5">
      {pairs.slice(0, 10).map((p, i) => (
        <li
          key={`${p.username}\u0000${p.password}`}
          className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-ink-800/60"
        >
          <span className="w-5 text-right font-mono text-xs text-slate-500">
            {i + 1}
          </span>
          <span className="min-w-0 flex-1 truncate font-mono text-sm">
            <span className="text-emerald-300">{p.username}</span>
            <span className="text-slate-600"> / </span>
            <span className="text-amber-200">{p.password || "(empty)"}</span>
          </span>
          {p.worked > 0 && <Badge tone="red">got in</Badge>}
          <span className="font-mono text-xs text-slate-400">
            {fmtNum(p.count)}
          </span>
        </li>
      ))}
    </ol>
  );
}

function FullWordlist({ total }: { total?: number }) {
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState<string[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [copied, setCopied] = useState(false);

  const load = () => {
    setOpen(true);
    if (words) return;
    secureFetch(`${API_BASE_URL}/api/v1/telemetry/wordlist/download`)
      .then((r) => {
        if (!r.ok)
          throw new Error(`Couldn't load the list (HTTP ${r.status}).`);
        return r.text();
      })
      .then((t) =>
        setWords(
          t
            .split("\n")
            .map((l) => l.trim())
            .filter(Boolean),
        ),
      )
      .catch((e: Error) => setErr(e.message));
  };

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (words || []).filter((w) => !s || w.toLowerCase().includes(s));
  }, [words, q]);

  return (
    <Panel
      title="Is my password on the list?"
      icon={<ListOrdered className="h-4 w-4 text-cyan-300" />}
      subtitle={`Every distinct password attackers have tried here${total ? ` (${fmtNum(total)})` : ""}`}
      action={
        open && words ? (
          <Button
            variant="ghost"
            onClick={() => {
              navigator.clipboard.writeText(words.join("\n"));
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? (
              <Check className="h-4 w-4 text-emerald-300" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">
              {copied ? "Copied" : "Copy all"}
            </span>
          </Button>
        ) : undefined
      }
    >
      {!open ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-slate-400">
            Search the full list to see whether a password you use has already
            been tried by bots. The search happens in your browser; nothing you
            type is sent anywhere.
          </p>
          <Button onClick={load}>Open the list</Button>
        </div>
      ) : err ? (
        <ErrorNotice>{err}</ErrorNotice>
      ) : !words ? (
        <Skeleton className="h-40 w-full rounded-xl" />
      ) : (
        <div className="space-y-3">
          <SearchInput
            value={q}
            onChange={setQ}
            placeholder="Type a password to check…"
          />
          {q && (
            <p
              className={`text-sm ${filtered.some((w) => w === q.trim()) ? "text-rose-300" : "text-emerald-300"}`}
            >
              {filtered.some((w) => w === q.trim())
                ? "Bots have tried this exact password here. Don’t use it."
                : "Not tried here yet. That doesn’t make it safe, but it isn’t on this list."}
            </p>
          )}
          <div className="flex max-h-72 flex-wrap gap-1.5 overflow-y-auto">
            {filtered.slice(0, 600).map((w) => (
              <code
                key={w}
                className="rounded-md border border-ink-700 bg-ink-950/60 px-2 py-1 font-mono text-xs text-slate-300"
              >
                {w}
              </code>
            ))}
            {filtered.length > 600 && (
              <span className="px-2 py-1 text-xs text-slate-500">
                +{fmtNum(filtered.length - 600)} more
              </span>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}
