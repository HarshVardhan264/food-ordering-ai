import { Fragment, useId, useState, type ReactNode } from 'react';

export type Phase = 'working' | 'done' | 'failed' | 'interrupted';
export type ToolEvent = { tool: string; status: string };
const progress: Record<string, string> = {
  search_restaurants: 'Searching restaurants', get_menu: 'Checking menus',
  view_cart: 'Checking your cart', add_to_cart: 'Adding to your cart',
  update_cart: 'Updating your cart', remove_from_cart: 'Updating your cart',
  preview_order: 'Preparing your preview', tighten_order_constraints: 'Checking restrictions',
  track_order: 'Checking your order',
};

export function ToolActivity({events, phase}: {events: ToolEvent[]; phase: Phase}) {
  const id = useId();
  // A user's expansion applies only to the current phase. Completion starts collapsed.
  const [override, setOverride] = useState<{phase: Phase; open: boolean}>();
  const open = override?.phase === phase ? override.open : phase !== 'done';
  const latest = events.at(-1);
  if (!latest) return null;
  const calls = events.filter(event => event.status === 'started').length;
  const failures = events.filter(event => event.status === 'error').length;
  const label = phase === 'working' ? progress[latest.tool] ?? 'Tool activity' : 'Tool activity';
  return <section className="chat-activity" aria-label="Tool activity">
    <button aria-controls={id} aria-expanded={open} onClick={() => setOverride({phase, open: !open})}>
      <span>{open ? label : 'View activity'}</span>
      <small>{calls} {calls === 1 ? 'call' : 'calls'}{failures > 0 && <b> · {failures} {failures === 1 ? 'error' : 'errors'}</b>}</small>
      <span aria-hidden="true">{open ? '▴' : '▾'}</span>
    </button>
    <ol id={id} hidden={!open} tabIndex={open ? 0 : -1} aria-label="Tool call trace" ref={node => { if (node && open && phase === 'working') node.scrollTop = node.scrollHeight; }}>
      {events.map((event, index) => <li key={index} data-status={event.status}>{event.tool} · {event.status}</li>)}
    </ol>
  </section>;
}

// Only React text nodes and these fixed elements are produced, including for raw HTML.
function inline(text: string, pending: boolean): ReactNode[] {
  const parts = text.split('**');
  return parts.map((part, index) => {
    const value = pending && index === parts.length - 1 ? part.replace(/\*$/, '') : part;
    const content = value.split(/(₹\s*\d[\d,]*(?:\.\d+)?)/g).map((piece, i) =>
      i % 2 ? <strong key={i}>{piece}</strong> : piece);
    if (index % 2 && index < parts.length - 1) return <strong key={index}>{content}</strong>;
    return <Fragment key={index}>{index % 2 && !pending ? '**' : ''}{content}</Fragment>;
  });
}

export function ReplyText({text, pending = false}: {text: string; pending?: boolean}) {
  const blocks: ReactNode[] = [];
  let group: string[] = [], kind = '', start = 1;
  function flush() {
    if (!group.length) return;
    const key = blocks.length;
    if (kind === 'p') blocks.push(<p key={key}>{inline(group.join('\n'),pending)}</p>);
    else {
      const items = group.map((line, i) => <li key={i}>{inline(line,pending)}</li>);
      blocks.push(kind === 'ol' ? <ol key={key} start={start}>{items}</ol> : <ul key={key}>{items}</ul>);
    }
    group = [];
  }
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) { flush(); continue; }
    if (pending && /^\s*(?:\d+[.)]|[-*])\s*$/.test(line) && text.endsWith(line)) continue;
    const item = /^\s*(?:(\d+)[.)]|([-*]))\s+(.+)$/.exec(line);
    const next = !item ? 'p' : item[1] ? 'ol' : 'ul';
    if (next !== kind) flush();
    if (!group.length) start = Number(item?.[1] ?? 1);
    kind = next; group.push(item?.[3] ?? line);
  }
  flush();
  return <div className="reply-text">{blocks}</div>;
}
