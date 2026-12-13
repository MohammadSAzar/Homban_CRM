export const ACTIVITY_INTERVAL_MS = 5 * 60 * 1000;

/** No timers: only trusted pointer/key input in a visible, focused document. */
export function createActivityHandler(options: {
  eligible: () => boolean;
  foreground: () => boolean;
  renew: () => Promise<void>;
  now?: () => number;
}) {
  let last = -Infinity;
  let pending = false;
  return (event: Pick<Event, 'isTrusted' | 'type'> & { repeat?: boolean }) => {
    if (!event.isTrusted || !['pointerdown', 'keydown'].includes(event.type) || event.repeat ||
        !options.eligible() || !options.foreground() || pending) return;
    const now = (options.now ?? Date.now)();
    if (now - last < ACTIVITY_INTERVAL_MS) return;
    last = now;
    pending = true;
    void options.renew().finally(() => { pending = false; });
  };
}
