import { useEffect, useSyncExternalStore } from 'react';
import { realMode } from '../services/config';
import { readiness } from '../services/readiness';

export function ServerReadiness() {
  const status = useSyncExternalStore(readiness.subscribe, readiness.getSnapshot);
  useEffect(() => { if (realMode) readiness.startOnce(); }, []);
  if (!realMode || status === 'ready') return null;
  return <div className="server-readiness" role="status" aria-live="polite">
    {status === 'connecting' ? 'Connecting to server…' : <>
      <span>Unable to connect to the server. It may still be starting.</span>
      <button type="button" onClick={readiness.retry}>Retry</button>
    </>}
  </div>;
}

