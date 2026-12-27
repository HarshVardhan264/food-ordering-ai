import { cartSchema, menuResultSchema, searchResultSchema, type Cart, type MenuItem, type MenuResult, type Recommendation, type RestaurantSummary } from '@twiggy/shared';
import { checkDish } from '../guardrails/policy';
import { contextualBudget, extractConstraints } from './constraints';
import type { HistoryEntry, Observation, ToolClient } from './graph';

type Trace=(event:{tool:'view_cart'|'search_restaurants'|'get_menu';status:'started'|'completed'|'error'})=>void;
const browse=/\b(?:show(?:\s+me)?|suggest|recommend|find|explore|browse|what(?:'s| is| are)|give\s+(?:me\s+)?options|list|crav(?:e|ing))\b/i;
const mutation=/\b(?:add|put|remove|delete|swap|replace|clear|checkout|place|buy|order)\b/i;
export function isDiscovery(request:string,history:HistoryEntry[]):boolean {
  if(/\b(?:give|show|list)\s+(?:me\s+)?(?:some\s+)?options\b/i.test(request)&&history.some(h=>h.role==='assistant'&&/restaurant/i.test(h.content)))return true;
  if(browse.test(request)&&/\b(?:don't|do not|never)\b.{0,30}\b(?:add|order|buy|put)\b/i.test(request))return true;
  if(/^\s*(?:what|which|where)\b.*\border\b/i.test(request))return true;
  if(/\bget\s+me\s+(?:some\s+)?(?:options|suggestions|recommendations)\b/i.test(request))return true;
  if(/\bsurprise\s+me\b|\bi\s+(?:want|would like)\s+(?:some\s+)?(?:rice|chapati|roti|naan|bread|paratha)\b/i.test(request))return true;
  if(/\b(?:less spicy|milder)\b/i.test(request))return true;
  if(/\b(?:combo|combination)\b/i.test(request)&&!mutation.test(request))return true;
  if(/\btell\s+me\b/i.test(request)&&/\b(?:dishes|dish|food|restaurants?|options|protein)\b/i.test(request))return true;
  if(contextualBudget(request,history)!==undefined&&!mutation.test(request)&&(/\b(?:budget|max|maximum|upt|upto|up\s+to|under|below|less than|at most)\b|₹/i.test(request)||/^\s*\d+(?:\.\d{1,2})?\s*[.!]?\s*$/.test(request)))return true;
  return browse.test(request)&&!mutation.test(request);
}
type Option={item:MenuItem;restaurant:RestaurantSummary;conflict:boolean};
function constraintsFor(text:string,history:HistoryEntry[],resetIndex?:number){
  const parsed=[...history.map((h,i)=>{const p=extractConstraints(h.content);if(h.role!=='user')return {constraints:{}};if(resetIndex!==undefined&&i<resetIndex)delete p.constraints.maxTotalPaise;return p;}),extractConstraints(text)];
  return {diets:parsed.flatMap(p=>p.constraints.diet?[p.constraints.diet]:[]),allergens:[...new Set(parsed.flatMap(p=>p.constraints.allergens??[]))],
    max:Math.min(...parsed.flatMap(p=>p.constraints.maxTotalPaise===undefined?[]:[p.constraints.maxTotalPaise]),Infinity),
    eta:Math.min(...parsed.flatMap(p=>p.constraints.maxEtaMinutes===undefined?[]:[p.constraints.maxEtaMinutes]),Infinity)};
}
const staple=(name:string)=>/\b(?:rice|chapati|roti|naan|paratha|bread)\b/i.test(name);
const side=(name:string)=>/\b(?:vegetable|veg|paneer|dal|curry|salad|chole|bhaji|makhani|masala|manchurian|egg)\b/i.test(name)&&!staple(name);
// Use only identifiable food types; names do not establish portions or nutrition.
const soup=(name:string)=>/\b(?:soup|broth)\b/i.test(name);
const salad=(name:string)=>/\b(?:salad|raita)\b/i.test(name);
const savoury=(name:string)=>/\b(?:momos?|dumplings?|tikka|kebab|patt(?:y|ies)|sandwich|roll|wrap|idli|dosa|uttapam|noodles?|pasta|stir[ -]?fry)\b/i.test(name);
const compatible=(one:string,two:string)=>
  (staple(one)&&side(two))||(staple(two)&&side(one))||
  (soup(one)&&(salad(two)||savoury(two)))||(soup(two)&&(salad(one)||savoury(one)))||
  (salad(one)&&savoury(two))||(salad(two)&&savoury(one));
const price=(amount:number)=>`₹${(amount/100).toFixed(2)}`;
function eta(r:RestaurantSummary){return r.estimatedEtaMinutes===null?'delivery estimate depends on your address':`restaurant search estimate ${r.estimatedEtaMinutes} min; see the card for the selected dish or meal estimate`;}
function remaining(cart:Cart,restaurantId:string,max:number,authorizedBudgetPaise?:number){
  const profile=cart.constraints.profileBudgetPaise===null?Infinity:Math.max(cart.constraints.profileBudgetPaise,authorizedBudgetPaise??0);
  const cap=Math.min(max,profile,cart.constraints.maxTotalPaise??Infinity);
  return cap-(cart.restaurantId===restaurantId?cart.totalPaise:0);
}

export async function discover(request:string,history:HistoryEntry[],client:ToolClient,trace:Trace,options:{authorizedBudgetPaise?:number;budgetResetIndex?:number;selectedCity?:string;exactDishName?:string;excludedRestaurantName?:string}={}){
  const exactQuery=request.match(/^Find only ([\p{L}\p{N} '\-]{2,80}) at restaurants(?: except ([^\r\n]{1,80}))?$/iu);
  if(exactQuery&&!options.exactDishName)options={...options,exactDishName:exactQuery[1],...(exactQuery[2]?{excludedRestaurantName:exactQuery[2]}:{})};
  const observations:Observation[]=[];
  const call=async(name:'view_cart'|'search_restaurants'|'get_menu',args:Record<string,unknown>)=>{
    trace({tool:name,status:'started'});
    try{const result=await client.call(name,args);trace({tool:name,status:result.isError?'error':'completed'});observations.push({name,data:result.data,isError:result.isError,args});return result;}
    catch{trace({tool:name,status:'error'});return {data:null,isError:true};}
  };
  const fail=(message:string)=>({message,preview:null,observations});
  const viewed=await call('view_cart',{});
  const cartData=viewed.data&&typeof viewed.data==='object'&&'cart' in viewed.data?cartSchema.safeParse((viewed.data as {cart:unknown}).cart):null;
  if(viewed.isError||!cartData?.success)return fail('I could not check your cart and dietary preferences. Please try again.');
  const cart=cartData.data,restrictions=constraintsFor(request,history,options.budgetResetIndex);
  const contextual=contextualBudget(request,history);if(contextual!==undefined)restrictions.max=Math.min(restrictions.max,contextual);
  if(Number.isFinite(restrictions.eta))return fail('I cannot verify dish-specific delivery times for your requested limit right now. Please review your delivery address or try again.');
  const previous=history.filter(h=>h.role==='user').at(-1)?.content??'';
  const lessSpicy=/\b(?:less spicy|milder)\b/i.test(request);
  const previousIds=new Set([...(history.filter(h=>h.role==='assistant').at(-1)?.content??'').matchAll(/\bD\d{4}\b/g)].map(m=>m[0]));
  if(lessSpicy&&previousIds.size!==1)return fail('Which dish would you like a less spicy option than?');
  const context=contextual!==undefined?`${history.filter(h=>h.role==='user').slice(-3).map(h=>h.content).join(' ')} ${request}`:/\boptions\b/i.test(request)||lessSpicy?`${previous} ${request}`:request;
  const base=context.match(/\b(?:rice|chapati|roti|naan|paratha|bread)\b/i)?.[0].toLowerCase();
  const wantsPair=!options.exactDishName&&!/\bonly\b/i.test(request)&&(!!base||/\bdinner\b|\bmeal\b|\bcombos?\b/i.test(context));
  const cuisines=options.exactDishName?[]:[...(/\bchinese\b/i.test(context)?['Chinese']:[]),...(/\bstreet\s*food\b/i.test(context)?['Street Food']:[])];
  const searches=cuisines.length?cuisines:[undefined];
  const restaurants:RestaurantSummary[]=[];let failures=0;
  for(const cuisine of searches){
    const result=await call('search_restaurants',{...(options.selectedCity?{city:options.selectedCity}:{}),...(cuisine?{cuisine}:{})});
    const parsed=searchResultSchema.safeParse(result.data);
    if(result.isError||!parsed.success){failures++;continue;}
    for(const r of parsed.data.restaurants)if(!restaurants.some(x=>x.restaurantId===r.restaurantId))restaurants.push(r);
  }
  if(!restaurants.length)return fail(failures?'I could not complete the restaurant search. Please try again.':options.exactDishName?`I could not find an open restaurant matching your city and restrictions for ${options.exactDishName}. Would you like to try another dish?`:wantsPair?'I could not find a complete meal within your current city and restrictions. Would you like to try another cuisine?':'I could not find restaurants matching your current city and restrictions. Would you like to try another cuisine?');
  const candidates:Option[]=[];const named:{item:MenuItem;restaurant:RestaurantSummary}[]=[];let menuErrors=0;let reference:MenuItem|undefined;let cityMismatch=false;
  // Fixed bound avoids repeated and unbounded catalogue calls; disclose partial coverage.
  const pool=restaurants.filter(r=>!options.excludedRestaurantName||r.name.toLowerCase()!==options.excludedRestaurantName.toLowerCase());
  const selected=pool.slice(0,options.exactDishName||wantsPair?50:12);
  const mild=/\b(?:mild|not spicy|low spice|less spicy|milder)\b/i.test(context);
  const light=/\blight\b/i.test(context);
  const choosePair=():[Option,Option]|undefined=>{
    const ordered=light?[...candidates].sort((a,b)=>a.item.spiceLevel-b.item.spiceLevel):candidates;
    for(const one of ordered){
      if(base&&!new RegExp(`\\b${base}\\b`,'i').test(one.item.name))continue;
      if(wantsJeera&&!/\bjeera\s+rice\b/i.test(one.item.name))continue;
      for(const two of ordered){
        if(two.restaurant.restaurantId!==one.restaurant.restaurantId||two.item.dishId===one.item.dishId||two.item.name.toLowerCase()===one.item.name.toLowerCase())continue;
        if(!compatible(one.item.name,two.item.name))continue;
        if(one.item.pricePaise+two.item.pricePaise>remaining(cart,one.restaurant.restaurantId,restrictions.max,options.authorizedBudgetPaise))continue;
        return [one,two];
      }
    }
  };
  const wantsJeera=/\bjeera\s+rice\b/i.test(context);
  let checked=0;
  // Fetch every restaurant in the bounded search scope concurrently in small batches.
  for(let start=0;start<selected.length;start+=4){
   const batch=selected.slice(start,start+4);
   const results=await Promise.all(batch.map(r=>call('get_menu',{restaurantId:r.restaurantId})));
   for(let i=0;i<batch.length;i++){
    const r=batch[i],result=results[i];checked++;
    const parsed=menuResultSchema.safeParse(result.data);
    if(result.isError||!parsed.success){menuErrors++;continue;}
    const menu:MenuResult=parsed.data;
    for(const item of menu.items){
      if(lessSpicy&&previousIds.has(item.dishId))reference=item;
      const base=item.name.replace(/\s*\([^)]*\)\s*$/,'').trim();
      if(options.exactDishName&&base.toLowerCase()!==options.exactDishName.toLowerCase())continue;
      if(item.reasons.includes('CITY_MISMATCH'))cityMismatch=true;
      if(base.length>=5&&context.toLowerCase().includes(base.toLowerCase()))named.push({item,restaurant:r});
      const conflict=cart.restaurantId!==null&&cart.restaurantId!==r.restaurantId;
      if(item.reasons.some(reason=>reason!=='RESTAURANT_CONFLICT')||(!item.eligible&&!conflict))continue;
      if(!checkDish(item,[...(cart.constraints.diet?[cart.constraints.diet]:[]),...restrictions.diets],[...cart.constraints.allergens,...restrictions.allergens]).ok)continue;
      if(mild&&item.spiceLevel>2)continue;
      if(item.pricePaise>remaining(cart,r.restaurantId,restrictions.max,options.authorizedBudgetPaise))continue;
      candidates.push({item,restaurant:r,conflict});
    }
   }
  }
  if(lessSpicy){
    if(!reference)return fail('I could not verify the spice level of that dish. Which dish should I compare?');
    const milder=candidates.filter(c=>c.item.spiceLevel<reference!.spiceLevel);
    candidates.splice(0,candidates.length,...milder);
    if(!candidates.length)return fail('I could not find a less spicy eligible dish in the menus checked. Would you like another cuisine?');
  }
  if(!options.exactDishName&&!lessSpicy&&!wantsPair&&named.length){
    const ids=new Set(named.map(x=>x.item.dishId)),matching=candidates.filter(c=>ids.has(c.item.dishId));
    if(!matching.length){
      const allergy=named.find(x=>x.item.reasons.includes('ALLERGEN_CONFLICT')||(!checkDish(x.item,restrictions.diets,restrictions.allergens).ok&&x.item.allergens.some(a=>restrictions.allergens.includes(a))));
      if(allergy){const allergens=allergy.item.allergens.filter(a=>cart.constraints.allergens.includes(a)||restrictions.allergens.includes(a));return fail(`${allergy.item.name} at ${allergy.restaurant.name} lists ${allergens.join(', ')||'an allergen'} that conflicts with your allergy restriction. Would you like another dish?`);}
      if(named.some(x=>x.item.reasons.includes('DIET_CONFLICT')||!checkDish(x.item,restrictions.diets,[]).ok))return fail('The matching dish conflicts with your dietary restriction. Would you like another dish?');
      if(named.some(x=>x.item.reasons.includes('BUDGET_EXCEEDED')||x.item.pricePaise>remaining(cart,x.restaurant.restaurantId,restrictions.max,options.authorizedBudgetPaise)))return fail('The matching dish exceeds your active budget. Would you like a different dish within that budget?');
      return fail('I could not verify that dish under your current restrictions in the menus checked. Would you like another dish?');
    }
    candidates.splice(0,candidates.length,...matching);
  }
  const singles=options.exactDishName?candidates:base?candidates.filter(c=>new RegExp(`\\b${base}\\b`,'i').test(c.item.name)):candidates;
  if(options.exactDishName&&!singles.length){
    if(menuErrors)return fail('I could not check all restaurant menus. Please retry the search.');
    if(cityMismatch)return fail('The selected city does not match your saved delivery city. Update your delivery address to explore eligible dishes there.');
    return fail(`I could not find ${options.exactDishName} matching your restrictions in the restaurants checked. Would you like to try another dish?`);
  }
  if(base&&!singles.length)return fail(`I could not find ${base} matching your restrictions in the menus checked. Would you like to try another dish?`);
  const pair=wantsPair?choosePair():undefined;
  const lines:string[]=[];
  const notes:string[]=[];
  const note=(value:string)=>{lines.push(value);notes.push(value);};
  const recommendations:Recommendation[]=[];
  if(light)note('“Light” is subjective, so I prioritized lower listed spice levels; the catalogue does not provide nutrition or portion sizes.');
  if(/\bhigh[ -]?protein\b/i.test(context))note('The catalogue has no protein values, so I cannot verify which dishes are high in protein.');
  if(pair){const [a,b]=pair;const total=a.item.pricePaise+b.item.pricePaise;recommendations.push({kind:'meal',restaurant:a.restaurant,items:[a.item,b.item],totalPaise:total,cartConflict:a.conflict});const labels=(item:MenuItem)=>`${item.vegType}${item.jainFriendly?', Jain-friendly':''}; declared allergens: ${item.allergens.join(', ')||'none listed'}`;const cartNote=cart.restaurantId===a.restaurant.restaurantId&&cart.totalPaise?` If both were added, the existing cart total would be ${price(cart.totalPaise+total)}.`:'';lines.push(`Option ${recommendations.length} — Meal at ${a.restaurant.name}${a.conflict?' (different from your current cart)':''}: ${a.item.name} (${a.item.dishId}) ${price(a.item.pricePaise)} [${labels(a.item)}] + ${b.item.name} (${b.item.dishId}) ${price(b.item.pricePaise)} [${labels(b.item)}] = ${price(total)} (₹0 simulated fees); ${eta(a.restaurant)}.${cartNote}`);notes.push('Meal totals include ₹0 in simulated fees.');if(cartNote)notes.push(cartNote.trim());}
  else if(wantsPair)note(wantsJeera?`I could not verify jeera rice and a suitable vegetable dish together at one restaurant within your restrictions${restaurants.length>selected.length?' among the restaurants checked':''}.`:`I could not verify a compatible multi-dish combination from the available dish names within your restrictions among the ${checked} restaurants checked.`);
  if(singles.length)lines.push('Other single-dish options:');
  const used=new Set<string>();
  const orderedSingles=light?[...singles].sort((a,b)=>a.item.spiceLevel-b.item.spiceLevel):singles;
  const prioritized=[...cuisines.flatMap(cuisine=>{const option=orderedSingles.find(c=>c.restaurant.cuisine===cuisine);return option?[option]:[];}),...orderedSingles];
  const chosen:Option[]=[],limit=/\bsurprise\s+me\b/i.test(request)?1:3;
  for(const c of prioritized){if(used.has(c.restaurant.restaurantId))continue;used.add(c.restaurant.restaurantId);chosen.push(c);if(chosen.length>=limit)break;}
  for(const c of prioritized){if(chosen.length>=limit)break;if(!chosen.some(x=>x.item.dishId===c.item.dishId))chosen.push(c);}
  for(const c of chosen){recommendations.push({kind:'dish',restaurant:c.restaurant,items:[c.item],totalPaise:c.item.pricePaise,cartConflict:c.conflict});lines.push(`Option ${recommendations.length} — ${c.restaurant.name}${c.conflict?' (different from your current cart)':''}: ${c.item.name} (${c.item.dishId}), ${price(c.item.pricePaise)}; spice ${c.item.spiceLevel}/5; ${eta(c.restaurant)}.`);}
  if(light&&[...(pair??[]),...chosen].some(c=>c.item.spiceLevel>=4))note('Some options have a listed spice level of 4/5 or higher; “light” does not necessarily mean mild.');
  if(!candidates.length){
    if(menuErrors)return fail('I could not load enough menus to check suitable dishes. Please retry.');
    return fail(`I could not find ${mild?'mild ':''}eligible dishes within your current restrictions among the ${checked} restaurants checked.${pool.length>checked?' The search limit was reached.':''} Would you like to try another cuisine?`);
  }
  if(failures||menuErrors)note('Some catalogue results could not be loaded; please retry for more options.');
  if(pool.length>checked)note(`I checked ${checked} of ${pool.length} matching restaurants${pair?' before finding a combo':'; the search limit was reached'}.${pair?'':' Try a narrower restaurant or cuisine to search further.'}`);
  if(cart.restaurantId&&candidates.some(c=>c.conflict))note('Your existing cart remains unchanged; choosing a different restaurant requires reviewing it first.');
  else note('These are suggestions; your cart has not changed.');
  if(wantsPair&&!pair)note('Would you like one of these single dishes instead?');
  else if(cart.restaurantId&&candidates.some(c=>c.conflict))note('Would you like to review your cart before choosing a different restaurant?');
  const cardText=notes.join('\n\n');
  return {...fail(lines.join('\n')),recommendations,cardText};
}
