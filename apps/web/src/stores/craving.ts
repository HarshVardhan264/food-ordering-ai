import { create } from 'zustand';

// A single in-memory handoff. Never put food preferences in URLs or browser storage.
export const useCraving = create<{ draft:string | null; setDraft:(draft:string | null)=>void }>(set => ({
  draft: null, setDraft: draft => set({ draft })
}));
