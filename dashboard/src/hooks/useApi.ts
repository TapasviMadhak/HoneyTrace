import { useCallback, useRef, useState } from 'react';
import { secureFetch } from '../api/client';
import { useVisiblePolling } from './useVisiblePolling';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export interface ApiState<T> {
  data: T | null;
  loading: boolean; // true only until the first response (success or failure)
  refreshing: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * Fetch JSON from the HoneyTrace API, optionally polling while the tab is
 * visible. Keeps the last good data on a failed refresh and exposes a
 * human-readable error instead of silently showing zeros.
 */
export function useApi<T>(path: string, pollMs = 0): ApiState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inflight = useRef(false);

  const load = useCallback(() => {
    if (inflight.current) return;
    inflight.current = true;
    setRefreshing(true);
    secureFetch(`${API_BASE_URL}${path}`, { cache: 'no-store' })
      .then(async (res) => {
        if (res.status === 429) throw new Error('The server is busy. Retrying shortly.');
        if (!res.ok) throw new Error(`Couldn't load data (HTTP ${res.status}).`);
        return res.json();
      })
      .then((json: T) => {
        setData(json);
        setError(null);
      })
      .catch((e: Error) => setError(e.message || "Couldn't reach the sensor."))
      .finally(() => {
        inflight.current = false;
        setLoading(false);
        setRefreshing(false);
      });
  }, [path]);

  useVisiblePolling(load, pollMs > 0 ? pollMs : 24 * 3600 * 1000);

  return { data, loading, refreshing, error, reload: load };
}

export { API_BASE_URL };
