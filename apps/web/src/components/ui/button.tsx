import * as React from 'react';
import { cn } from '@/lib/utils';

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost'; size?: 'default' | 'sm' };
export const Button = React.forwardRef<HTMLButtonElement, Props>(function Button({ className, variant = 'primary', size = 'default', type = 'button', ...props }, ref) {
  return <button ref={ref} type={type} className={cn('inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandOrange focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45', variant === 'primary' && 'bg-brandOrange text-white hover:bg-[#ad2808]', variant === 'secondary' && 'border border-[#dedde8] bg-white text-ink hover:bg-[#ffede4]', variant === 'ghost' && 'text-ink hover:bg-[#f0efe9]', size === 'default' ? 'min-h-11 px-5 text-sm' : 'min-h-9 px-3 text-xs', className)} {...props} />;
});
