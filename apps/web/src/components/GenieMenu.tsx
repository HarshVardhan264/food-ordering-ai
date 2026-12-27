import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Soup, Salad, Drumstick, CookingPot, Utensils, IceCreamBowl, Fish, Sandwich, Plus, Check, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { catalogue } from '@/services/catalogue';
import { realMode } from '@/services/config';
import { money } from '@/lib/utils';
import { useUI } from '@/stores/ui';
import { useAuth } from '@/stores/auth';
import { DishPhoto } from './DishPhoto';

const icons:Record<string,typeof Soup> = {
  'South Indian':Utensils, Chinese:Soup, Healthy:Salad, Biryani:Drumstick,
  Desserts:IceCreamBowl, Seafood:Fish, 'Street Food':Sandwich,'North Indian':CookingPot
};

export function GenieMenu({restaurantId, locked, onAdded}:{restaurantId?:string; locked:boolean; onAdded:()=>void}) {
  const city = useUI(s=>s.city),setCity=useUI(s=>s.setCity);
  const session=useAuth(s=>s.session);
  const [selection,select] = useState('');
  const [search,filter] = useState('');
  const qc = useQueryClient();
  const places = useQuery({queryKey:['restaurants',city],queryFn:()=>catalogue.restaurants(city)});
  const open = places.data?.restaurants.filter(r=>r.isOpen) ?? [];
  const current = open.find(r=>r.restaurantId===(selection || restaurantId)) ?? open[0];
  const cart=useQuery({queryKey:['cart'],queryFn:catalogue.cart,enabled:realMode});
  const menu = useQuery({queryKey:['genie-menu',session,cart.data?.version,current?.restaurantId],queryFn:()=>catalogue.menu(current.restaurantId),enabled:!!current&&(!realMode||!!cart.data)});
  const items = menu.data?.items.filter(d=>d.name.toLowerCase().includes(search.trim().toLowerCase())) ?? [];
  const add = useMutation({mutationFn:(id:string)=>catalogue.add({dishId:id,quantity:1}),
    onSuccess:async()=>{await qc.invalidateQueries({queryKey:['cart']});onAdded();}});
  const choose = (id:string) => {select(id);filter('');if(!add.isPending)add.reset();};
  if(places.isLoading)return <p role="status">Finding restaurants…</p>;
  if(places.isError)return <div role="alert"><p>Could not load restaurants.</p><button onClick={()=>places.refetch()}>Retry loading restaurants</button></div>;
  if(!current)return <div><p role="status">No matching restaurants in {city} for your current preferences. Try another city or review your saved restrictions.</p><label>Change city <select aria-label="Change Genie city" value={city} onChange={e=>setCity(e.target.value)}>{['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'].map(c=><option key={c}>{c}</option>)}</select></label>{realMode&&<p><Link to="/onboarding">Review delivery city and preferences</Link></p>}</div>;
  return <>
    <div className="cuisine-icons" aria-label="Cuisines" role="group">
      {[...new Set(open.map(r=>r.cuisine))].map(c=>{
        const Icon=icons[c] ?? Utensils;
        return <button key={c} aria-label={c} title={c} aria-pressed={c===current.cuisine}
          onClick={()=>choose(open.find(r=>r.cuisine===c)!.restaurantId)}><Icon size={22}/></button>;
      })}
    </div>
    <div className="genie-menu-heading"><h2>{current.cuisine}</h2><Link to={'/restaurant/'+current.restaurantId}>Full menu ↗</Link></div>
    <select aria-label="Choose a restaurant" value={current.restaurantId} onChange={e=>choose(e.target.value)}>
      {open.map(r=><option key={r.restaurantId} value={r.restaurantId}>{r.name}</option>)}
    </select>
    <label className="genie-search"><Search size={16}/><input type="search" aria-label="Find a dish" placeholder="Find a dish" value={search} onChange={e=>filter(e.target.value)}/></label>
    {add.error && <p className="notice-error" role="alert">{add.error.message} <Link to="/cart">Review cart</Link></p>}
    <span className="sr-only" role="status">{add.isSuccess?'Added to your cart':''}</span>
    {realMode&&menu.data&&!menu.data.items.some(d=>d.eligible)&&<p role="status">No dishes here currently match your delivery city, preferences and cart. <Link to="/onboarding">Review delivery city and preferences</Link> or <Link to="/cart">review your cart</Link>.</p>}
    {realMode&&cart.isError ? <button onClick={()=>cart.refetch()}>Retry checking your cart</button> : menu.isLoading || (realMode&&cart.isLoading) ? <p role="status">Loading dishes…</p> : menu.isError ? <button onClick={()=>menu.refetch()}>Try loading the menu again</button> :
      !items.length ? <p>No matching dishes. Try a different name.</p> : items.map(d=>
      <article key={d.dishId} className="genie-dish">
        <DishPhoto name={d.name}/>
        <div><h3>{d.name}</h3><small>{d.vegType} · {d.prepMinutes} min</small>
          {!!d.allergens.length && <small>Contains {d.allergens.join(', ')}</small>}
          {realMode&&!d.eligible&&<small>Unavailable for your current cart or preferences</small>}
          <strong>{money(d.pricePaise)}</strong>
        </div>
        <button type="button" disabled={add.isPending || locked || (realMode && !d.eligible)} title={realMode && !d.eligible ? `Unavailable: ${d.reasons.join(', ')}` : undefined} aria-label={'Add '+d.name+' from Genie menu'} onClick={()=>add.mutate(d.dishId)}>
          {add.isSuccess && add.variables===d.dishId?<Check size={18}/>:<Plus size={18}/>}
        </button>
      </article>)}
    <small>Food images are illustrative. Check the menu for ingredient details.</small>
  </>;
}
