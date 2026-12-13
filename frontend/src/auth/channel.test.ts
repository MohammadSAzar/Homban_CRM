import { afterEach, expect, it, vi } from 'vitest';
import { sessionChannel } from './channel';

afterEach(() => vi.unstubAllGlobals());

it('broadcasts only signals and accepts no identity payloads', () => {
  const fake = { onmessage: null as null | ((event: { data: unknown }) => void), postMessage: vi.fn(), close: vi.fn() };
  vi.stubGlobal('BroadcastChannel', class { constructor() { return fake; } });
  const receive = vi.fn();
  const channel = sessionChannel(receive);
  channel.publish('signed-out');
  expect(fake.postMessage).toHaveBeenCalledWith('signed-out');
  fake.onmessage?.({ data: { user: 'invented' } });
  expect(receive).not.toHaveBeenCalled();
  fake.onmessage?.({ data: 'signed-out' });
  expect(receive).toHaveBeenCalledWith('signed-out');
  channel.close();
  expect(fake.close).toHaveBeenCalled();
});

it('degrades without storage when BroadcastChannel is unavailable', () => {
  vi.stubGlobal('BroadcastChannel', undefined);
  const channel = sessionChannel(vi.fn());
  expect(() => channel.publish('signed-out')).not.toThrow();
  channel.close();
});
