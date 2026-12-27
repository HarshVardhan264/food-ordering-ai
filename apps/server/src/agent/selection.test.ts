import { describe, expect, it, vi } from 'vitest';
import type { MenuItem, Recommendation, RestaurantSummary } from '@twiggy/shared';
import type { ToolClient } from './graph';
import { addStoredSelection, ordinal, type StoredOptions } from './selection';

const restaurant:RestaurantSummary={restaurantId:'R001',name:'Test',city:'Delhi',cuisine:'Chinese',rating:4,isOpen:true,priceBand:1,estimatedEtaMinutes:null};
const item:MenuItem={dishId:'D0001',restaurantId:'R001',name:'Test dish',vegType:'veg',jainFriendly:true,spiceLevel:1,allergens:[],pricePaise:10000,prepMinutes:10,rating:4,eligible:true,reasons:[]};
const option:Recommendation={kind:'dish',restaurant,items:[item],totalPaise:10000,cartConflict:false};
const set:StoredOptions={id:'test',expiresAt:Date.now()+60000,request:'show food',options:[option],constraints:{}};
const cart={version:0,restaurantId:null,items:[],address:null,constraints:{diet:'veg',allergens:[],allergyStatus:'known',maxTotalPaise:null,maxEtaMinutes:null,profileBudgetPaise:50000},subtotalPaise:0,feesPaise:0,totalPaise:0,etaMinutes:null};

describe('stored recommendation selection',()=>{
  it.each([['add 1st option',0],['the first one',0],['add option 1',0],['second option',1],['add 2nd option',1]])('parses %s', (text,index)=>expect(ordinal(text)).toBe(index));
  it('reports a menu tool failure without claiming a successful empty search',async()=>{
    const call=vi.fn<ToolClient['call']>().mockImplementation(async name=>name==='view_cart'?{data:{cart},isError:false}:{data:{error:{code:'NOT_FOUND'}},isError:true});
    await expect(addStoredSelection({call},set,'test',0)).rejects.toMatchObject({code:'NOT_FOUND',message:expect.stringMatching(/no longer available/i)});
    expect(call).not.toHaveBeenCalledWith('search_restaurants',expect.anything());
    expect(call).not.toHaveBeenCalledWith('add_recommendation_items',expect.anything());
  });
  it('rejects an expired option before making any tool call',async()=>{
    const call=vi.fn<ToolClient['call']>();await expect(addStoredSelection({call},{...set,expiresAt:0},'test',0)).rejects.toMatchObject({code:'OPTION_STALE'});expect(call).not.toHaveBeenCalled();
  });
});
