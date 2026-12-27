import mascot from '@/assets/genie-fox-face.png';
import { useState } from 'react';
import { Utensils } from 'lucide-react';
import south from '@/assets/dishes-0.webp';
import street from '@/assets/dishes-1.webp';
import mains from '@/assets/dishes-2.webp';

const sheets = [south, street, mains];
// One 4x4 contact sheet per group. Sizes share an illustration, never a record or price.
export const picturedDishes = [
  'Masala Dosa','Chettinad Chicken','Rava Upma','Idli Sambar',
  'Medu Vada','Mysore Masala Dosa','Lemon Rice','Veg Manchurian',
  'Kung Pao Chicken','Chilli Paneer','Schezwan Fried Rice','Egg Fried Rice',
  'Veg Hakka Noodles','Paneer Biryani','Egg Biryani','Veg Dum Biryani',
  'Mutton Biryani','Hyderabadi Chicken Biryani','Pav Bhaji','Vada Pav',
  'Pani Puri','Dabeli','Bhel Puri','Chicken Kathi Roll',
  'Sprouts Chaat','Paneer Tikka Salad','Millet Khichdi','Grilled Chicken Bowl',
  'Quinoa Salad','Rasmalai','Fruit Custard','Peanut Chikki',
  'Gulab Jamun','Chocolate Brownie','Jeera Rice','Chole Bhature',
  'Dal Makhani','Aloo Paratha','Rogan Josh','Butter Chicken',
  'Paneer Butter Masala','Kadai Paneer','Veg Thali','Fish Fry',
  'Crab Masala','Prawn Curry'
];

export function DishPhoto({name}:{name:string}) {
  const index = picturedDishes.indexOf(name.split(' (')[0]);
  const [broken,setBroken] = useState('');
  const source = sheets[Math.floor(index/16)];
  return <span className="dish-photo" aria-hidden="true">
    {source && broken!==source ? <img loading="lazy" alt="" src={source} onError={()=>setBroken(source)}
      style={{transformOrigin:`${(index%4+.5)*25}% ${(Math.floor(index%16/4)+.5)*25}%`,left:-100*(index%4)+'%', top:-100*Math.floor(index%16/4)+'%'}}/> : <Utensils size={20}/>}
  </span>;
}

export function GenieFace() {
  return <img className="genie-face" src={mascot} width="32" height="32" alt="" draggable={false}/>;
}

export function GenieGreeting() {
  return <span className="genie-greeting" aria-hidden="true">Hi, I’m <b>Genie!</b></span>;
}
