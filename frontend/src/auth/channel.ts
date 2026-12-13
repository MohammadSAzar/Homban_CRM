import type { AuthSignal } from './store';

/** Only non-sensitive invalidation signals; never transmit identity or CSRF. */
export function sessionChannel(receive: (signal: AuthSignal) => void) {
  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') channel = new BroadcastChannel('homban-session-v1');
  } catch { /* Foreground/pageshow checks provide the compatibility fallback. */ }
  if (channel) channel.onmessage = event => {
    if (event.data === 'signed-out' || event.data === 'session-changed') receive(event.data);
  };
  return {
    publish(signal: AuthSignal) { try { channel?.postMessage(signal); } catch { /* Next foreground check revalidates. */ } },
    close() { channel?.close(); },
  };
}
