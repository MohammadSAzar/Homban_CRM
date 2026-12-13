import { describe, expect, it, vi } from 'vitest';
import { ACTIVITY_INTERVAL_MS, createActivityHandler } from './activity';
import { deferred } from './testHelpers';

describe('foreground renewal', () => {
  it('ignores synthetic/background/repeated input and visibility/polling events', () => {
    const renew = vi.fn().mockResolvedValue(undefined);
    let foreground = false;
    let eligible = true;
    const handler = createActivityHandler({ eligible: () => eligible, foreground: () => foreground, renew });
    handler({ isTrusted: true, type: 'pointerdown' });
    foreground = true;
    handler({ isTrusted: false, type: 'pointerdown' });
    handler({ isTrusted: true, type: 'keydown', repeat: true });
    handler({ isTrusted: true, type: 'visibilitychange' });
    eligible = false;
    handler({ isTrusted: true, type: 'keydown' });
    expect(renew).not.toHaveBeenCalled();
  });

  it('throttles trusted interaction without scheduling background renewal', async () => {
    let time = 0;
    const first = deferred<void>();
    const renew = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(undefined);
    const handler = createActivityHandler({ eligible: () => true, foreground: () => true, renew, now: () => time });
    handler({ isTrusted: true, type: 'pointerdown' });
    handler({ isTrusted: true, type: 'keydown' });
    expect(renew).toHaveBeenCalledTimes(1);
    first.resolve();
    await first.promise;
    time = ACTIVITY_INTERVAL_MS - 1;
    handler({ isTrusted: true, type: 'keydown' });
    expect(renew).toHaveBeenCalledTimes(1);
    time = ACTIVITY_INTERVAL_MS;
    // Time alone cannot trigger a request; another real interaction is required.
    expect(renew).toHaveBeenCalledTimes(1);
    handler({ isTrusted: true, type: 'keydown' });
    expect(renew).toHaveBeenCalledTimes(2);
  });
});
