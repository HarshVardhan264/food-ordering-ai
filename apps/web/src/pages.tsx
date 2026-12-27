import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Clock3, Leaf, Search, ShieldCheck, Star, Check, ChevronRight, CircleHelp, Sparkles, Utensils } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { MenuItem } from '@twiggy/shared';
import { Button } from '@/components/ui/button';
import { CartPanel } from '@/components/CartPanel';
import { catalogue } from '@/services/catalogue';
import { money } from '@/lib/utils';
import { useCraving } from '@/stores/craving';
import { useUI } from '@/stores/ui';
import { useAuth } from '@/stores/auth';
import { realMode } from '@/services/config';
import { api } from '@/services/api';
import { ConnectedCheckout } from '@/ConnectedCheckout';
export { GeniePage } from '@/ConnectedGenie';
import { DishPhoto } from './components/DishPhoto';
import { DishArt } from './components/DishArt';
import { Mark } from './components/GenieDemo';
import skillet from './assets/chilli-garlic.webp';
import { ConnectedOrders, TrackingDemo } from '@/ConnectedOrders';

const cityNames = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
export { DiscoveryPage } from './Discovery';

function AddButton({ dish }: {dish:MenuItem}) {
  const qc=useQueryClient(); const mutation=useMutation({mutationFn:()=>catalogue.add({dishId:dish.dishId,quantity:1}),onSuccess:()=>qc.invalidateQueries({queryKey:['cart']})});
  return <div className="text-right"><Button variant="secondary" size="sm" disabled={mutation.isPending} onClick={()=>mutation.mutate()} aria-label={`Add ${dish.name} to ${realMode?'cart':'demo cart'}`}>ADD <span className="text-brandOrange">+</span></Button>{mutation.isError&&<p className="mt-2 max-w-48 text-left text-[11px] leading-4 text-red-700" role="alert">{mutation.error.message}</p>}</div>;
}
export function MenuPage() {
  const {id=''}=useParams(); const [query,setQuery]=useState(''); const [veg,setVeg]=useState(false);
  const menu=useQuery({queryKey:['menu',id],queryFn:()=>catalogue.menu(id)});
  const [params]=useSearchParams();const focusDish=params.get('dish');
  const focused=useRef('');
  useEffect(()=>{if(focusDish){setQuery('');setVeg(false);}},[focusDish,id]);
  useEffect(()=>{const key=id+'/'+focusDish;if(!menu.data||!focusDish||query||veg||focused.current===key)return;const frame=requestAnimationFrame(()=>{const element=document.getElementById('dish-'+focusDish);if(element){element.focus();focused.current=key;}});return()=>cancelAnimationFrame(frame);},[menu.data,focusDish,query,veg,id]);
  if(menu.isLoading) return <main className="page-wrap">Loading menu…</main>;
  if(menu.isError||!menu.data) return <div className="page-wrap"><p>Restaurant not found.</p><Link className="mt-4 inline-block font-bold text-brandOrange" to="/">Back to explore</Link></div>;
  const restaurant=menu.data.restaurant; const items=menu.data.items.filter(d=>(!veg||d.vegType==='veg')&&d.name.toLowerCase().includes(query.toLowerCase()));
  return <div className="page-wrap"><Link to="/" className="inline-flex items-center gap-2 text-xs font-bold text-[#7e8074]"><ArrowLeft size={15}/> All restaurants</Link><div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]"><div><div className="flex flex-col gap-5 rounded-[24px] border border-[#e8e8e0] bg-white p-5 sm:flex-row sm:items-center"><div className="w-full shrink-0 sm:w-48"><div className="cover"><DishArt cuisine={restaurant.cuisine} restaurantId={restaurant.restaurantId}/></div></div><div className="flex-1"><p className="eyebrow">{restaurant.city} · {restaurant.restaurantId}</p><h1 className="mt-2 text-3xl font-extrabold">{restaurant.name}</h1><p className="mt-2 text-sm text-[#85877b]">{restaurant.cuisine}</p><div className="mt-4 flex flex-wrap gap-3 text-xs font-bold"><span className="rounded-lg bg-[#eff5ed] px-2.5 py-1.5 text-[#477255]"><Star size={12} fill="currentColor" className="mr-1 inline"/>{restaurant.rating.toFixed(1)} rating</span><span className="rounded-lg bg-[#fff3ed] px-2.5 py-1.5 text-[#787a6e]">{restaurant.isOpen?'Open in simulation':'Closed'}</span></div></div></div><div className="mt-8 flex flex-wrap items-end justify-between gap-4"><div><p className="eyebrow">DISHES</p><h2 className="mt-2 text-2xl font-extrabold">On the menu<span className="text-brandOrange">.</span></h2></div><span className="text-xs text-[#929488]">{items.length} items</span></div><div className="mt-5 flex gap-2"><label className="relative flex-1"><Search size={15} className="absolute left-4 top-3.5 text-[#9da093]"/><span className="sr-only">Search menu</span><input placeholder="Search this menu" value={query} onChange={e=>setQuery(e.target.value)} className="h-11 w-full rounded-xl border border-[#e5e5dc] bg-white pl-10 pr-4 text-sm"/></label><button onClick={()=>setVeg(x=>!x)} aria-pressed={veg} className={`rounded-xl border px-4 text-xs font-bold ${veg?'border-[#a2c6a5] bg-[#edf7ed] text-[#4f805a]':'border-[#e5e5dc] bg-white text-[#75776b]'}`}><Leaf size={14} className="mr-1.5 inline"/> Veg</button></div><div className="mt-4 rounded-[22px] border border-[#e9e8e0] bg-white px-5">{items.length===0?<p className="py-10 text-center text-sm text-[#86887c]">No matching dishes.</p>:items.map(d=><article key={d.dishId} id={'dish-'+d.dishId} tabIndex={-1} className={'menu-line'+(focusDish===d.dishId?' menu-line-selected':'')}><DishPhoto name={d.name}/><div className="min-w-0"><div className="flex items-center gap-2"><span className={`diet-icon ${d.vegType==='veg'?'veg':'nonveg'}`} aria-label={d.vegType}/><h3 className="text-[15px] font-extrabold">{d.name}</h3></div><p className="mt-2 text-sm font-bold">{money(d.pricePaise)}</p><p className="mt-2 text-xs text-[#85877b]"><Clock3 size={12} className="mr-1 inline"/>{d.prepMinutes} min prep <span className="px-1">·</span> Spice {d.spiceLevel}/5 {d.jainFriendly&&<><span className="px-1">·</span> Jain-friendly</>}</p><p className="mt-2 text-xs leading-5 text-[#9b9d90]">Declared allergens: {d.allergens.length?d.allergens.join(', '):'none listed'} · {d.dishId}</p></div>{restaurant.isOpen?<AddButton dish={d}/>:<span className="rounded-lg bg-[#f8f4f0] px-3 py-2 text-xs text-[#a27063]">Closed</span>}</article>)}</div><p className="mt-4 text-xs leading-5 text-[#8c8e82]">Images are illustrative. Listed allergens do not rule out cross-contact. {realMode?'The backend checks dietary restrictions before accepting cart changes.':'This demo cart does not enforce dietary restrictions.'}</p></div><aside className="h-fit lg:sticky lg:top-28"><CartPanel compact/></aside></div></div>;
}

export function CartPage() {
  const token=useAuth(s=>s.token);
  const {data:resolved}=useQuery({queryKey:['cart'],queryFn:catalogue.cart,enabled:!realMode||!!token});
  if(realMode&&!token)return <div className="page-wrap"><h1>Your cart</h1><Link className="font-bold text-brandOrange" to="/login">Sign in to see your cart →</Link></div>;
  return <div className="page-wrap"><Link to="/" className="inline-flex items-center gap-2 text-xs font-bold text-[#7e8074]"><ArrowLeft size={15}/> Back to explore</Link><div className="mt-7"><p className="eyebrow">ONE LAST LOOK</p><h1 className="mt-2 text-[36px] font-extrabold">Your cart<span className="text-brandOrange">.</span></h1><p className="mt-2 text-sm text-[#85877b]">Check your dishes and quantities before checkout.</p></div><div className="mt-7 grid items-start gap-5 lg:grid-cols-[1fr_360px]"><CartPanel/><section className="rounded-[24px] border border-[#e7e6ee] bg-white p-6"><p className="eyebrow">ORDER SUMMARY</p><h2 className="mt-2 text-xl font-extrabold">The details</h2><div className="mt-6 space-y-3 border-b border-[#efefe9] pb-5 text-sm"><div className="flex justify-between text-[#77796e]"><span>Items</span><span>{money(resolved?.totalPaise??0)}</span></div><div className="flex justify-between text-[#77796e]"><span>Simulated fees</span><span>₹0</span></div></div><div className="mt-5 flex justify-between font-extrabold"><span>Total</span><span>{money(resolved?.totalPaise??0)}</span></div><p className="mt-4 text-xs leading-5 text-[#888a7e]">{realMode?'Review delivery details and dietary checks before you approve.':'This demo shows the cart and checkout layout. Delivery estimates and dietary checks are offline.'}</p><Link to="/checkout" className="mt-5 flex min-h-11 items-center justify-center rounded-xl bg-ink text-sm font-bold text-white">{realMode?'Review checkout':'Preview checkout'}</Link><div className="mt-4 flex items-start gap-2 text-xs leading-5 text-[#85877b]"><ShieldCheck size={16} className="shrink-0 text-[#5d8b67]"/> {realMode?'Simulated orders only. No payment or delivery.':'No real orders or payments in this frontend preview.'}</div></section></div></div>;
}

export function CheckoutPage() {
  if(realMode)return <ConnectedCheckout/>;
  return <PreviewCheckout/>;
}
function PreviewCheckout() {
  const {data:cart}=useQuery({queryKey:['cart'],queryFn:catalogue.cart});
  return <div className="page-wrap"><Link to="/cart" className="inline-flex items-center gap-2 text-xs font-bold text-[#7e8074]"><ArrowLeft size={15}/> Back to cart</Link><div className="mt-7"><p className="eyebrow">REVIEW BEFORE YOU ORDER</p><h1 className="mt-2 text-4xl font-extrabold">A final look<span className="text-brandOrange">.</span></h1><p className="mt-2 text-sm text-[#85877b]">Demo only. A binding checkout has not been created.</p></div><div className="mt-7 grid items-start gap-5 lg:grid-cols-[1fr_360px]"><section className="space-y-4 rounded-[24px] border border-[#e7e6ee] bg-white p-6"><h2 className="text-xl font-extrabold">Your demo items</h2>{!cart?.items.length?<p className="text-sm text-[#898b7e]">Your cart is empty. <Link className="font-bold text-brandOrange" to="/">Explore restaurants</Link></p>:<ul className="divide-y divide-[#f0f0e9]">{cart.items.map(item=><li className="order-item" key={item.dishId}><DishPhoto name={item.name}/><span>{item.quantity} × {item.name}</span><strong>{money(item.lineTotalPaise)}</strong></li>)}</ul>}<div className="rounded-xl bg-[#fff7f1] p-4 text-xs leading-5 text-[#797c70]">Delivery estimates and dietary checks are offline in demo mode.</div></section><section className="rounded-[24px] border border-[#e7e6ee] bg-white p-6"><p className="eyebrow">APPROVAL</p><h2 className="mt-2 text-xl font-extrabold">Review & confirm</h2><div className="mt-5 flex justify-between border-t border-[#f0f0e9] pt-4 text-sm font-bold"><span>Demo total</span><span>{money(cart?.totalPaise??0)}</span></div><p className="mt-4 text-xs leading-5 text-[#898b7e]">A fresh server preview and your explicit approval are required. Orders above ₹2,000 also require a separate approval.</p><Button className="mt-5 w-full" disabled>Approve preview unavailable</Button><Button className="mt-2 w-full" variant="secondary" disabled>Place order unavailable</Button></section></div></div>;
}

export { OnboardingPage } from './Onboarding';

export function OrdersPage(){return <ConnectedOrders/>;}
export function TrackingPreviewPage(){return <div className="page-wrap order-page"><Link to="/orders">← Back to orders</Link><h1>Order tracking</h1><TrackingDemo/></div>;}
export { AccountPage } from './Account';
export function AuthPage({mode}:{mode:'login'|'signup'}) {
  const hasDraft = useCraving(s => s.draft !== null);
  const sign=mode==='signup',navigate=useNavigate(),qc=useQueryClient(),setSession=useAuth(s=>s.setSession),setCity=useUI(s=>s.setCity);
  const [name,setName]=useState(''),[phone,setPhone]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[city,setLocalCity]=useState('Bengaluru');
  const submit=useMutation({mutationFn:()=>sign?api.signup({name,email,phone,password,city}):api.login({email,password}),onSuccess:result=>{qc.clear();setSession(result.accessToken,result.user);setCity(result.user.city);setPassword('');navigate(sign?'/onboarding':hasDraft?'/genie':'/');}});
  return <div className="auth-page">
    <section className="auth-layout">
      <div className="auth-art">
        <span className="brand">Twiggy<Mark/></span>
        <img src={skillet} alt="" onError={e=>{e.currentTarget.hidden=true;}}/>
        <h2>{sign?'Your table awaits.':'Back for seconds?'}</h2>
      </div>
      <div className="auth-form">
        <Link to="/" className="auth-back"><ArrowLeft size={15}/> Back to explore</Link>
        <h1>{sign?'Create account':'Welcome back'}</h1>
        <p>{!realMode?'Demo mode. Sign-in and registration are offline.':hasDraft?'Sign in to review your Genie draft before sending.':sign?'Save your preferences and track every order.':'Sign in to pick up where you left off.'}</p>
        <form className="auth-fields" onSubmit={e=>{e.preventDefault();if(realMode)submit.mutate();}}>{sign&&<><label className="form-label">Name<input autoComplete="name" required value={name} onChange={e=>setName(e.target.value)} placeholder="Your name"/></label><label className="form-label">Phone<input type="tel" autoComplete="tel" required value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Phone number"/></label><label className="form-label">City<select value={city} onChange={e=>setLocalCity(e.target.value)} className="mt-2 block h-11 w-full rounded-xl border border-[#e4e3ec] bg-[#fbfbfb] px-3">{cityNames.map(c=><option key={c}>{c}</option>)}</select></label></>}<label className="form-label">Email<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label><label className="form-label">Password<input type="password" autoComplete={sign?'new-password':'current-password'} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="••••••••"/></label>{submit.error&&<p role="alert" className="text-xs text-red-700">{submit.error.message}</p>}<Button type="submit" disabled={!realMode||submit.isPending} className="w-full">{submit.isPending?'Please wait…':sign?'Create account':'Sign in'}</Button></form><p className="auth-switch">{sign?'Already have an account?':'New around here?'} <Link className="font-bold text-brandOrange" to={sign?'/login':'/signup'}>{sign?'Sign in':'Create account'}</Link></p></div></section></div>;
}
export function NotFoundPage(){return <div className="page-wrap text-center"><h1 className="text-3xl font-extrabold">We couldn’t find that page.</h1><Link to="/" className="mt-5 inline-block text-sm font-bold text-brandOrange">Back to explore</Link></div>;}
