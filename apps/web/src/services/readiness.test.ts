import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createReadinessCheck } from './readiness';

const ready = () => ({ ok: true, json: async () => ({ status: 'ready' }) });
beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('startup readiness', () => {
  it('checks the configured backend once, even on repeated startup calls', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ready());
    vi.stubGlobal('fetch', fetchMock);
    const check = createReadinessCheck('https://backend.example');
    check.startOnce(); check.startOnce();
    await vi.advanceTimersByTimeAsync(0);
    expect(check.getSnapshot()).toBe('ready');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://backend.example/api/health/ready');
    check.startOnce();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows connecting while starting, then recovers with bounded backoff', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce(ready());
    vi.stubGlobal('fetch', fetchMock);
    const check = createReadinessCheck();
    check.startOnce();
    await vi.advanceTimersByTimeAsync(1499);
    expect(check.getSnapshot()).toBe('connecting');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(check.getSnapshot()).toBe('ready');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('times out hung requests, stops after three attempts and retries only on demand', async () => {
    const fetchMock = vi.fn().mockImplementation(() => new Promise(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    const check = createReadinessCheck();
    check.startOnce();
    await vi.advanceTimersByTimeAsync(28500);
    expect(check.getSnapshot()).toBe('unavailable');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(60000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    fetchMock.mockResolvedValue(ready());
    check.retry(); check.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(check.getSnapshot()).toBe('ready');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('handles network failures and rejects misleading success responses', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('network')).mockResolvedValueOnce({ ok: true, json: async () => ({ status: 'ok' }) }).mockResolvedValueOnce({ ok: false });
    vi.stubGlobal('fetch', fetchMock);
    const check = createReadinessCheck();
    check.startOnce();
    await vi.advanceTimersByTimeAsync(4500);
    expect(check.getSnapshot()).toBe('unavailable');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

