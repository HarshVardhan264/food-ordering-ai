import { ArrowUpRight, Clock3, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { MenuItem, RestaurantSummary } from '@twiggy/shared';
import { money } from '@/lib/utils';
import { DishArt } from './DishArt';
import { DishPhoto } from './DishPhoto';

export function RestaurantCard({restaurant,items=[]}:{restaurant:RestaurantSummary;items?:MenuItem[]}) {
  const menu='/restaurant/'+encodeURIComponent(restaurant.restaurantId);
  const dishes=(records:MenuItem[])=>records.map(item=><Link
    className="food-result" key={item.dishId} to={menu+'?dish='+encodeURIComponent(item.dishId)}>
    <span><strong>{item.name}</strong><small>{item.dishId}</small></span><b>{money(item.pricePaise)}</b>
  </Link>);
  return <article className="place listing-card">
    <div className="cover">
      <div role="img" aria-label={items.length?'Illustration of '+items[0].name:restaurant.cuisine+' cuisine illustration'}>
        {items.length?<DishPhoto name={items[0].name}/>:<DishArt cuisine={restaurant.cuisine} restaurantId={restaurant.restaurantId}/>}
      </div>
      <span className="availability">{restaurant.isOpen?'Open':'Closed'}</span>
    </div>
    <div className="listing-body">
      <div className="listing-meta"><span>{restaurant.cuisine}</span><span aria-label={'Rating '+restaurant.rating}><Star size={13} fill="currentColor"/>{restaurant.rating.toFixed(1)}</span></div>
      <h3><Link className="listing-target" to={menu}>{restaurant.name}</Link></h3>
      {items.length>0&&<div className="listing-dishes">{dishes(items.slice(0,2))}
        {items.length>2&&<details><summary>{items.length-2} more {items.length===3?'dish':'dishes'}</summary>{dishes(items.slice(2))}</details>}
      </div>}
      <div className="listing-foot">
        <span>{typeof restaurant.estimatedEtaMinutes==='number'&&<><Clock3 size={15}/> Est. {restaurant.estimatedEtaMinutes} min</>}</span>
        <Link to={menu} aria-label={'View menu at '+restaurant.name}>View menu <ArrowUpRight size={16}/></Link>
      </div>
    </div>
  </article>;
}
