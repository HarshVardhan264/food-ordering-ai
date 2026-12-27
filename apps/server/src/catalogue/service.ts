import type { Diet, Dish, MenuResult, Restaurant, SearchResult } from '@twiggy/shared';
import { DishModel, RestaurantModel, User } from '../db/models';
import { CartError, getAuthorizedBudgetCeiling, getExistingCart } from '../cart/service';
import { checkDish } from '../guardrails/policy';
import { estimateEta } from '../eta/eta';

export type SearchInput={city?:string;cuisine?:string;diet?:Diet;minRating?:number;priceBand?:number;maxPricePaise?:number;maxEtaMinutes?:number;maxSpiceLevel?:number;cursor?:string};
type Profile={city:string;diet:Diet|null;allergyStatus:'known'|'unknown';allergens:string[];budgetPaise:number|null;address:{city:string;lat:number;lon:number}|null};
async function profile(ownerId:string){const user=await User.findById(ownerId).lean<Profile|null>();if(!user)throw new CartError('UNAUTHENTICATED',401,'Valid authentication is required.');return user;}
export async function searchRestaurants(ownerId:string,input:SearchInput):Promise<SearchResult>{
  if(input.cursor)throw new CartError('INVALID_INPUT',400,'Invalid search cursor.');
  const user=await profile(ownerId),cart=await getExistingCart(ownerId),city=input.city??user.city;
  const override=cart?await getAuthorizedBudgetCeiling(ownerId,cart.version):null;
  const profileCeiling=user.budgetPaise===null?null:Math.max(user.budgetPaise,override??0);
  const [hasRestaurants,hasDishes]=await Promise.all([RestaurantModel.exists({}),DishModel.exists({})]);
  if(!hasRestaurants||!hasDishes)throw new CartError('CATALOGUE_UNAVAILABLE',503,'The restaurant catalogue is unavailable. Please try again later.');
  const filter:{city:string;is_open:boolean;cuisine?:string;rating?:{$gte:number};price_band?:number}={city,is_open:true};
  if(input.cuisine)filter.cuisine=input.cuisine;if(input.minRating!==undefined)filter.rating={$gte:input.minRating};if(input.priceBand!==undefined)filter.price_band=input.priceBand;
  const restaurants=await RestaurantModel.find(filter).sort({id:1}).lean<Restaurant[]>();
  const allDishes=await DishModel.find({restaurant_id:{$in:restaurants.map(r=>r.id)}}).lean<Dish[]>();
  const restrictions=[...(cart?.constraints.diet?[cart.constraints.diet]:user.diet?[user.diet]:[]),...(input.diet?[input.diet]:[])],allergens=cart?.constraints.allergens??user.allergens;
  const results=restaurants.flatMap(r=>{
    const base=cart?.restaurantId===r.id?cart.totalPaise:0,hard=cart?.constraints.maxTotalPaise??null;
    const matching=allDishes.filter(d=>d.restaurant_id===r.id && checkDish({vegType:d.veg_type,jainFriendly:d.jain_friendly,allergens:d.allergens},restrictions,allergens).ok &&
      (profileCeiling===null||base+d.price*100<=profileCeiling) && (hard===null||base+d.price*100<=hard) && (input.maxPricePaise===undefined||base+d.price*100<=input.maxPricePaise) && (input.maxSpiceLevel===undefined||d.spice_level<=input.maxSpiceLevel));
    const etas=user.address && user.address.city===r.city?matching.map(d=>estimateEta({restaurant:{lat:r.lat,lon:r.lng},address:{lat:user.address!.lat,lon:user.address!.lon},prepMinutes:[d.prep_minutes]})):[];
    const eta=etas.length?Math.max(Math.min(...etas),cart?.restaurantId===r.id?(cart.etaMinutes??0):0):null;
    if ((input.diet!==undefined||input.maxPricePaise!==undefined||input.maxSpiceLevel!==undefined||user.budgetPaise!==null||hard!==null)&&!matching.length)return [];
    if(input.maxEtaMinutes!==undefined&&(eta===null||eta>input.maxEtaMinutes))return [];
    if(cart && cart.constraints.maxEtaMinutes!==null&&(eta===null||eta>cart.constraints.maxEtaMinutes))return [];
    return [{restaurantId:r.id,name:r.name,city:r.city,cuisine:r.cuisine,rating:r.rating,isOpen:r.is_open,priceBand:r.price_band,estimatedEtaMinutes:eta}];
  });
  return {restaurants:results,nextCursor:null};
}
export async function getMenu(ownerId:string,restaurantId:string):Promise<MenuResult>{
  const user=await profile(ownerId),cart=await getExistingCart(ownerId),restaurant=await RestaurantModel.findOne({id:restaurantId}).lean<Restaurant|null>();
  const override=cart?await getAuthorizedBudgetCeiling(ownerId,cart.version):null;
  const profileCeiling=user.budgetPaise===null?null:Math.max(user.budgetPaise,override??0);
  if(!restaurant)throw new CartError('NOT_FOUND',404,'Restaurant not found.');
  const dishes=await DishModel.find({restaurant_id:restaurant.id}).sort({id:1}).lean<Dish[]>();
  const items=dishes.map(d=>{
    const diet=cart?.constraints.diet??user.diet,allergens=cart?.constraints.allergens??user.allergens;
    const result=checkDish({vegType:d.veg_type,jainFriendly:d.jain_friendly,allergens:d.allergens},diet?[diet]:[],allergens),reasons:string[]=[];
    if(!result.ok)reasons.push(result.code);if(user.allergyStatus!=='known')reasons.push('ALLERGY_STATUS_UNKNOWN');
    if(!restaurant.is_open)reasons.push('CLOSED_RESTAURANT');if(restaurant.city!==user.city)reasons.push('CITY_MISMATCH');
    if(cart?.restaurantId && cart.restaurantId!==restaurant.id)reasons.push('RESTAURANT_CONFLICT');
    const projected=(cart?.restaurantId===restaurant.id?cart.totalPaise:0)+d.price*100;
    if((profileCeiling!==null&&projected>profileCeiling)||(cart && cart.constraints.maxTotalPaise!==null&&projected>cart.constraints.maxTotalPaise))reasons.push('BUDGET_EXCEEDED');
    if(cart && cart.constraints.maxEtaMinutes!==null){
      if(!user.address||user.address.city!==restaurant.city)reasons.push('ETA_UNAVAILABLE');
      else {const eta=estimateEta({restaurant:{lat:restaurant.lat,lon:restaurant.lng},address:{lat:user.address.lat,lon:user.address.lon},prepMinutes:[d.prep_minutes]});if(Math.max(eta,cart.restaurantId===restaurant.id?(cart.etaMinutes??0):0)>cart.constraints.maxEtaMinutes)reasons.push('ETA_EXCEEDED');}
    }
    return {dishId:d.id,restaurantId:d.restaurant_id,name:d.name,vegType:d.veg_type,jainFriendly:d.jain_friendly,spiceLevel:d.spice_level,allergens:d.allergens,pricePaise:d.price*100,prepMinutes:d.prep_minutes,rating:d.rating,eligible:reasons.length===0,reasons};
  });
  return {restaurant:{restaurantId:restaurant.id,name:restaurant.name,city:restaurant.city,cuisine:restaurant.cuisine,rating:restaurant.rating,isOpen:restaurant.is_open,priceBand:restaurant.price_band,estimatedEtaMinutes:null},items};
}
export async function estimateRecommendedEta(ownerId:string,restaurantId:string,dishIds:string[]):Promise<{estimatedEtaMinutes:number|null;etaContext:'cart'|'selection'|'address_missing'|'city_mismatch'}>{
  const user=await profile(ownerId),cart=await getExistingCart(ownerId);
  const restaurant=await RestaurantModel.findOne({id:restaurantId}).lean<Restaurant|null>();
  if(!restaurant)throw new CartError('NOT_FOUND',404,'Restaurant not found.');
  if(!user.address)return {estimatedEtaMinutes:null,etaContext:'address_missing'};
  if(user.address.city!==restaurant.city)return {estimatedEtaMinutes:null,etaContext:'city_mismatch'};
  const includeCart=!!cart?.restaurantId&&cart.restaurantId===restaurantId;
  const ids=[...new Set([...dishIds,...(includeCart?cart!.items.map(i=>i.dishId):[])])];
  const dishes=await DishModel.find({id:{$in:ids},restaurant_id:restaurantId}).lean<Dish[]>();
  if(dishes.length!==ids.length||!ids.length)throw new CartError('ITEM_UNAVAILABLE',409,'A dish is no longer available.');
  return {estimatedEtaMinutes:estimateEta({restaurant:{lat:restaurant.lat,lon:restaurant.lng},address:{lat:user.address.lat,lon:user.address.lon},prepMinutes:dishes.map(d=>d.prep_minutes)}),etaContext:includeCart?'cart':'selection'};
}
