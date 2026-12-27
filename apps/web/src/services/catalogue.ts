import type { Cart, Dish, MenuItem, MenuResult, Restaurant, RestaurantSummary, SearchResult } from '@twiggy/shared';
import restaurantsData from '@/data/restaurants.json';
import dishesData from '@/data/dishes.json';
import { api } from '@/services/api';
import { realMode } from '@/services/config';
import { useAuth } from '@/stores/auth';

// Phase 2 mock adapter: source records are mapped to approved DTOs; cart exists only in memory.
const restaurants = restaurantsData as Restaurant[];
const dishes = dishesData as Dish[];
let state: { restaurantId: string | null; items: {dishId:string;quantity:number}[]; version: number } = { restaurantId: null, items: [], version: 0 };

// Illustrations are selected once from the source menu. They never change live eligibility or pricing.
const usedByCity = new Set<string>();
const cityByPlace = new Map(restaurants.map(r=>[r.id,r.city]));
const featured = new Map<string,string>();
for(const dish of dishes) {
  const id=dish.restaurant_id;
  if(featured.has(id))continue;
  const name=dish.name.split(' (')[0];
  const key=cityByPlace.get(id)+'/'+name;
  if(usedByCity.has(key))continue;
  featured.set(id,name);
  usedByCity.add(key);
}
export function featuredDish(restaurantId:string) { return featured.get(restaurantId); }

function restaurantDTO(r: Restaurant): RestaurantSummary {
  return { restaurantId:r.id, name:r.name, city:r.city, cuisine:r.cuisine, rating:r.rating, isOpen:r.is_open, priceBand:r.price_band, estimatedEtaMinutes:null };
}
function itemDTO(d: Dish): MenuItem {
  return { dishId:d.id, restaurantId:d.restaurant_id, name:d.name, vegType:d.veg_type, jainFriendly:d.jain_friendly, spiceLevel:d.spice_level,
    allergens:d.allergens, pricePaise:d.price*100, prepMinutes:d.prep_minutes, rating:d.rating, eligible:false, reasons:['Diet and allergy checks are unavailable in the demo.'] };
}
function cartDTO(): Cart {
  const items = state.items.flatMap(item => {
    const dish = dishes.find(d => d.id === item.dishId);
    return dish ? [{ dishId:dish.id, name:dish.name, quantity:item.quantity, unitPricePaise:dish.price*100,
      lineTotalPaise:dish.price*100*item.quantity, declaredAllergens:dish.allergens }] : [];
  });
  const subtotalPaise = items.reduce((sum, item) => sum + item.lineTotalPaise, 0);
  return { version:state.version, restaurantId:state.restaurantId, items, address:null,
    constraints:{diet:null,allergens:[],allergyStatus:'unknown',maxTotalPaise:null,maxEtaMinutes:null,profileBudgetPaise:null},
    subtotalPaise, feesPaise:0, totalPaise:subtotalPaise, etaMinutes:null };
}
function checkVersion(version?: number) { if (version !== undefined && version !== state.version) throw new Error('The demo cart changed. Refresh it and try again.'); }
const mockCatalogue = {
  async restaurants(city: string): Promise<SearchResult> { return { restaurants:restaurants.filter(r => r.city === city).map(restaurantDTO), nextCursor:null }; },
  async menu(id: string): Promise<MenuResult> {
    const restaurant=restaurants.find(r=>r.id===id); if (!restaurant) throw new Error('Restaurant not found.');
    return { restaurant:restaurantDTO(restaurant), items:dishes.filter(d=>d.restaurant_id===id).map(itemDTO) };
  },
  async cart(): Promise<Cart> { return cartDTO(); },
  async add(input:{dishId:string;quantity:number;cartVersion?:number}): Promise<Cart> {
    checkVersion(input.cartVersion);
    if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 99) throw new Error('Choose a whole quantity from 1 to 99.');
    const dish = dishes.find(d => d.id === input.dishId); if (!dish) throw new Error('This item could not be found.');
    const restaurant = restaurants.find(r => r.id === dish.restaurant_id);
    if (!restaurant?.is_open) throw new Error('This restaurant is currently marked closed in the dataset.');
    if (state.restaurantId && state.restaurantId !== dish.restaurant_id) throw new Error('Your demo cart contains items from another restaurant. Clear it before adding this item.');
    const existing = state.items.find(i => i.dishId === input.dishId);
    if ((existing?.quantity ?? 0) + input.quantity > 99) throw new Error('The maximum quantity is 99.');
    const items = existing ? state.items.map(i => i.dishId === input.dishId ? { ...i, quantity:i.quantity+input.quantity } : i) : [...state.items, { dishId:input.dishId, quantity:input.quantity }];
    state = { restaurantId:dish.restaurant_id, items, version:state.version+1 }; return cartDTO();
  },
  async setQuantity(input:{dishId:string;quantity:number;cartVersion?:number}): Promise<Cart> {
    checkVersion(input.cartVersion);
    if (!Number.isInteger(input.quantity) || input.quantity < 0 || input.quantity > 99) throw new Error('Choose a whole quantity from 0 to 99.');
    if (!state.items.some(i => i.dishId === input.dishId)) throw new Error('Item is no longer in the cart.');
    const items = state.items.map(i => i.dishId === input.dishId ? { ...i, quantity:input.quantity } : i).filter(i => i.quantity > 0);
    state = { restaurantId:items.length ? state.restaurantId : null, items, version:state.version+1 }; return cartDTO();
  },
  async clear(input:{cartVersion?:number} = {}): Promise<Cart> { checkVersion(input.cartVersion); state = { restaurantId:null, items:[], version:state.version+1 }; return cartDTO(); },
};
function token(){const value=useAuth.getState().token;if(!value)throw new Error('Sign in to use the connected service.');return value;}
const realCatalogue:typeof mockCatalogue={
  restaurants:async city=>api.searchRestaurants(token(),city),
  menu:async id=>api.getMenu(token(),id),
  cart:async()=>api.getCart(token()),
  add:async input=>api.addToCart(token(),{...input,cartVersion:input.cartVersion??(await api.getCart(token())).version}),
  setQuantity:async input=>input.quantity===0?api.removeCartItem(token(),input.dishId,input.cartVersion??(await api.getCart(token())).version):api.updateCartItem(token(),input.dishId,{quantity:input.quantity,cartVersion:input.cartVersion??(await api.getCart(token())).version}),
  clear:async(input={})=>api.clearCart(token(),input.cartVersion??(await api.getCart(token())).version),
};
export const catalogue:typeof mockCatalogue=realMode?realCatalogue:mockCatalogue;
