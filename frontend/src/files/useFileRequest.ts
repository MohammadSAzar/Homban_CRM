import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import type { AuthState } from '../auth/store';
import { FilesError } from './api';

type Result<K, T> = { key: K; revision: number; session: AuthState } &
  ({ kind: 'ready'; data: T } | { kind: 'error'; status: number });

// Only the active list or detail owns its response. The parent retains just the list query.
export function useFileRequest<K, T>(key: K, load: (key: K, signal: AbortSignal) => Promise<T>) {
  const { store } = useAuth();
  const session = store.getSnapshot();
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result<K, T> | null>(null);
  useEffect(() => {
    if (session.status !== 'authenticated' || !session.user) return;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && store.getSnapshot() === session;
    const unsubscribe = store.subscribe(() => { if (!current()) controller.abort(); });
    // Let StrictMode discard its first mount before starting a network request.
    queueMicrotask(() => {
      if (!current()) return;
      void load(key, controller.signal).then(data => {
        if (current()) setResult({ kind: 'ready', key, revision, session, data });
      }).catch(error => {
        if (!current()) return;
        const code = error instanceof FilesError ? error.status : 0;
        setResult({ kind: 'error', key, revision, session, status: code });
        if (code === 401) void store.checkAfterUnauthorized();
      });
    });
    return () => { controller.abort(); unsubscribe(); };
  }, [key, load, revision, store, session]);

  const visible = result && result.session === session && result.key === key && result.revision === revision ? result : null;
  return { visible, retry: () => setRevision(previous => previous + 1) };
}
