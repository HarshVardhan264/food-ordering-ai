import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../services/config', () => ({ realMode: true, apiOrigin: '' }));
import { ServerReadiness } from './ServerReadiness';

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('shows progress, stops on failure and recovers through the retry button', async () => {
  vi.useFakeTimers();
  const fetchMock = vi.fn().mockRejectedValue(new TypeError('offline'));
  vi.stubGlobal('fetch', fetchMock);
  render(<StrictMode><ServerReadiness /></StrictMode>);
  expect(screen.getByRole('status')).toHaveTextContent('Connecting to server');
  await act(async () => { await vi.advanceTimersByTimeAsync(4500); });
  expect(screen.getByRole('status')).toHaveTextContent('Unable to connect');
  expect(fetchMock).toHaveBeenCalledTimes(3);
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ status: 'ready' }) });
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(screen.getByRole('status')).toHaveTextContent('Connecting to server');
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(4);
});

