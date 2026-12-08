import { useEffect, useState } from 'react';
import { Check, KeyRound, Lock } from 'lucide-react';
import { API_KEY_CHANGED_EVENT, getApiKey, hasApiKey, saveApiKey } from '../api/client';

/** Re-renders when the saved operator key changes anywhere in the app. */
export function useHasApiKey(): boolean {
  const [has, setHas] = useState(hasApiKey);
  useEffect(() => {
    const update = () => setHas(hasApiKey());
    window.addEventListener(API_KEY_CHANGED_EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(API_KEY_CHANGED_EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return has;
}

/** Small button + popover for entering / clearing the operator key. */
export function OperatorKeyButton({ className = '' }: { className?: string }) {
  const has = useHasApiKey();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (open) setValue(getApiKey());
  }, [open]);

  const save = () => {
    saveApiKey(value);
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      setOpen(false);
    }, 700);
  };

  return (
    <div className={`relative inline-block ${className}`}>
      <button
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-mono font-bold transition-all ${
          has
            ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/20'
            : 'bg-amber-500/10 border-amber-500/40 text-amber-300 hover:bg-amber-500/20'
        }`}
        title={has ? 'Operator key saved in this browser' : 'Enter operator key to unlock admin features'}
      >
        {has ? <KeyRound className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
        <span>{has ? 'Owner key saved' : 'Owner login'}</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 z-50 w-72 p-3 rounded-xl bg-ink-850 border border-ink-600 shadow-2xl space-y-2">
          <div className="text-[11px] font-mono text-slate-400">
            Site owner only. Paste the HONEYTRACE_API_KEY; it stays in this browser.
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input
              type="password"
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Paste key..."
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-ink-950 border border-ink-600 text-xs font-mono text-slate-200 focus:outline-none focus:border-amber-500/50"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-mono font-bold"
            >
              {saved ? <Check className="w-3.5 h-3.5" /> : 'Save'}
            </button>
          </form>
          {has && (
            <button
              onClick={() => {
                saveApiKey('');
                setOpen(false);
              }}
              className="text-[11px] font-mono text-slate-500 hover:text-rose-400"
            >
              Forget key
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Inline notice for features that need the operator key. */
export function LockedNotice({ message }: { message: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-amber-500/5 border border-amber-500/30 text-xs font-mono text-amber-200">
      <span className="flex items-center gap-2">
        <Lock className="w-3.5 h-3.5 text-amber-400" />
        {message}
      </span>
      <OperatorKeyButton />
    </div>
  );
}
