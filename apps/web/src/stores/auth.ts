import { create } from 'zustand';
import type { AuthUser } from '@twiggy/shared';

type AuthState={session:number;token:string|null;user:AuthUser|null;setSession:(token:string,user:AuthUser)=>void;clear:()=>void};
// Deliberately memory-only until a secure refresh/session flow is implemented.
export const useAuth=create<AuthState>(set=>({session:0,token:null,user:null,setSession:(token,user)=>set(state=>({session:state.session+1,token,user})),clear:()=>set(state=>({session:state.session+1,token:null,user:null}))}));
