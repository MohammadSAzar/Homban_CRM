import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createAuthApi } from './api';
import { AuthStore, type AuthSignal } from './store';
import { createActivityHandler } from './activity';
import { sessionChannel } from './channel';

const Context = createContext<AuthStore | null>(null);

export function AuthProvider({ children, store: supplied }: { children: ReactNode; store?: AuthStore }) {
  const publish = useRef<(signal: AuthSignal) => void>(() => {});
  const [store] = useState(() => supplied ?? new AuthStore(createAuthApi(), signal => publish.current(signal)));
  useEffect(() => {
    const channel = sessionChannel(store.receive);
    publish.current = channel.publish;
    void store.check();
    const recheck = () => {
      const state = store.getSnapshot();
      if (document.visibilityState === 'visible' && state.status !== 'anonymous' && !state.logoutFailed) void store.check('foreground');
    };
    const activity = createActivityHandler({
      eligible: () => store.getSnapshot().status === 'authenticated',
      foreground: () => document.visibilityState === 'visible' && document.hasFocus(),
      renew: store.activity,
    });
    document.addEventListener('pointerdown', activity, { passive: true });
    document.addEventListener('keydown', activity);
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('focus', recheck);
    window.addEventListener('pageshow', recheck);
    return () => {
      channel.close();
      publish.current = () => {};
      document.removeEventListener('pointerdown', activity);
      document.removeEventListener('keydown', activity);
      document.removeEventListener('visibilitychange', recheck);
      window.removeEventListener('focus', recheck);
      window.removeEventListener('pageshow', recheck);
    };
  }, [store]);
  return <Context.Provider value={store}>{children}</Context.Provider>;
}

export function useAuth() {
  const store = useContext(Context);
  if (!store) throw new Error('AuthProvider is required');
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return { ...state, store };
}
