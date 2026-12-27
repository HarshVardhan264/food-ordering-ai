export const realMode = import.meta.env.VITE_API_MODE === 'real';
export const apiOrigin = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/$/, '');
