import { useState } from 'react';
import { featuredDish } from '@/services/catalogue';
import { DishPhoto } from './DishPhoto';
import { Utensils } from 'lucide-react';
import photos from '@/assets/menu-photos.webp';

// The eight panels in the local contact sheet are ordered left to right.
const panels = ['South Indian', 'Chinese', 'Biryani', 'Street Food', 'Healthy', 'Desserts', 'North Indian', 'Seafood'];

export function DishArt({ cuisine, restaurantId }: {cuisine:string;restaurantId?:string}) {
  const index = panels.indexOf(cuisine);
  const [failed, setFailed] = useState(false);
  const dish = restaurantId&&featuredDish(restaurantId);
  if(dish)return <DishPhoto name={dish}/>;
  if (index < 0 || failed) return <Utensils size={32}/>;
  return <img src={photos} alt="" loading="lazy" decoding="async"
    onError={()=>setFailed(true)}
    style={{ transformOrigin:`${(index%4+.5)*25}% ${(Math.floor(index/4)+.5)*50}%`, left: -(index%4)*100+'%', top: -Math.floor(index/4)*100+'%' }}/>;
}
