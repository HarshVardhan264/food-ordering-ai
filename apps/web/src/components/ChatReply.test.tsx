import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ReplyText, ToolActivity, type ToolEvent } from './ChatReply';

afterEach(cleanup);

describe('Genie reply', () => {
  it('renders partial emphasis, lists, paragraphs, literal HTML and prices', () => {
    const r=render(<ReplyText text={'**Dinner*'} pending/>);
    expect(r.container.textContent).toBe('Dinner');
    r.rerender(<ReplyText text={'**Dinner**\nfor two\n\n1. Dal ₹120\n2. Rice\n\n- <script>example</script>'}/>);
    expect(r.container.querySelector('strong')?.textContent).toBe('Dinner');
    expect(r.container.querySelector('p')?.textContent).toBe('Dinner\nfor two');
    expect(r.container.querySelectorAll('ol li')).toHaveLength(2);
    expect(r.container.querySelector('li strong')?.textContent).toBe('₹120');
    expect(r.container.querySelector('ul li')?.textContent).toBe('<script>example</script>');
    expect(r.container.querySelector('script')).toBeNull();
  });
  it('preserves interleaved events and errors across terminal states', () => {
    const events:ToolEvent[]=['started','started','error','completed'].map(status=>({tool:'get_menu',status}));
    const r=render(<ToolActivity events={events} phase="working"/>);
    expect(screen.getByRole('button')).toHaveAccessibleName(/Checking menus.*2 calls.*1 error/);
    for(const phase of ['interrupted','failed','done'] as const){
      r.rerender(<ToolActivity events={events} phase={phase}/>);
      expect(screen.getByRole('button')).toHaveAttribute('aria-expanded',String(phase!=='done'));
    }
    fireEvent.click(screen.getByRole('button',{name:/View activity.*1 error/}));
    expect(screen.getByRole('list',{name:'Tool call trace'})).toHaveAttribute('tabindex','0');
    expect(screen.getAllByRole('listitem').map(li=>li.textContent)).toEqual(events.map(e=>e.tool+' · '+e.status));
  });
});
