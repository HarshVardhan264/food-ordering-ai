import { Link } from 'react-router-dom';
import { useRef, useState } from 'react';
import type { Recommendation } from '@twiggy/shared';
import { money } from '@/lib/utils';
import { ApiError } from '@/services/api';
import { DishPhoto } from './DishPhoto';

function deliveryNote(option:Recommendation) {
  if(typeof option.estimatedEtaMinutes==='number')return option.etaContext==='cart'?'Delivery estimates include your current cart.':'Delivery estimates are for each selection.';
  if(option.etaContext==='city_mismatch')return 'Delivery estimates need an address in the selected city.';
  if(option.etaContext==='address_missing')return 'Add a delivery address for an estimate.';
  return 'The delivery estimate could not be verified.';
}

export function GenieRecommendations({items,busy,onAdd,onRefresh}:{items:Recommendation[];busy:boolean;onAdd:(optionIndex:number,itemIndex:number)=>Promise<void>;onRefresh:()=>void}) {
  const lock=useRef(false),[pending,setPending]=useState(''),[errors,setErrors]=useState<Record<string,{message:string;updated?:import('@twiggy/shared').MenuItem;refresh:boolean}>>({});
  async function add(optionIndex:number,itemIndex:number){
    if(lock.current||busy)return;lock.current=true;const key=`${optionIndex}/${itemIndex}`;setPending(key);setErrors(previous=>({...previous,[key]:{message:'',refresh:false}}));
    try{await onAdd(optionIndex,itemIndex);}catch(error){const issue=error instanceof ApiError?error:null;setErrors(previous=>({...previous,[key]:{message:error instanceof Error?error.message:'Could not add this dish. Please try again.',updated:issue?.updated,refresh:!!issue&&['OPTION_STALE','OPTION_MISSING','ITEM_CHANGED','ITEM_UNAVAILABLE','NOT_FOUND','CLOSED_RESTAURANT','ALLERGEN_CONFLICT','DIET_CONFLICT','BUDGET_EXCEEDED'].includes(issue.code)}}));}
    finally{lock.current=false;setPending('');}
  }
  const notes=items.map(deliveryNote);
  const sharedNote=items.length>1&&notes.every(note=>note===notes[0])?notes[0]:null;
  return <div className="recommendation-list" aria-label="Genie recommendations">
    <p>Menu illustrations{sharedNote?' · '+sharedNote:''}</p>
    {items.map((option,index)=><article className="recommendation-card" key={`${option.kind}-${option.restaurant.restaurantId}-${option.items.map(i=>i.dishId).join('-')}-${index}`}>
      <header><strong>Option {index+1} · {option.kind==='meal'?'Meal suggestion':'Dish suggestion'}</strong><span>{option.restaurant.name}</span></header>
      {option.items.map((dish,itemIndex)=>{const key=`${index}/${itemIndex}`,issue=errors[key];return <div key={dish.dishId}>
        <div className="recommendation-item"><DishPhoto name={dish.name}/><span><strong>{dish.name}</strong><small>{dish.vegType}{dish.jainFriendly?' · Jain-friendly':''} · Spice {dish.spiceLevel}/5</small><small>Declared allergens: {dish.allergens.join(', ')||'none listed'}</small><small>Dish {dish.dishId}</small><Link to={`/restaurant/${encodeURIComponent(option.restaurant.restaurantId)}?dish=${encodeURIComponent(dish.dishId)}`}>View menu ↗</Link></span><b>{money(dish.pricePaise)}</b></div>
        <button type="button" className="recommendation-add" disabled={busy||!!pending} onClick={()=>void add(index,itemIndex)} aria-label={`Add ${dish.name} (${dish.dishId}) to cart`}>{pending===key?'Adding…':'Add to cart'}</button>
        {issue?.message&&<div role="alert" className="recommendation-error">{issue.message}{issue.updated&&<p>Updated: {issue.updated.name} · {money(issue.updated.pricePaise)} · {issue.updated.vegType} · Allergens: {issue.updated.allergens.join(', ')||'none listed'}. Review before adding.</p>}{issue.refresh&&<button type="button" disabled={busy} onClick={onRefresh}>Refresh suggestions</button>}</div>}
      </div>;})}
      <footer><strong>{option.kind==='meal'?'Meal total':'Price'} {money(option.totalPaise)}</strong><small>{typeof option.estimatedEtaMinutes==='number'?`Estimated delivery ${option.estimatedEtaMinutes} min`:'ETA unavailable'}{!sharedNote&&' · '+notes[index]}</small></footer>
      {option.cartConflict&&<p>Different restaurant from your current cart. Review your cart before switching.</p>}
    </article>)}
  </div>;
}
