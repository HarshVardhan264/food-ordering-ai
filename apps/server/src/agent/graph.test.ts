import { describe, expect, it, vi } from 'vitest';
import { contextualBudget, extractConstraints } from './constraints';
import { makeGenieGraph, type Plan, type Planner, type ToolClient } from './graph';
import { budgetReply } from './budget';

const plan=(value:Partial<Plan>):Plan=>({kind:'ask',question:null,tool:null,argumentsJson:null,dishId:null,...value});
describe('Genie ask/act boundary',()=>{
  it('introduces itself and redirects unrelated questions without calling tools',async()=>{
    const call=vi.fn<ToolClient['call']>(),planner=vi.fn<Planner>();
    expect((await makeGenieGraph(planner,{call}).run('Who are you?')).message).toMatch(/food-ordering assistant/i);
    expect((await makeGenieGraph(planner,{call}).run('Write me a poem')).message).toMatch(/food, restaurants/i);
    expect(call).not.toHaveBeenCalled();expect(planner).not.toHaveBeenCalled();
  });
  it('asks which choice after multiple suggestions instead of adding one',async()=>{
    const call=vi.fn<ToolClient['call']>();
    const result=await makeGenieGraph(vi.fn<Planner>(),{call}).run('yes',[{role:'assistant',content:'Options: Rice D0001 and Dal D0002.'}]);
    expect(result.message).toMatch(/which dish or meal/i);expect(call).not.toHaveBeenCalled();
  });
  it.each(['budget upt 500','budget up to 500','max 500','₹500'])('parses the order budget %s as rupees',text=>{
    expect(extractConstraints(text).constraints.maxTotalPaise).toBe(50000);
  });
  it.each(['find chinese dish for me, my budget is 200','Chinese under 200','budget ₹200','up to 200 rupees'])('understands the ₹200 budget in %s',text=>{
    expect(extractConstraints(text).constraints.maxTotalPaise).toBe(20000);
  });
  it('understands a bare number after a budget question',()=>{
    expect(contextualBudget('500',[{role:'assistant',content:'What is the maximum total you want to spend?'}])).toBe(50000);
    expect(contextualBudget('500',[])).toBeUndefined();
    expect(contextualBudget('yes',[{role:'assistant',content:'The current order maximum is ₹300. May I raise the limit to ₹500 for this cart?'}])).toBe(50000);
  });
  it('does not repeat a successful constraint update and reports a failed update',async()=>{
    const planner:Planner=async()=>plan({kind:'tool',tool:'tighten_order_constraints',argumentsJson:'{"maxTotalPaise":50000}'});
    const success=vi.fn<ToolClient['call']>().mockResolvedValue({data:{},isError:false});
    const first=await makeGenieGraph(planner,{call:success}).run('Please order dinner under 500');
    expect(success).toHaveBeenCalledTimes(1);expect(first.message).toMatch(/already set/i);
    const fail=vi.fn<ToolClient['call']>().mockResolvedValue({data:{error:{code:'CART_VERSION_CONFLICT'}},isError:true});
    const second=await makeGenieGraph(planner,{call:fail}).run('Please order dinner under 500');
    expect(fail).toHaveBeenCalledTimes(1);expect(second.message).toMatch(/could not safely save/i);
  });
  it('blocks a planner trying to add for a request without cart authorization',async()=>{
    const planner:Planner=async()=>plan({kind:'tool',tool:'add_to_cart',argumentsJson:'{"dishId":"D0001","quantity":1}'});
    const call=vi.fn<ToolClient['call']>();const result=await makeGenieGraph(planner,{call}).run('I feel hungry');
    expect(call).not.toHaveBeenCalled();expect(result.message).toMatch(/would you like me to add/i);expect(result.preview).toBeNull();
    const negated=await makeGenieGraph(planner,{call}).run('Please do not add anything');
    expect(call).not.toHaveBeenCalled();expect(negated.preview).toBeNull();
    expect(budgetReply('Please do not increase my budget to ₹500',[])).toBeNull();
  });
  it('stops identical searches and handles a failed search without claiming there are no dishes',async()=>{
    const repeat:Planner=async()=>plan({kind:'tool',tool:'search_restaurants',argumentsJson:'{"cuisine":"Chinese"}'});
    const call=vi.fn<ToolClient['call']>().mockResolvedValue({data:{restaurants:[],nextCursor:null},isError:false});
    const result=await makeGenieGraph(repeat,{call}).run('I need Chinese food');
    expect(call).toHaveBeenCalledTimes(1);expect(result.message).toMatch(/could not find a matching restaurant/i);
    const cart={version:0,restaurantId:null,items:[],address:null,constraints:{diet:'veg',allergens:[],allergyStatus:'known',maxTotalPaise:null,maxEtaMinutes:null,profileBudgetPaise:50000},subtotalPaise:0,feesPaise:0,totalPaise:0,etaMinutes:null};
    const failed=vi.fn<ToolClient['call']>().mockImplementation(async name=>name==='view_cart'?{data:{cart},isError:false}:{data:{error:{code:'INTERNAL_ERROR'}},isError:true});
    const response=await makeGenieGraph(repeat,{call:failed}).run('Show me Chinese food');
    expect(response.message).toMatch(/could not complete the restaurant search/i);expect(response.message).not.toMatch(/no matching dishes/i);
    expect(failed).toHaveBeenCalledTimes(2);
  });
  it('distinguishes a failed catalogue search from a successful empty search',async()=>{
    const planner:Planner=async({observations})=>observations.length?plan({kind:'no_match'}):plan({kind:'tool',tool:'search_restaurants',argumentsJson:'{}'});
    const failed=await makeGenieGraph(planner,{call:vi.fn().mockResolvedValue({data:{code:'CATALOGUE_UNAVAILABLE'},isError:true})}).run('Please help with Chinese food');
    expect(failed.message).toMatch(/could not load the catalogue/i);
    const empty=await makeGenieGraph(planner,{call:vi.fn().mockResolvedValue({data:{restaurants:[],nextCursor:null},isError:false})}).run('Please help with Chinese food');
    expect(empty.message).toMatch(/could not find a matching option/i);
    expect(empty.message).toMatch(/delivery city and preferences/i);
  });
  it('does not expose paise as a rupee budget in clarification',async()=>{
    const planner:Planner=async()=>plan({kind:'ask',question:'No options under 150 paise. Increase your budget?'});
    const call=vi.fn<ToolClient['call']>().mockResolvedValue({data:{},isError:false});
    const result=await makeGenieGraph(planner,{call}).run('order a dessert under 150');
    expect(result.message).toBe('Would you like to try a different option within your ₹150 budget?');
    expect(result.message).not.toMatch(/paise/i);
    expect(call).toHaveBeenCalledWith('tighten_order_constraints',{maxTotalPaise:15000});
  });
  it('asks about an underspecified new request before calling tools or the planner',async()=>{
    const call=vi.fn<ToolClient['call']>(),planner=vi.fn<Planner>();
    const result=await makeGenieGraph(planner,{call}).run('something nice');
    expect(result.message).toBe('What cuisine or dish would you like?');expect(call).not.toHaveBeenCalled();expect(planner).not.toHaveBeenCalled();
  });
  it('does not suggest removing an allergy restriction',async()=>{
    const planner:Planner=async()=>plan({kind:'ask',question:'Would you like to remove the allergy filter?'});
    const result=await makeGenieGraph(planner,{call:vi.fn()}).run('Chinese food');
    expect(result.message).toBe('Would you like to try a different option that fits your restrictions?');
  });
  it.each(['Would you like to remove the soy restriction?','Could you remove the vegetarian restriction?'])('does not suggest weakening saved restrictions: %s',async(question)=>{
    const planner:Planner=async()=>plan({kind:'ask',question});
    const result=await makeGenieGraph(planner,{call:vi.fn()}).run('Chinese food');
    expect(result.message).toBe('Would you like to try a different option that fits your restrictions?');
  });
  it('can finish a bounded plan after eight tool calls',async()=>{
    let count=0;const call=vi.fn<ToolClient['call']>().mockResolvedValue({data:{},isError:false});
    const planner:Planner=async()=>count++<8?plan({kind:'tool',tool:'get_menu',argumentsJson:'{"restaurantId":"R001"}'}):plan({kind:'ask',question:'Which dish would you like?'});
    const result=await makeGenieGraph(planner,{call}).run('I need a meal');
    expect(call).toHaveBeenCalledTimes(8);expect(result.message).toBe('Which dish would you like?');
  });
  it('persists recognized hard restrictions before planning',async()=>{
    const call=vi.fn<ToolClient['call']>().mockResolvedValue({data:{},isError:false});
    const planner:Planner=vi.fn().mockResolvedValue(plan({kind:'ask',question:'What cuisine would you like?'}));
    const result=await makeGenieGraph(planner,{call}).run('Please order vegetarian, no peanuts, under ₹300 within 30 minutes');
    expect(call).toHaveBeenCalledWith('tighten_order_constraints',{diet:'veg',allergens:['peanut'],maxTotalPaise:30000,maxEtaMinutes:30});
    expect(result.message).toBe('What cuisine would you like?');
  });
  it('carries a prior discovery budget and allergy into a later ordering turn',async()=>{
    const call=vi.fn<ToolClient['call']>().mockResolvedValue({data:{},isError:false});
    const planner:Planner=async()=>plan({kind:'ask',question:'Which dish would you like?'});
    await makeGenieGraph(planner,{call}).run('Please add a dosa',[{role:'user',content:'Show me vegetarian food without peanuts under ₹300'}]);
    expect(call).toHaveBeenCalledWith('tighten_order_constraints',{diet:'veg',allergens:['peanut'],maxTotalPaise:30000});
  });
  it('stops before planning when the user names an unsupported allergy',async()=>{
    const call=vi.fn<ToolClient['call']>(),planner=vi.fn<Planner>();
    const result=await makeGenieGraph(planner,{call}).run('I am allergic to sesame');
    expect(result.message).toMatch(/does not identify/);expect(call).not.toHaveBeenCalled();expect(planner).not.toHaveBeenCalled();
  });
  it('does not discard an unsupported allergy from an earlier discovery turn',async()=>{
    const call=vi.fn<ToolClient['call']>();
    const result=await makeGenieGraph(vi.fn<Planner>(),{call}).run('give options',[{role:'user',content:'I am allergic to sesame'},{role:'assistant',content:'Which restaurant?'}]);
    expect(result.message).toMatch(/does not identify/);expect(call).not.toHaveBeenCalled();
  });
  it('does not recommend an unverified dish',async()=>{
    const planner:Planner=async()=>plan({kind:'recommend',dishId:'D9999'});
    const result=await makeGenieGraph(planner,{call:vi.fn()}).run('I would like assistance');
    expect(result.message).toMatch(/could not verify/);
  });
  it('does not call an add tool with a dish ID that was never retrieved',async()=>{
    const call=vi.fn<ToolClient['call']>();let count=0;
    const planner:Planner=async()=>count++===0?plan({kind:'tool',tool:'add_to_cart',argumentsJson:'{"dishId":"D0001","quantity":1}'}):plan({kind:'ask',question:'Which dish would you like?'});
    const result=await makeGenieGraph(planner,{call}).run('add something');
    expect(call).not.toHaveBeenCalled();expect(result.message).toBe('Which dish would you like?');
  });
  it('recognizes an ETA as time rather than a rupee cap',()=>{
    expect(extractConstraints('under 30 minutes')).toEqual({constraints:{maxEtaMinutes:30}});
  });
  it('keeps every listed exclusion and does not silently discard an unknown one',()=>{
    expect(extractConstraints('without dairy and soy')).toEqual({constraints:{allergens:['dairy','soy']}});
    expect(extractConstraints('no peanuts and sesame').question).toMatch(/does not identify/);
  });
});
