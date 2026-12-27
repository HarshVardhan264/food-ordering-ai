import type { Cart, Diet, Dish, MenuItem, Restaurant } from '@twiggy/shared';
import type { ClientSession } from 'mongoose';
import { CartModel, DishModel, RestaurantModel, User, mongoose } from '../db/models';
import { checkBudget, checkDish, checkEta, type BudgetOverride } from '../guardrails/policy';
import { estimateEta } from '../eta/eta';
import { publish } from '../realtime/events';

type Address={label:string;city:string;lines:string[];lat:number;lon:number};
type UserRecord={city:string;diet:Diet|null;allergyStatus:'known'|'unknown';allergens:string[];budgetPaise:number|null;address:Address|null};
type CartRecord={ownerId:unknown;version:number;restaurantId:string|null;items:{dishId:string;quantity:number}[];hardMaxPaise:number|null;hardMaxEtaMinutes:number|null;orderDiet:Diet|null;orderAllergens:string[];override:BudgetOverride|null};
export class CartError extends Error { constructor(readonly code:string,readonly status:number,message:string){super(message);} }

async function getUser(ownerId:string, session?:ClientSession):Promise<UserRecord> {
  const user=await User.findById(ownerId).session(session??null).lean<UserRecord|null>(); if(!user) throw new CartError('UNAUTHENTICATED',401,'Authentication is required.'); return user;
}
async function ensureCart(ownerId:string):Promise<CartRecord> {
  try {const cart=await CartModel.findOneAndUpdate({ownerId},{$setOnInsert:{ownerId,version:0,restaurantId:null,items:[],hardMaxPaise:null,hardMaxEtaMinutes:null,override:null}},{upsert:true,returnDocument:'after',setDefaultsOnInsert:true}).lean<CartRecord|null>();if(!cart)throw new Error('Cart creation failed');return cart;}
  catch(e){if((e as {code?:number}).code!==11000) throw e; const existing=await CartModel.findOne({ownerId}).lean<CartRecord|null>();if(!existing)throw e;return existing;}
}
async function buildCart(ownerId:string, cart:CartRecord, enforce:boolean, session?:ClientSession):Promise<Cart> {
  const user=await getUser(ownerId,session);
  const restaurant=cart.restaurantId?await RestaurantModel.findOne({id:cart.restaurantId}).session(session??null).lean<Restaurant|null>():null;
  if(cart.restaurantId && !restaurant) throw new CartError('NOT_FOUND',404,'Cart restaurant is unavailable.');
  const dishes=await DishModel.find({id:{$in:cart.items.map(i=>i.dishId)}}).session(session??null).lean<Dish[]>();
  const items=cart.items.map(item=>{
    const dish=dishes.find(d=>d.id===item.dishId); if(!dish || dish.restaurant_id!==cart.restaurantId) throw new CartError('NOT_FOUND',404,'A cart item is unavailable.');
    if(enforce){
      if(user.allergyStatus!=='known') throw new CartError('ALLERGY_STATUS_UNKNOWN',422,'Set your allergy status before adding items.');
      const result=checkDish({vegType:dish.veg_type,jainFriendly:dish.jain_friendly,allergens:dish.allergens},[...(user.diet?[user.diet]:[]),...(cart.orderDiet?[cart.orderDiet]:[])],[...new Set([...user.allergens,...(cart.orderAllergens??[])])]);
      if(!result.ok) throw new CartError(result.code,422,result.code==='UNKNOWN_ALLERGEN'?'The catalogue cannot verify one or more of your declared allergens.':'An item conflicts with your dietary restrictions.');
    }
    return {dishId:dish.id,name:dish.name,quantity:item.quantity,unitPricePaise:dish.price*100,lineTotalPaise:dish.price*100*item.quantity,declaredAllergens:dish.allergens};
  });
  const subtotalPaise=items.reduce((sum,item)=>sum+item.lineTotalPaise,0);
  const etaMinutes=restaurant && user.address && restaurant.city===user.address.city && dishes.length ? estimateEta({restaurant:{lat:restaurant.lat,lon:restaurant.lng},address:{lat:user.address.lat,lon:user.address.lon},prepMinutes:dishes.map(d=>d.prep_minutes)}):null;
  if(enforce){
    if(restaurant && !restaurant.is_open) throw new CartError('CLOSED_RESTAURANT',422,'Restaurant is closed.');
    if(restaurant && restaurant.city!==user.city) throw new CartError('CITY_MISMATCH',422,'Restaurant and delivery city must match.');
    const budget=checkBudget({ownerId,cartVersion:cart.version,totalPaise:subtotalPaise,profileBudgetPaise:user.budgetPaise,hardMaxPaise:cart.hardMaxPaise,override:cart.override,now:Date.now()});
    if(!budget.ok) throw new CartError(budget.code,422,'The cart exceeds an active budget.');
    if(cart.hardMaxEtaMinutes!==null && etaMinutes===null) throw new CartError('ETA_UNAVAILABLE',422,'An address is required for the ETA constraint.');
    if(etaMinutes!==null){const eta=checkEta(etaMinutes,cart.hardMaxEtaMinutes);if(!eta.ok)throw new CartError(eta.code,422,'The cart exceeds the requested ETA.');}
  }
  const dietOrder:Diet[]=['jain','veg','eggetarian','nonveg'];
  const effectiveDiet=dietOrder.find(d=>d===user.diet||d===cart.orderDiet)??null;
  return {version:cart.version,restaurantId:cart.restaurantId,items,address:user.address?{label:user.address.label,city:user.address.city,lines:user.address.lines,lat:user.address.lat,lon:user.address.lon}:null,
    constraints:{diet:effectiveDiet,allergens:[...new Set([...user.allergens,...(cart.orderAllergens??[])])],allergyStatus:user.allergyStatus,maxTotalPaise:cart.hardMaxPaise,maxEtaMinutes:cart.hardMaxEtaMinutes,profileBudgetPaise:user.budgetPaise},
    subtotalPaise,feesPaise:0,totalPaise:subtotalPaise,etaMinutes};
}
export async function getCart(ownerId:string):Promise<Cart>{
  const existing=await CartModel.findOne({ownerId}).lean<CartRecord|null>();
  const empty:CartRecord={ownerId,version:0,restaurantId:null,items:[],hardMaxPaise:null,hardMaxEtaMinutes:null,orderDiet:null,orderAllergens:[],override:null};
  return buildCart(ownerId,existing??empty,false);
}
export async function getExistingCart(ownerId:string):Promise<Cart|null>{const cart=await CartModel.findOne({ownerId}).lean<CartRecord|null>();return cart?buildCart(ownerId,cart,false):null;}
export async function getAuthorizedBudgetCeiling(ownerId:string,version:number):Promise<number|null>{
  const cart=await CartModel.findOne({ownerId,version}).lean<CartRecord|null>(),o=cart?.override,now=Date.now();
  return o&&!o.revoked&&o.ownerId===ownerId&&o.cartVersion===version&&Number.isSafeInteger(o.maxTotalPaise)&&o.maxTotalPaise>=0&&o.authorizedAt<=now&&o.expiresAt>now?o.maxTotalPaise:null;
}
export async function getValidatedCart(ownerId:string,session?:ClientSession):Promise<Cart>{
  const cart=await CartModel.findOne({ownerId}).session(session??null).lean<CartRecord|null>();
  if(!cart || !cart.items.length)throw new CartError('CART_EMPTY',422,'Add an item before checkout.');
  return buildCart(ownerId,cart,true,session);
}
export async function addItem(ownerId:string,input:{dishId:string;quantity:number;cartVersion:number}):Promise<Cart>{
  const cart=await ensureCart(ownerId);
  if(cart.version!==input.cartVersion) throw new CartError('CART_VERSION_CONFLICT',409,'Cart changed; refresh and try again.');
  const dish=await DishModel.findOne({id:input.dishId}).lean<Dish|null>(); if(!dish)throw new CartError('NOT_FOUND',404,'Dish not found.');
  if(cart.restaurantId && cart.restaurantId!==dish.restaurant_id)throw new CartError('RESTAURANT_CONFLICT',409,'Cart contains items from another restaurant.');
  const existing=cart.items.find(i=>i.dishId===input.dishId),quantity=(existing?.quantity??0)+input.quantity;
  if(!Number.isInteger(input.quantity)||input.quantity<1||quantity>99)throw new CartError('INVALID_INPUT',400,'Quantity must be between 1 and 99.');
  const items=existing?cart.items.map(i=>i.dishId===input.dishId?{...i,quantity}:i):[...cart.items,{dishId:input.dishId,quantity}];
  return commitItems(ownerId,cart,items,dish.restaurant_id,true);
}

function transferOverride(cart:CartRecord,keep:boolean):BudgetOverride|null {
  const o=cart.override;
  return keep && o && !o.revoked && o.cartVersion===cart.version && o.expiresAt>Date.now() ? {...o,cartVersion:cart.version+1} : null;
}
async function commitItems(ownerId:string,cart:CartRecord,items:CartRecord['items'],restaurantId:string|null,enforce:boolean):Promise<Cart> {
  return commitItemsChecked(ownerId,cart,items,restaurantId,enforce,[]);
}
async function commitItemsChecked(ownerId:string,cart:CartRecord,items:CartRecord['items'],restaurantId:string|null,enforce:boolean,expected:MenuItem[],constraints?:{diet?:Diet;allergens?:string[];maxTotalPaise?:number;maxEtaMinutes?:number}):Promise<Cart> {
  const order:Diet[]=['jain','veg','eggetarian','nonveg'];
  const candidate={...cart,items,restaurantId,orderDiet:order.find(d=>d===cart.orderDiet||d===constraints?.diet)??null,orderAllergens:[...new Set([...(cart.orderAllergens??[]),...(constraints?.allergens??[])])],hardMaxPaise:constraints?.maxTotalPaise===undefined?cart.hardMaxPaise:Math.min(cart.hardMaxPaise??Infinity,constraints.maxTotalPaise),hardMaxEtaMinutes:constraints?.maxEtaMinutes===undefined?cart.hardMaxEtaMinutes:Math.min(cart.hardMaxEtaMinutes??Infinity,constraints.maxEtaMinutes)};
  const write=async(session?:ClientSession)=>{
    if(enforce){
      for(const snapshot of expected){
        const current=await DishModel.findOne({id:snapshot.dishId}).session(session??null).lean<Dish|null>();
        if(!current||current.restaurant_id!==snapshot.restaurantId)throw new CartError('ITEM_UNAVAILABLE',409,'This dish is no longer available.');
        if(current.name!==snapshot.name||current.price*100!==snapshot.pricePaise||current.veg_type!==snapshot.vegType||current.jain_friendly!==snapshot.jainFriendly||current.spice_level!==snapshot.spiceLevel||current.prep_minutes!==snapshot.prepMinutes||JSON.stringify([...current.allergens].sort())!==JSON.stringify([...snapshot.allergens].sort()))throw new CartError('ITEM_CHANGED',409,'This dish has changed. Please review the updated menu before adding it.');
      }
      await buildCart(ownerId,candidate,true,session);
      // A write to the profile in the transaction forces concurrent profile updates
      // to serialize with the restriction check, including transaction retries.
      await User.updateOne({_id:ownerId},{$inc:{checkoutFence:1}},{session});
    }
    const updated=await CartModel.findOneAndUpdate({ownerId,version:cart.version},{$set:{restaurantId,items,orderDiet:candidate.orderDiet,orderAllergens:candidate.orderAllergens,hardMaxPaise:candidate.hardMaxPaise,hardMaxEtaMinutes:candidate.hardMaxEtaMinutes,override:transferOverride(cart,items.length>0)},$inc:{version:1}},{returnDocument:'after',runValidators:true,session}).lean<CartRecord|null>();
    if(!updated)throw new CartError('CART_VERSION_CONFLICT',409,'Cart changed; refresh and try again.');
    return updated;
  };
  const updated=enforce?await mongoose.connection.transaction(session=>write(session)):await write();
  publish({ownerId,name:'cart:updated',data:{version:updated.version}});
  return buildCart(ownerId,updated,false);
}
export async function addRecommendedItems(ownerId:string,input:{cartVersion:number;restaurantId:string;items:MenuItem[];constraints?:{diet?:Diet;allergens?:string[];maxTotalPaise?:number;maxEtaMinutes?:number}}):Promise<Cart>{
  const cart=await ensureCart(ownerId);if(cart.version!==input.cartVersion)throw new CartError('CART_VERSION_CONFLICT',409,'Cart changed; refresh and try again.');
  if(!input.items.length||input.items.length>2||new Set(input.items.map(i=>i.dishId)).size!==input.items.length||input.items.some(i=>i.restaurantId!==input.restaurantId))throw new CartError('INVALID_INPUT',400,'Invalid selected dishes.');
  if(cart.restaurantId&&cart.restaurantId!==input.restaurantId)throw new CartError('RESTAURANT_CONFLICT',409,'Your cart is from another restaurant. Review it before choosing whether to replace it.');
  const items=cart.items.map(i=>({...i}));
  for(const dish of input.items){const existing=items.find(i=>i.dishId===dish.dishId);if(existing){if(existing.quantity>=99)throw new CartError('INVALID_INPUT',400,'The maximum quantity is 99.');existing.quantity++;}else items.push({dishId:dish.dishId,quantity:1});}
  return commitItemsChecked(ownerId,cart,items,input.restaurantId,true,input.items,input.constraints);
}
export async function updateItem(ownerId:string,input:{dishId:string;quantity:number;cartVersion:number}):Promise<Cart>{
  const cart=await ensureCart(ownerId); if(cart.version!==input.cartVersion)throw new CartError('CART_VERSION_CONFLICT',409,'Cart changed; refresh and try again.');
  if(!Number.isInteger(input.quantity)||input.quantity<1||input.quantity>99)throw new CartError('INVALID_INPUT',400,'Quantity must be between 1 and 99.');
  const existing=cart.items.find(i=>i.dishId===input.dishId);if(!existing)throw new CartError('NOT_FOUND',404,'Cart item not found.');
  const items=cart.items.map(i=>i.dishId===input.dishId?{...i,quantity:input.quantity}:i);
  return commitItems(ownerId,cart,items,cart.restaurantId,input.quantity>existing.quantity);
}
export async function removeItem(ownerId:string,input:{dishId:string;cartVersion:number}):Promise<Cart>{
  const cart=await ensureCart(ownerId);if(cart.version!==input.cartVersion)throw new CartError('CART_VERSION_CONFLICT',409,'Cart changed; refresh and try again.');
  if(!cart.items.some(i=>i.dishId===input.dishId))throw new CartError('NOT_FOUND',404,'Cart item not found.');
  const items=cart.items.filter(i=>i.dishId!==input.dishId);return commitItems(ownerId,cart,items,items.length?cart.restaurantId:null,false);
}
export async function clearCart(ownerId:string,cartVersion:number):Promise<Cart>{
  const cart=await ensureCart(ownerId);if(cart.version!==cartVersion)throw new CartError('CART_VERSION_CONFLICT',409,'Cart changed; refresh and try again.');
  return commitItems(ownerId,cart,[],null,false);
}
export async function swapItem(ownerId:string,input:{fromDishId:string;toDishId:string;quantity:number;cartVersion:number}):Promise<Cart>{
  const cart=await ensureCart(ownerId);if(cart.version!==input.cartVersion)throw new CartError('CART_VERSION_CONFLICT',409,'Cart changed; refresh and try again.');
  if(!cart.items.some(i=>i.dishId===input.fromDishId))throw new CartError('NOT_FOUND',404,'Cart item not found.');
  if(!Number.isInteger(input.quantity)||input.quantity<1||input.quantity>99)throw new CartError('INVALID_INPUT',400,'Quantity must be between 1 and 99.');
  const replacement=await DishModel.findOne({id:input.toDishId}).lean<Dish|null>();if(!replacement)throw new CartError('NOT_FOUND',404,'Replacement dish not found.');
  if(replacement.restaurant_id!==cart.restaurantId)throw new CartError('RESTAURANT_CONFLICT',409,'Replacement must be from the current restaurant.');
  const items=cart.items.filter(i=>i.dishId!==input.fromDishId);const existing=items.find(i=>i.dishId===input.toDishId);
  if(existing){existing.quantity+=input.quantity;if(existing.quantity>99)throw new CartError('INVALID_INPUT',400,'Quantity must be between 1 and 99.');}
  else items.push({dishId:input.toDishId,quantity:input.quantity});
  return commitItems(ownerId,cart,items,cart.restaurantId,true);
}
export async function authorizeBudgetOverride(ownerId:string,input:{cartVersion:number;maxTotalPaise:number}):Promise<Cart>{
  const cart=await ensureCart(ownerId);if(cart.version!==input.cartVersion)throw new CartError('CART_VERSION_CONFLICT',409,'Cart changed; refresh and try again.');
  if(!Number.isSafeInteger(input.maxTotalPaise)||input.maxTotalPaise<0)throw new CartError('INVALID_INPUT',400,'Invalid authorized amount.');
  const now=Date.now();
  const override:BudgetOverride={ownerId,cartVersion:cart.version+1,maxTotalPaise:input.maxTotalPaise,authorizedAt:now,expiresAt:now+15*60*1000,revoked:false};
  const updated=await CartModel.findOneAndUpdate({ownerId,version:cart.version},{$set:{override},$inc:{version:1}},{returnDocument:'after',runValidators:true}).lean<CartRecord|null>();
  if(!updated)throw new CartError('CART_VERSION_CONFLICT',409,'Cart changed; refresh and try again.');
  publish({ownerId,name:'cart:updated',data:{version:updated.version}});
  return buildCart(ownerId,updated,false);
}
export async function setConstraints(ownerId:string,input:{cartVersion:number;maxTotalPaise:number|null;maxEtaMinutes:number|null;orderDiet?:Diet|null;orderAllergens?:string[]}):Promise<Cart>{
  const cart=await ensureCart(ownerId);if(cart.version!==input.cartVersion)throw new CartError('CART_VERSION_CONFLICT',409,'Cart changed; refresh and try again.');
  for(const value of [input.maxTotalPaise,input.maxEtaMinutes])if(value!==null&&(!Number.isSafeInteger(value)||value<0))throw new CartError('INVALID_INPUT',400,'Invalid order constraint.');
  const updated=await CartModel.findOneAndUpdate({ownerId,version:cart.version},{$set:{hardMaxPaise:input.maxTotalPaise,hardMaxEtaMinutes:input.maxEtaMinutes,orderDiet:input.orderDiet===undefined?(cart.orderDiet??null):input.orderDiet,orderAllergens:input.orderAllergens??cart.orderAllergens??[],override:null},$inc:{version:1}},{returnDocument:'after',runValidators:true}).lean<CartRecord|null>();
  if(!updated)throw new CartError('CART_VERSION_CONFLICT',409,'Cart changed; refresh and try again.');
  publish({ownerId,name:'cart:updated',data:{version:updated.version}});
  return buildCart(ownerId,updated,false);
}
