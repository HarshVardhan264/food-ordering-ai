import { cartSchema, menuResultSchema, recommendationSchema, type MenuItem, type Recommendation } from '@twiggy/shared';
import type { ToolClient } from './graph';
import type { ExtractedConstraints } from './constraints';

export type StoredOptions={id:string;expiresAt:number;request:string;options:Recommendation[];constraints:ExtractedConstraints};
export class SelectionError extends Error {constructor(readonly code:string,message:string,readonly updated?:MenuItem){super(message);}}
export function ordinal(text:string):number|null {
  const normalized=text.trim().toLowerCase().replace(/[.!?]+$/,'');
  const match=normalized.match(/^(?:(?:please\s+)?(?:add|choose|select)\s+)?(?:the\s+)?(?:(first|1st|second|2nd|third|3rd|fourth|4th)(?:\s+(?:option|one))?|option\s*([1-4]))$/);
  if(!match)return null;
  const key=match[1]??match[2];return ({first:0,'1st':0,'1':0,second:1,'2nd':1,'2':1,third:2,'3rd':2,'3':2,fourth:3,'4th':3,'4':3} as Record<string,number>)[key]??null;
}
const reasons:Record<string,string>={RESTAURANT_CONFLICT:'Your cart is from another restaurant. Would you like to review it before choosing whether to replace it?',CLOSED_RESTAURANT:'This restaurant is currently closed.',CITY_MISMATCH:'This restaurant does not match your saved delivery city.',ALLERGEN_CONFLICT:'This dish conflicts with your allergy restrictions.',UNKNOWN_ALLERGEN:'The catalogue cannot verify one of your declared allergies.',ALLERGY_STATUS_UNKNOWN:'Set your allergy status before adding this dish.',DIET_CONFLICT:'This dish conflicts with your dietary preference.',BUDGET_EXCEEDED:'Adding this dish would exceed your active budget.',ETA_EXCEEDED:'Adding this dish would exceed your delivery-time limit.',ETA_UNAVAILABLE:'A matching delivery address is needed to verify your delivery-time limit.',CART_VERSION_CONFLICT:'Your cart changed. Review it and try again.',ITEM_UNAVAILABLE:'This dish is no longer available.',ITEM_CHANGED:'This dish changed. Review the updated details before adding it.',NOT_FOUND:'The selected restaurant or dish is no longer available.',INVALID_INPUT:'The selection could not be verified.'};
export function toolErrorMessage(code:string){return reasons[code]??'The restaurant service could not complete this request. Please try again.';}
function codeOf(data:unknown){return data&&typeof data==='object'&&'error' in data&&typeof (data as {error?:{code?:unknown}}).error?.code==='string'?(data as {error:{code:string}}).error.code:'TOOL_ERROR';}
function failure(code:string,updated?:MenuItem):never {throw new SelectionError(code,toolErrorMessage(code),updated);}
function sameDetails(a:MenuItem,b:MenuItem){return a.dishId===b.dishId&&a.restaurantId===b.restaurantId&&a.name===b.name&&a.pricePaise===b.pricePaise&&a.vegType===b.vegType&&a.jainFriendly===b.jainFriendly&&a.spiceLevel===b.spiceLevel&&a.prepMinutes===b.prepMinutes&&JSON.stringify([...a.allergens].sort())===JSON.stringify([...b.allergens].sort());}

export async function addStoredSelection(client:ToolClient,set:StoredOptions|null|undefined,setId:string,index:number,itemIndex?:number){
  if(!set||set.id!==setId||Date.now()>=set.expiresAt)throw new SelectionError('OPTION_STALE','These options have expired or were replaced. Please refresh the suggestions.');
  const parsed=recommendationSchema.safeParse(set.options[index]);if(!parsed.success)throw new SelectionError('OPTION_MISSING','That option is not available. Please refresh the suggestions.');
  const selected=parsed.data,items=itemIndex===undefined?selected.items:[selected.items[itemIndex]];
  if(items.some(x=>!x))throw new SelectionError('OPTION_MISSING','That dish is not available in this option. Please refresh the suggestions.');
  const cartResult=await client.call('view_cart',{});if(cartResult.isError)failure(codeOf(cartResult.data));
  const cart=cartResult.data&&typeof cartResult.data==='object'&&'cart' in cartResult.data?cartSchema.safeParse((cartResult.data as {cart:unknown}).cart):null;
  if(!cart?.success)failure('TOOL_ERROR');
  if(cart.data.restaurantId&&cart.data.restaurantId!==selected.restaurant.restaurantId)failure('RESTAURANT_CONFLICT');
  const menuResult=await client.call('get_menu',{restaurantId:selected.restaurant.restaurantId});if(menuResult.isError)failure(codeOf(menuResult.data));
  const menu=menuResultSchema.safeParse(menuResult.data);if(!menu.success)failure('TOOL_ERROR');
  for(const expected of items){
    const actual=menu.data.items.find(i=>i.dishId===expected.dishId);
    if(!actual)failure('ITEM_UNAVAILABLE');
    if(!sameDetails(expected,actual))failure('ITEM_CHANGED',actual);
    if(!actual.eligible)failure(actual.reasons[0]??'TOOL_ERROR',actual);
  }
  const added=await client.call('add_recommendation_items',{restaurantId:selected.restaurant.restaurantId,items,cartVersion:cart.data.version,constraints:set.constraints??{}});
  if(added.isError){
    const code=codeOf(added.data);
    if(code==='ITEM_CHANGED'){
      const fresh=await client.call('get_menu',{restaurantId:selected.restaurant.restaurantId});
      const parsed=menuResultSchema.safeParse(fresh.data);
      const updated=parsed.success?parsed.data.items.find(i=>items.some(expected=>expected.dishId===i.dishId&&!sameDetails(expected,i))):undefined;
      failure(code,updated);
    }
    failure(code);
  }
  const result=added.data&&typeof added.data==='object'&&'cart' in added.data?cartSchema.safeParse((added.data as {cart:unknown}).cart):null;
  if(!result?.success)failure('TOOL_ERROR');
  return {cart:result.data,items};
}
