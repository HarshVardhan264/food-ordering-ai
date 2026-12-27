import { describe, expect, it, vi } from 'vitest';
import type { MenuItem, Recommendation, RestaurantSummary } from '@twiggy/shared';
import { makeGenieGraph, type Planner, type ToolClient } from './graph';

const restaurant=(id:string):RestaurantSummary=>({restaurantId:id,name:`Test ${id}`,city:'Delhi',cuisine:'North Indian',rating:4,isOpen:true,priceBand:2,estimatedEtaMinutes:null});
const dish=(id:string,r:string,name:string,pricePaise:number,overrides:Partial<MenuItem>={}):MenuItem=>({dishId:id,restaurantId:r,name,vegType:'veg',jainFriendly:true,spiceLevel:1,allergens:[],pricePaise,prepMinutes:10,rating:4,eligible:true,reasons:[],...overrides});
const cart={version:0,restaurantId:null,items:[],address:null,constraints:{diet:'veg',allergens:['egg'],allergyStatus:'known',maxTotalPaise:null,maxEtaMinutes:null,profileBudgetPaise:50000},subtotalPaise:0,feesPaise:0,totalPaise:0,etaMinutes:null};
const planner:Planner=async()=>{throw new Error('Discovery should not use the planner');};
function client(menus:{restaurant:RestaurantSummary;items:MenuItem[]}[],currentCart:unknown=cart):ToolClient {
  return {call:vi.fn(async(name,args)=>name==='view_cart'?{data:{cart:currentCart},isError:false}:name==='search_restaurants'?{data:{restaurants:menus.map(m=>m.restaurant),nextCursor:null},isError:false}:name==='get_menu'?{data:menus.find(m=>m.restaurant.restaurantId===args.restaurantId),isError:false}:{data:null,isError:true})};
}

describe('read-only menu recommendations',()=>{
  it('shows matching rice and an eligible same-restaurant accompaniment within the total budget',async()=>{
    const r1=restaurant('R001'),r2=restaurant('R002');
    const menus=[{restaurant:r1,items:[dish('D0001','R001','Jeera Rice',25000),dish('D0002','R001','Dal Makhani',20000),dish('D0003','R001','Egg Curry',10000,{vegType:'egg',allergens:['egg'],eligible:false,reasons:['DIET_CONFLICT']})]},{restaurant:r2,items:[dish('D0004','R002','Lemon Rice',15000)]}];
    const api=client(menus),result=await makeGenieGraph(planner,api).run('I want rice');
    expect(result.message).toContain('Jeera Rice');expect(result.message).toContain('Lemon Rice');expect(result.message).not.toContain('Egg Curry');
    expect(((result as {recommendations?:Recommendation[]}).recommendations??[]).some(x=>x.kind==='meal'&&x.totalPaise===45000&&x.items.every(i=>i.restaurantId===x.restaurant.restaurantId))).toBe(true);
    expect(api.call).not.toHaveBeenCalledWith('add_to_cart',expect.anything());expect(result.preview).toBeNull();
  });
  it('shows one available rice without inventing an accompaniment',async()=>{
    const api=client([{restaurant:restaurant('R001'),items:[dish('D0001','R001','Jeera Rice',25000)]}]);
    const result=await makeGenieGraph(planner,api).run('I want rice');expect(result.message).toContain('Jeera Rice');expect(result.message).toMatch(/could not verify a compatible multi-dish/i);
    expect(((result as {recommendations?:Recommendation[]}).recommendations??[]).every(x=>x.kind==='dish')).toBe(true);
  });
  it('does not invent rice when the menu has none',async()=>{
    const api=client([{restaurant:restaurant('R001'),items:[dish('D0002','R001','Dal Makhani',20000)]}]);
    const result=await makeGenieGraph(planner,api).run('I want rice');expect(result.message).toMatch(/could not find rice/i);
  });
  it('retains distinct rice records even when their names and restaurant match',async()=>{
    const api=client([{restaurant:restaurant('R001'),items:[dish('D0001','R001','Jeera Rice',25000),dish('D0002','R001','Jeera Rice',26000)]}]);
    const result=await makeGenieGraph(planner,api).run('I want rice');expect(result.message).toContain('D0001');expect(result.message).toContain('D0002');
  });
  it('never suggests a combination over the budget or across restaurants',async()=>{
    const api=client([{restaurant:restaurant('R001'),items:[dish('D0001','R001','Jeera Rice',30000),dish('D0002','R001','Dal Makhani',25000)]},{restaurant:restaurant('R002'),items:[dish('D0003','R002','Dal Makhani',10000)]}]);
    const result=await makeGenieGraph(planner,api).run('I want rice');expect(result.message).toMatch(/could not verify a compatible multi-dish/i);
    expect(((result as {recommendations?:Recommendation[]}).recommendations??[]).every(x=>x.kind==='dish')).toBe(true);
  });
  it('compares recorded spice levels and asks when the reference is ambiguous',async()=>{
    const api=client([{restaurant:restaurant('R001'),items:[dish('D0001','R001','Spicy Curry',15000,{spiceLevel:4}),dish('D0002','R001','Mild Curry',15000,{spiceLevel:1})]}]);
    const graph=makeGenieGraph(planner,api);
    const result=await graph.run('something less spicy',[{role:'assistant',content:'Try Spicy Curry D0001.'}]);
    expect(result.message).toContain('Mild Curry');expect(result.message).not.toContain('Spicy Curry');
    const ambiguous=await graph.run('something less spicy',[{role:'assistant',content:'Try D0001 or D0002.'}]);expect(ambiguous.message).toMatch(/which dish/i);
  });
});

describe('answering a proposed restaurant search',()=>{
  const question='Royal Point 3 does not serve jeera rice. Would you like to search for a different restaurant that offers jeera rice?';
  const history=[{role:'user' as const,content:'Spicy under ₹300'},{role:'user' as const,content:'add jeera rice too my cart'},{role:'assistant' as const,content:question}];
  const occupied={...cart,restaurantId:'R003',items:[{dishId:'D0053',name:'Chilli Paneer',quantity:1,unitPricePaise:18400,lineTotalPaise:18400,declaredAllergens:[]}],constraints:{...cart.constraints,allergens:['gluten'],maxTotalPaise:30000,profileBudgetPaise:39991},subtotalPaise:18400,totalPaise:18400};
  const menus=[{restaurant:{...restaurant('R003'),name:'Royal Point 3'},items:[dish('D0053','R003','Chilli Paneer',18400)]},{restaurant:{...restaurant('R033'),name:'Tadka Express 33'},items:[dish('D0805','R033','Jeera Rice',23100,{eligible:false,reasons:['RESTAURANT_CONFLICT']}),dish('D0806','R033','Egg Fried Rice',10000,{vegType:'egg',allergens:['egg'],eligible:false,reasons:['RESTAURANT_CONFLICT','DIET_CONFLICT']})]},{restaurant:{...restaurant('R034'),name:'Other Kitchen',cuisine:'Chinese'},items:[dish('D0850','R034','Jeera Rice',24000,{eligible:false,reasons:['RESTAURANT_CONFLICT']})]}];
  it.each(['yes','yeah sure'])('searches exact eligible dishes without mutating the occupied cart for %s',async answer=>{
    const api=client(menus,occupied),plan=vi.fn<Planner>();
    const result=await makeGenieGraph(plan,api).run(answer,history,{selectedCity:'Delhi'});
    const recs=(result as {recommendations?:Recommendation[]}).recommendations??[];
    expect(recs.length).toBeGreaterThan(0);expect(recs.flatMap(x=>x.items).every(x=>/^Jeera Rice/i.test(x.name)&&x.pricePaise<=30000&&!x.allergens.includes('gluten'))).toBe(true);
    expect(recs.some(x=>x.restaurant.cuisine==='Chinese')).toBe(true);expect(recs.every(x=>x.cartConflict)).toBe(true);
    expect(result.message).toMatch(/cart remains unchanged/i);expect(result.preview).toBeNull();expect(plan).not.toHaveBeenCalled();
    expect(api.call).toHaveBeenCalledWith('search_restaurants',{city:'Delhi'});
    expect(vi.mocked(api.call).mock.calls.every(([name])=>!['add_to_cart','add_recommendation_items','tighten_order_constraints','preview_order'].includes(name))).toBe(true);
    expect(occupied.items).toHaveLength(1);
  });
  it.each([['empty cart',cart],['occupied cart',occupied]])('reports a genuine no-match result with %s without inventing another rice dish',async(_label,currentCart)=>{
    const api=client([{restaurant:restaurant('R033'),items:[dish('D0806','R033','Lemon Rice',20000)]}],currentCart);
    const result=await makeGenieGraph(vi.fn<Planner>(),api).run('yes',history);
    expect(result.message).toMatch(/could not find jeera rice/i);expect(result.message).not.toContain('Lemon Rice');expect(result.preview).toBeNull();
  });
  it('explains a selected-city mismatch rather than weakening delivery restrictions',async()=>{
    const api=client([{restaurant:{...restaurant('R034'),city:'Mumbai'},items:[dish('D0850','R034','Jeera Rice',24000,{eligible:false,reasons:['RESTAURANT_CONFLICT','CITY_MISMATCH']})]}],occupied);
    const result=await makeGenieGraph(vi.fn<Planner>(),api).run('yes',history,{selectedCity:'Mumbai'});
    expect(result.message).toMatch(/selected city.*saved delivery city/i);expect(api.call).toHaveBeenCalledWith('search_restaurants',{city:'Mumbai'});
  });
  it('reports a menu error instead of claiming that the dish does not exist',async()=>{
    const call=vi.fn<ToolClient['call']>().mockImplementation(async name=>name==='view_cart'?{data:{cart:occupied},isError:false}:name==='search_restaurants'?{data:{restaurants:[restaurant('R033')],nextCursor:null},isError:false}:{data:{error:{code:'TOOL_ERROR'}},isError:true});
    const result=await makeGenieGraph(vi.fn<Planner>(),{call}).run('yes',history);
    expect(result.message).toMatch(/could not check all restaurant menus/i);expect(result.message).not.toMatch(/could not find jeera rice/i);
  });
  it.each([['no',/won’t search/i],['maybe',/should i search/i]])('does not search or modify the cart for %s',async(answer,expected)=>{
    const api=client(menus,occupied),plan=vi.fn<Planner>();const result=await makeGenieGraph(plan,api).run(answer,history);
    expect(result.message).toMatch(expected);expect(api.call).not.toHaveBeenCalled();expect(plan).not.toHaveBeenCalled();
  });
  it('treats agreement to review the cart as review, not permission to replace it',async()=>{
    const api=client(menus,occupied),plan=vi.fn<Planner>();
    const result=await makeGenieGraph(plan,api).run('yes',[{role:'assistant',content:'Your existing cart remains unchanged; choosing a different restaurant requires reviewing it first. Would you like to review your cart before choosing a different restaurant?'}]);
    expect(result.message).toMatch(/cart is unchanged/i);expect(api.call).not.toHaveBeenCalled();expect(plan).not.toHaveBeenCalled();
  });
  it('preserves the original restaurant exclusion after an ambiguous answer is clarified',async()=>{
    const api=client(menus,occupied),graph=makeGenieGraph(vi.fn<Planner>(),api);
    const first=await graph.run('maybe',history);
    const result=await graph.run('yes',[...history,{role:'user',content:'maybe'},{role:'assistant',content:first.message}],{selectedCity:'Delhi'});
    const recs=(result as {recommendations?:Recommendation[]}).recommendations??[];
    expect(recs.length).toBeGreaterThan(0);expect(recs.every(r=>r.restaurant.restaurantId!=='R003')).toBe(true);
  });
});


describe('light dinner combos',()=>{
 const recs=(result:unknown)=>((result as {recommendations?:Recommendation[]}).recommendations??[]);
 it('finds a non-rice combo, states the light assumption, and leaves the cart unchanged',async()=>{
  const api=client([{restaurant:{...restaurant('R001'),estimatedEtaMinutes:20},items:[dish('D0001','R001','Tomato Soup',20000),dish('D0002','R001','Garden Salad',18000)]}]);
  const result=await makeGenieGraph(planner,api).run('find a light dinner combo under ₹500');const meal=recs(result).find(r=>r.kind==='meal');
  expect(meal?.totalPaise).toBe(38000);expect(meal?.items.map(i=>i.dishId)).toEqual(['D0001','D0002']);expect(result.message).toMatch(/subjective.*spice/i);expect(result.message).toMatch(/nutrition or portion/i);expect(result.message).toMatch(/declared allergens/i);expect(result.message).toMatch(/₹0 simulated fees/);expect(result.message).toMatch(/restaurant search estimate 20 min; see the card for the selected dish or meal estimate/i);expect(api.call).not.toHaveBeenCalledWith('add_to_cart',expect.anything());expect(result.preview).toBeNull();
 });
 it('rejects a combo exceeding the total budget and labels single alternatives',async()=>{
  const api=client([{restaurant:restaurant('R001'),items:[dish('D0001','R001','Tomato Soup',30000),dish('D0002','R001','Garden Salad',25000)]}]);const result=await makeGenieGraph(planner,api).run('find a dinner combo under ₹500');expect(recs(result).every(r=>r.kind==='dish')).toBe(true);expect(result.message).toMatch(/single-dish options/i);expect(result.message).toMatch(/1 restaurants checked/i);
 });
 it('checks the full bounded scope, including a valid combo beyond the first batch',async()=>{
  const menus=Array.from({length:17},(_,i)=>{const id=`R${String(i+1).padStart(3,'0')}`;return {restaurant:restaurant(id),items:i===12?[dish('D0001',id,'Tomato Soup',20000),dish('D0002',id,'Garden Salad',18000)]:[dish(`D${String(100+i).padStart(4,'0')}`,id,'Jeera Rice',10000)]};});const api=client(menus);const result=await makeGenieGraph(planner,api).run('find a dinner combo under 500');expect(recs(result).find(r=>r.kind==='meal')?.restaurant.restaurantId).toBe('R013');expect(vi.mocked(api.call).mock.calls.filter(([name])=>name==='get_menu')).toHaveLength(17);
 });
 it('reports the actual checked scope when no compatible combo exists',async()=>{
  const menus=Array.from({length:3},(_,i)=>{const id=`R00${i+1}`;return {restaurant:restaurant(id),items:[dish(`D000${i+1}`,id,'Jeera Rice',10000)]};});const result=await makeGenieGraph(planner,client(menus)).run('find a dinner combo');expect(result.message).toMatch(/3 restaurants checked/i);expect(recs(result).every(r=>r.kind==='dish')).toBe(true);
 });
 it('respects explicit mildness but does not treat light as a hard spice restriction',async()=>{
  const api=client([{restaurant:restaurant('R001'),items:[dish('D0001','R001','Tomato Soup',18000,{spiceLevel:4}),dish('D0002','R001','Garden Salad',15000,{spiceLevel:1})]}]);const light=await makeGenieGraph(planner,api).run('find a light dinner combo');expect(recs(light).some(r=>r.kind==='meal')).toBe(true);expect(light.message).toMatch(/4\/5 or higher/i);const mild=await makeGenieGraph(planner,api).run('find a mild dinner combo');expect(recs(mild).every(r=>r.items.every(i=>i.spiceLevel<=2))).toBe(true);expect(recs(mild).every(r=>r.kind!=='meal')).toBe(true);
 });
 it('checks diet and allergens on every item',async()=>{
  const api=client([{restaurant:restaurant('R001'),items:[dish('D0001','R001','Tomato Soup',10000),dish('D0002','R001','Egg Salad',10000,{allergens:['egg'],vegType:'egg'}),dish('D0003','R001','Garden Salad',10000)]}]);const result=await makeGenieGraph(planner,api).run('find a dinner combo');const meal=recs(result).find(r=>r.kind==='meal');expect(meal?.items.map(i=>i.dishId)).toEqual(['D0001','D0003']);expect(recs(result).flatMap(r=>r.items).every(i=>i.vegType==='veg'&&!i.allergens.includes('egg'))).toBe(true);
 });
});
