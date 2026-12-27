import { create } from 'zustand';

type UIState = { city: string; setCity: (city: string) => void; mobileCartOpen: boolean; setMobileCartOpen: (value: boolean) => void };
export const useUI = create<UIState>(set => ({ city: 'Bengaluru', setCity: city => set({ city }), mobileCartOpen: false, setMobileCartOpen: mobileCartOpen => set({ mobileCartOpen }) }));
