import { RestaurantCard } from './RestaurantCard';
import { useUI } from '@/stores/ui';
import { useQueries, useQuery } from '@tanstack/react-query';

import type { RestaurantSummary } from '@twiggy/shared';
import { catalogue } from '@/services/catalogue';
import { realMode } from '@/services/config';

import { DishPhoto } from './DishPhoto';
import { useAuth } from '@/stores/auth';

const groups=[
  {label:'Biryani',pattern:/biryani/i},
  {label:'Pizza',pattern:/pizza/i},
  {label:'Dosa',pattern:/dosa/i},
  {label:'Noodles',pattern:/noodles/i},
  {label:'Rice',pattern:/rice/i},
  {label:'Desserts',pattern:/rasmalai|custard|chikki|gulab jamun|brownie/i},
  {label:'Street food',pattern:/pav bhaji|vada pav|pani puri|dabeli|bhel puri|kathi roll|sprouts chaat/i},
  {label:'Curries',pattern:/curry|dal makhani|kadai paneer|paneer butter masala|butter chicken|rogan josh|crab masala/i},
  {label:'Bowls & salads',pattern:/salad|bowl|khichdi/i}
];
export function FoodDiscovery({restaurants,city,selected,select,reset}:{restaurants:RestaurantSummary[];city:string;selected:string;select:(value:string)=>void;reset:()=>void}) {
  const setCity=useUI(s=>s.setCity);
  const session=useAuth(s=>s.session);
  const cart=useQuery({queryKey:['cart'],queryFn:catalogue.cart,enabled:realMode});
  const open=restaurants.filter(r=>r.isOpen);
  const queries=useQueries({queries:open.map(r=>({queryKey:['discovery-menu',session,cart.data?.version,r.restaurantId],queryFn:()=>catalogue.menu(r.restaurantId),enabled:!realMode||!!cart.data}))});
  if(!open.length)return <p role='status'>No restaurants are open among these results.</p>;
  if(realMode&&cart.isLoading)return <section className="food-discovery" aria-label="Browse by food"><p role="status">Loading food options…</p></section>;
  if(realMode&&cart.isError)return <section className="food-discovery" aria-label="Browse by food"><p role="alert">Could not check your cart and preferences.</p><button onClick={()=>void cart.refetch()}>Retry food options</button></section>;
  if(queries.some(q=>q.isLoading))return <section className="food-discovery" aria-label="Browse by food"><p role="status">Loading food options…</p></section>;
  if(queries.some(q=>q.isError))return <section className="food-discovery" aria-label="Browse by food"><p role="alert">Could not load all food options.</p><button onClick={()=>queries.filter(q=>q.isError).forEach(q=>void q.refetch())}>Retry food options</button></section>;
  const items=queries.flatMap(({data})=>{
    if(!data?.restaurant.isOpen || data.restaurant.city!==city)return [];
    return data.items
      .filter(item=>item.restaurantId===data.restaurant.restaurantId && (!realMode||item.eligible))
      .map(item=>({item,restaurant:data.restaurant}));
  });
  const choices=groups.map(group=>({...group,items:items.filter(x=>group.pattern.test(x.item.name))})).filter(g=>g.items.length);
  const active=choices.find(g=>g.label===selected);
  return <section className="food-discovery" aria-label="Browse by food">
    <div className="food-categories" aria-label="Food categories">
      <button type="button" aria-pressed={!selected} onClick={()=>select('')}>All restaurants</button>
      {choices.map(g=><button key={g.label} type="button" aria-pressed={selected===g.label} onClick={()=>select(g.label)}><DishPhoto name={g.items[0].item.name}/>{g.label}</button>)}
    </div>
    {selected&&!active&&<div className="empty"><p role="status">No matching {selected.toLowerCase()} dishes in {city} for these filters and preferences.</p><button onClick={reset}>Clear filters</button><label>Change city <select value={city} onChange={e=>setCity(e.target.value)}>{['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'].map(c=><option key={c}>{c}</option>)}</select></label></div>}
    {!selected&&!choices.length&&<p role="status">No eligible food categories in {city}. Check your delivery city and saved preferences.</p>}
    {active&&<div className="place-grid">{open.map(r=>{
      const matching=active.items.filter(x=>x.restaurant.restaurantId===r.restaurantId).map(x=>x.item);
      return matching.length?<RestaurantCard key={r.restaurantId} restaurant={r} items={matching}/>:null;
    })}</div>}
  </section>;
}
