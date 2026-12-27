import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { CheckoutPage, GeniePage } from './pages';

function wrap(node: React.ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}><MemoryRouter>{node}</MemoryRouter></QueryClientProvider>);
}
describe('Phase 2 unconnected states', () => {
  it('does not offer real order placement from the cart', async () => {
    wrap(<CheckoutPage />);
    expect(await screen.findByRole('button', { name: 'Place order unavailable' })).toBeDisabled();
    expect(screen.getByText(/binding checkout has not been created/)).toBeInTheDocument();
    expect(screen.getByRole('button', {name:'Approve preview unavailable'})).toBeDisabled();
  });
  it('lets a user draft a prompt but cannot send to an unconnected Genie', async () => {
    const user = userEvent.setup();
    wrap(<GeniePage />);
    await user.click(screen.getByRole('button', { name: /Spicy under/ }));
    expect(screen.getByRole('textbox', { name: 'Message Genie' })).toHaveValue('Spicy under ₹300');
    expect(screen.getByRole('button', { name: /Send message/ })).toBeDisabled();
  });
});
