import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createHash } from 'node:crypto';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import type { Server } from 'node:http';
import { createServer, type AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { io as socketClient } from 'socket.io-client';
import { createApp } from './app';
import { AddressModel, CartModel, ConfirmationModel, ConversationModel, DishModel, FeedbackModel, MessageModel, mongoose, OrderEventModel, OrderModel, RestaurantModel, User } from './db/models';
import { seedDataset } from './db/seed';
import { issueToken, verifyToken } from './auth/token';
import { acknowledgeHighValue, placeOrder } from './checkout/service';
import { advanceDueOrders } from './orders/service';
import { attachRealtime } from './realtime/socket';
import { connectGenieTools } from './agent/mcp-client';
import { makeGenieGraph, type Plan, type Planner } from './agent/graph';
import { estimateEta } from './eta/eta';

const secret='test-only-secret-at-least-32-characters-long';
let mongo:MongoMemoryReplSet;
let httpServer:Server;
let realtime:ReturnType<typeof attachRealtime>;
const scriptedPlanner:Planner=async({request:input,observations})=>{
  const step=(tool:Plan['tool'],args:Record<string,unknown>):Plan=>({kind:'tool',question:null,tool,argumentsJson:JSON.stringify(args),dishId:null});
  if(!observations.some(o=>o.name==='get_menu'))return step('get_menu',{restaurantId:'R001'});
  if(!observations.some(o=>o.name==='add_to_cart'&&!o.isError))return step('add_to_cart',{dishId:'D0001',quantity:input.includes('six')?6:1});
  return step('preview_order',{});
};
const app=createApp({jwtSecret:secret,agent:{planner:scriptedPlanner,mcpUrl:()=>new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`)}});
beforeAll(async()=>{
  process.env.MONGOMS_DOWNLOAD_DIR ??= fileURLToPath(new URL('../../../node_modules/.cache/mongodb-memory-server/',import.meta.url));
  process.env.MONGOMS_VERSION ??= '7.0.24';
  mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri());
  await User.init();
  await AddressModel.init();
  await CartModel.init();
  await ConfirmationModel.init();
  await OrderModel.init();
  await OrderEventModel.init();
  await FeedbackModel.init();
  await ConversationModel.init();
  await MessageModel.init();
  await seedDataset();
  httpServer=await new Promise<Server>(resolve=>{const server=app.listen(0,'127.0.0.1',()=>resolve(server));});
  realtime=attachRealtime(httpServer,{jwtSecret:secret});
},120000);
afterAll(async()=>{if(realtime)await realtime.close();else if(httpServer)await new Promise<void>((resolve,reject)=>httpServer.close(err=>err?reject(err):resolve()));await mongoose.disconnect(); if(mongo) await mongo.stop();},30000);

async function optionFixture(city='Bengaluru',text='i want rice'){
  const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city,budget:5000}).expect(200)).body.token;
  const claims=verifyToken(token,secret),auth={Authorization:`Bearer ${issueToken(claims.sub,'firstParty',secret,claims.sessionId)}`};
  const id=(await request(app).post('/api/conversations').set(auth).expect(201)).body.conversationId;
  const turn=await request(app).post(`/api/conversations/${id}/messages`).set(auth).send({text}).expect(200);
  const payload=turn.text.split('\n').filter((line:string)=>line.startsWith('data: ')).map((line:string)=>JSON.parse(line.slice(6))).find((data:{optionSetId?:string})=>data.optionSetId);
  expect(payload?.recommendations?.length).toBeGreaterThan(1);
  return {id,auth,owner:claims.sub,payload:payload as {optionSetId:string;recommendations:{kind:string;restaurant:{restaurantId:string};items:{dishId:string;name:string;pricePaise:number;allergens:string[]}[]}[]}};
}

describe('persistent backend foundation',()=>{
  it('exposes liveness and database readiness without credentials',async()=>{
    expect((await request(app).get('/api/health/live').expect(200)).body).toEqual({status:'ok'});
    expect((await request(app).get('/api/health/ready').expect(200)).body).toEqual({status:'ready'});
  });
  it('seeds the original IDs idempotently',async()=>{
    expect(await seedDataset()).toEqual({restaurants:120,dishes:3000});
    expect(await seedDataset()).toEqual({restaurants:120,dishes:3000});
  },120000);
  it('reports an unseeded catalogue as unavailable instead of an empty match',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Delhi',budget:500}).expect(200)).body.token;
    const exists=vi.spyOn(RestaurantModel,'exists').mockResolvedValueOnce(null);
    try {
      const response=await request(app).get('/api/restaurants?city=Delhi').set('Authorization',`Bearer ${token}`).expect(503);
      expect(response.body.error.code).toBe('CATALOGUE_UNAVAILABLE');
    }finally{exists.mockRestore();}
  });
  it('uses real MCP menus for read-only dinner suggestions with combined budget and allergy checks',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:['peanut'],city:'Delhi',budget:1000}).expect(200)).body.token;
    const owner=verifyToken(token,secret).sub;
    const connection=await connectGenieTools(new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),token);
    try{
      const planner:Planner=async()=>{throw new Error('Discovery should not call the planner');};
      const before=await connection.client.call('view_cart',{});
      expect(await CartModel.exists({ownerId:owner})).toBeNull();
      const result=await makeGenieGraph(planner,connection.client).run('Show me vegetarian dishes for dinner under ₹800.');
      const after=await connection.client.call('view_cart',{});
      expect(await CartModel.exists({ownerId:owner})).toBeNull();
      expect(after.data).toEqual(before.data);expect(result.preview).toBeNull();
      expect(result.observations.some(o=>['add_to_cart','preview_order','tighten_order_constraints'].includes(o.name))).toBe(false);
      expect(result.message).toMatch(/Meal at/);
      const meal=result.message.split('\n')[0],ids=[...meal.matchAll(/D\d{4}/g)].map(m=>m[0]);expect(ids).toHaveLength(2);
      const menus=result.observations.filter(o=>o.name==='get_menu'&&!o.isError).map(o=>o.data as {restaurant:{restaurantId:string};items:{dishId:string;vegType:string;allergens:string[];pricePaise:number;eligible:boolean}[]});
      const selected=ids.map(id=>menus.flatMap(m=>m.items.map(i=>({...i,restaurantId:m.restaurant.restaurantId}))).find(i=>i.dishId===id)!);
      expect(selected.every(d=>d.eligible&&d.vegType==='veg'&&!d.allergens.includes('peanut'))).toBe(true);
      expect(selected[0].restaurantId).toBe(selected[1].restaurantId);
      expect(selected[0].pricePaise+selected[1].pricePaise).toBeLessThanOrEqual(80000);
      const overBudget=menus.flatMap(m=>m.items).filter(i=>['D0055','D0051'].includes(i.dishId));
      expect(overBudget).toHaveLength(2);expect(overBudget.reduce((sum,item)=>sum+item.pricePaise,0)).toBe(50800);
      const capped=await makeGenieGraph(planner,connection.client).run('Show me vegetarian dinner under ₹500.');
      const mealLine=capped.message.split('\n').find(line=>line.includes('Meal at'));
      expect(!!mealLine&&mealLine.includes('D0055')&&mealLine.includes('D0051')).toBe(false);
      if(mealLine)expect(Number(mealLine.match(/ = ₹(\d+(?:\.\d+)?)/)?.[1])).toBeLessThanOrEqual(500);
      const cheap=await makeGenieGraph(planner,connection.client).run('Show me vegetarian dinner under ₹150.');
      expect(cheap.message).toMatch(/could not verify a compatible multi-dish/i);
      expect(cheap.message).toMatch(/₹/);expect((await connection.client.call('view_cart',{})).data).toEqual(before.data);
    }finally{await connection.close();}
  },60000);
  it('explains an actual allergen conflict and an unavailable Jain meal under ₹500',async()=>{
    const make=async(diet:'veg'|'jain',allergens:string[])=>{
      const token=(await request(app).post('/api/eval/token').send({diet,allergens,city:'Delhi',budget:500}).expect(200)).body.token;
      return connectGenieTools(new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),token);
    };
    const planner:Planner=async()=>{throw new Error('Discovery should not call the planner');};
    const allergy=await make('veg',['peanut']);
    try{const result=await makeGenieGraph(planner,allergy.client).run('Show me Bhel Puri');expect(result.message).toMatch(/Bhel Puri.*peanut.*allergy/i);expect((await allergy.client.call('view_cart',{})).data).toMatchObject({cart:{items:[]}});}finally{await allergy.close();}
    const jain=await make('jain',['dairy','gluten','soy','peanut','tree_nut','egg','shellfish']);
    try{const result=await makeGenieGraph(planner,jain.client).run('Show me Jain dinner under ₹500');expect(result.message).toMatch(/could not verify a compatible multi-dish/i);expect(result.message).toMatch(/single dishes/i);expect((await jain.client.call('view_cart',{})).data).toMatchObject({cart:{items:[]}});}finally{await jain.close();}
  },60000);
  it('handles restaurant-choice follow-ups and two interests without changing an existing cart',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Delhi',budget:1000}).expect(200)).body.token;
    const connection=await connectGenieTools(new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),token);
    try{
      const added=await connection.client.call('add_to_cart',{dishId:'D0201',quantity:1});expect(added.isError).toBe(false);
      const before=await connection.client.call('view_cart',{}),planner:Planner=async()=>{throw new Error('Discovery should not call the planner');};
      const history=[{role:'user' as const,content:'and vegetable dish with this jeera rice'},{role:'assistant' as const,content:'Which restaurant would you like to order the jeera rice and vegetable dish from?'}];
      const options=await makeGenieGraph(planner,connection.client).run('give options',history);
      expect(options.message).toMatch(/Meal at.*Jeera Rice.*\+/i);expect(options.message).toMatch(/different restaurant.*reviewing/i);expect(options.preview).toBeNull();
      const craving=await makeGenieGraph(planner,connection.client).run('I have craving for Chinese, street food.');
      const searches=craving.observations.filter(o=>o.name==='search_restaurants');
      expect(searches).toHaveLength(2);expect(searches.map(o=>o.args?.cuisine)).toEqual(['Chinese','Street Food']);
      expect(craving.message).toContain('D050');
      expect(craving.message).toMatch(/D\d{4}/);expect((await connection.client.call('view_cart',{})).data).toEqual(before.data);
      const emptyToken=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Delhi',budget:1000}).expect(200)).body.token;
      const empty=await connectGenieTools(new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),emptyToken);
      try{const initial=await empty.client.call('view_cart',{}),response=await makeGenieGraph(planner,empty.client).run('I have craving for Chinese, street food.');expect(response.message).toMatch(/D\d{4}/);expect((await empty.client.call('view_cart',{})).data).toEqual(initial.data);}finally{await empty.close();}
    }finally{await connection.close();}
  },60000);
  it('answers the actual jeera-rice search question through MCP without changing the existing cart',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:['gluten'],city:'Delhi',budget:399.91}).expect(200)).body.token;
    const claims=verifyToken(token,secret),owner=claims.sub,auth={Authorization:`Bearer ${issueToken(owner,'firstParty',secret,claims.sessionId)}`};
    const connection=await connectGenieTools(new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),token);
    const history=[{role:'user' as const,content:'Spicy under ₹300'},{role:'user' as const,content:'add jeera rice too my cart'},{role:'assistant' as const,content:'Royal Point 3 does not serve jeera rice. Would you like to search for a different restaurant that offers jeera rice?'}];
    try{
      expect((await connection.client.call('tighten_order_constraints',{maxTotalPaise:30000})).isError).toBe(false);
      expect((await connection.client.call('add_to_cart',{dishId:'D0053',quantity:1})).isError).toBe(false);
      const before=await connection.client.call('view_cart',{}),calls:{name:string;args:Record<string,unknown>}[]=[];
      const tools={call:async(name:Parameters<typeof connection.client.call>[0],args:Record<string,unknown>)=>{calls.push({name,args});return connection.client.call(name,args);}};
      const planner=vi.fn<Planner>();const result=await makeGenieGraph(planner,tools).run('yeah sure',history,{selectedCity:'Delhi'});
      expect(planner).not.toHaveBeenCalled();expect(calls.filter(c=>c.name==='search_restaurants')).toEqual([{name:'search_restaurants',args:{city:'Delhi'}}]);
      expect(calls.every(c=>!['add_to_cart','add_recommendation_items','tighten_order_constraints','preview_order'].includes(c.name))).toBe(true);
      const recs=(result as {recommendations?:import('@twiggy/shared').Recommendation[]}).recommendations??[];
      expect(recs.length).toBeGreaterThan(0);expect(recs.every(r=>r.cartConflict&&r.restaurant.city==='Delhi'&&r.restaurant.restaurantId!=='R003'&&r.items.every(i=>/^Jeera Rice(?:\s*\(|$)/i.test(i.name)&&i.vegType==='veg'&&!i.allergens.includes('gluten')&&i.pricePaise<=30000))).toBe(true);
      expect(recs.flatMap(r=>r.items).some(i=>i.dishId==='D0805')).toBe(true);
      expect((await connection.client.call('view_cart',{})).data).toEqual(before.data);expect(result.preview).toBeNull();expect(await OrderModel.countDocuments({ownerId:owner})).toBe(0);
      const id=(await request(app).post('/api/conversations').set(auth).expect(201)).body.conversationId;
      await ConversationModel.updateOne({_id:id},{$set:{stateVersion:3}});
      await MessageModel.insertMany(history.map((m,index)=>({ownerId:owner,conversationId:id,sequence:index+1,...m})));
      const reply=await request(app).post(`/api/conversations/${id}/messages`).set(auth).send({text:'yeah sure',city:'Delhi'}).expect(200);
      expect(reply.text).toContain('optionSetId');expect(reply.text).not.toContain('Which restaurant would you like to explore?');
      const event=reply.text.split('\n').filter((line:string)=>line.startsWith('data: ')).map((line:string)=>JSON.parse(line.slice(6))).find((data:{optionSetId?:string})=>data.optionSetId);
      expect(event.recommendations.every((r:{estimatedEtaMinutes:number|null})=>typeof r.estimatedEtaMinutes==='number')).toBe(true);
      expect((await connection.client.call('view_cart',{})).data).toEqual(before.data);
      const select=await request(app).post(`/api/conversations/${id}/messages`).set(auth).send({text:'add 1st option',city:'Delhi'}).expect(200);
      expect(select.text).toMatch(/another restaurant/i);expect((await connection.client.call('view_cart',{})).data).toEqual(before.data);
      const review=await request(app).post(`/api/conversations/${id}/messages`).set(auth).send({text:'yes',city:'Delhi'}).expect(200);
      expect(review.text).toMatch(/cart is unchanged/i);expect((await connection.client.call('view_cart',{})).data).toEqual(before.data);
    }finally{await connection.close();}
  },60000);
  it('records an explicitly agreed budget increase for this cart without changing saved preferences',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:['peanut'],city:'Delhi',budget:400}).expect(200)).body.token;
    const claims=verifyToken(token,secret),owner=claims.sub,auth={Authorization:`Bearer ${issueToken(owner,'firstParty',secret,claims.sessionId)}`};
    const first=(await request(app).get('/api/cart').set(auth).expect(200)).body.cart;
    await request(app).post('/api/cart/constraints').set(auth).send({cartVersion:first.version,maxTotalPaise:30000,maxEtaMinutes:null}).expect(200);
    const id=(await request(app).post('/api/conversations').set(auth).expect(201)).body.conversationId;
    await ConversationModel.updateOne({_id:id},{$set:{stateVersion:2}});
    await MessageModel.insertMany([{ownerId:owner,conversationId:id,sequence:1,role:'user',content:'Show me vegetarian dinner under ₹300.'},{ownerId:owner,conversationId:id,sequence:2,role:'assistant',content:'Would you like to adjust your budget constraints?'}]);
    const turn=await request(app).post(`/api/conversations/${id}/messages`).set(auth).send({text:'yah sure budget upt 500'}).expect(200);
    expect(turn.text).toContain('Maximum for this order is ₹500.');expect(turn.text).not.toContain('What is the maximum total');
    expect(turn.text).not.toContain('"tool":"add_to_cart"');expect(turn.text).not.toContain('event: checkpoint');
    const after=(await request(app).get('/api/cart').set(auth).expect(200)).body.cart;
    expect(after.items).toEqual([]);expect(after.constraints).toMatchObject({maxTotalPaise:50000,profileBudgetPaise:40000,diet:'veg',allergens:['peanut']});
    const profile=(await request(app).get('/api/profile').set(auth).expect(200)).body.profile;expect(profile.budgetPaise).toBe(40000);
    const record=await CartModel.findOne({ownerId:owner}).lean<{version:number;override:{cartVersion:number;maxTotalPaise:number}|null}>();
    expect(record?.override).toMatchObject({cartVersion:record?.version,maxTotalPaise:50000});
    const menu=(await request(app).get('/api/restaurants/R009/menu').set(auth).expect(200)).body;
    expect(menu.items.find((x:{dishId:string})=>x.dishId==='D0205')).toMatchObject({eligible:true,pricePaise:40900});
    const connection=await connectGenieTools(new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),issueToken(owner,'agent',secret,claims.sessionId));
    try{
      const duplicate=await connection.client.call('tighten_order_constraints',{maxTotalPaise:50000});expect(duplicate.isError).toBe(false);
      const stable=await CartModel.findOne({ownerId:owner}).lean<{version:number;override:{cartVersion:number}|null}>();expect(stable?.version).toBe(record?.version);expect(stable?.override?.cartVersion).toBe(stable?.version);
      const add=await connection.client.call('add_to_cart',{dishId:'D0205',quantity:1});expect(add.isError).toBe(false);
    }finally{await connection.close();}
  },60000);
  it('accepts a bare amount after a budget question without adding dishes',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Delhi',budget:1000}).expect(200)).body.token;
    const claims=verifyToken(token,secret),owner=claims.sub,auth={Authorization:`Bearer ${issueToken(owner,'firstParty',secret,claims.sessionId)}`};
    const id=(await request(app).post('/api/conversations').set(auth).expect(201)).body.conversationId;
    await ConversationModel.updateOne({_id:id},{$set:{stateVersion:2}});
    await MessageModel.insertMany([{ownerId:owner,conversationId:id,sequence:1,role:'user',content:'Show me vegetarian dinner.'},{ownerId:owner,conversationId:id,sequence:2,role:'assistant',content:'What is the maximum total you want to spend?'}]);
    const turn=await request(app).post(`/api/conversations/${id}/messages`).set(auth).send({text:'500'}).expect(200);
    expect(turn.text).toContain('Maximum for this order is ₹500.');expect(turn.text).not.toContain('event: checkpoint');
    const cart=(await request(app).get('/api/cart').set(auth).expect(200)).body.cart;expect(cart.constraints.maxTotalPaise).toBe(50000);expect(cart.items).toEqual([]);
  },60000);
  it('finds eligible Chinese dishes for the exact budget-is-200 request without adding items',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:['gluten'],city:'Delhi',budget:1000}).expect(200)).body.token;
    const claims=verifyToken(token,secret),auth={Authorization:`Bearer ${issueToken(claims.sub,'firstParty',secret,claims.sessionId)}`};
    const id=(await request(app).post('/api/conversations').set(auth).expect(201)).body.conversationId;
    const turn=await request(app).post(`/api/conversations/${id}/messages`).set(auth).send({text:'find chinese dish for me, my budget is 200'}).expect(200);
    expect(turn.text).not.toContain('What is the maximum total');expect(turn.text).toContain('₹200');expect(turn.text).not.toContain('event: checkpoint');
    const payload=turn.text.split('\n').filter((line:string)=>line.startsWith('data: ')).map((line:string)=>JSON.parse(line.slice(6))).find((data:{optionSetId?:string})=>data.optionSetId);
    expect(payload?.recommendations?.length).toBeGreaterThan(0);
    const frames=turn.text.trim().split('\n\n').map((block:string)=>{
      const [event,data]=block.split('\n');return {name:event.slice(7),data:JSON.parse(data.slice(6))};
    });
    const deltas=frames.filter(frame=>frame.name==='delta');
    expect(deltas.length).toBeGreaterThan(1);
    expect(frames[0].data.text).toContain('₹200');
    expect(frames.at(-1)?.name).toBe('done');
    expect(deltas.at(-1)?.data.cardText).toContain('your cart has not changed');
    expect(deltas.at(-1)?.data.cardText).not.toContain('restaurant search estimate');
    const transcript=await request(app).get(`/api/conversations/${id}`).set(auth).expect(200);
    expect(deltas.map(frame=>frame.data.text).join('')).toBe(transcript.body.messages.at(-1).content);
    for(const option of payload.recommendations){expect(option.restaurant.cuisine).toBe('Chinese');expect(option.totalPaise).toBeLessThanOrEqual(20000);}
    const cart=(await request(app).get('/api/cart').set(auth).expect(200)).body.cart;expect(cart.items).toEqual([]);expect(cart.constraints.maxTotalPaise).toBe(20000);
  },60000);
  it.each([[0,'add 1st option'],[1,'add option 2']])('adds exactly the selected stored option %s through MCP',async(index,utterance)=>{
    const f=await optionFixture(),chosen=f.payload.recommendations[index];
    const result=await request(app).post(`/api/conversations/${f.id}/messages`).set(f.auth).send({text:utterance}).expect(200);
    expect(result.text).toContain('add_recommendation_items');expect(result.text).not.toContain('event: checkpoint');
    const cart=(await request(app).get('/api/cart').set(f.auth).expect(200)).body.cart;
    expect(cart.restaurantId).toBe(chosen.restaurant.restaurantId);
    expect(cart.items.map((x:{dishId:string})=>x.dishId).sort()).toEqual(chosen.items.map(x=>x.dishId).sort());
    expect(cart.items.every((x:{quantity:number})=>x.quantity===1)).toBe(true);expect(await OrderModel.countDocuments({ownerId:f.owner})).toBe(0);
  },60000);
  it('computes the selected meal ETA using actual preparation times and the delivery location',async()=>{
    const f=await optionFixture(),option=f.payload.recommendations[0];
    const restaurant=await RestaurantModel.findOne({id:option.restaurant.restaurantId}).lean<{lat:number;lng:number}|null>();
    const dishes=await DishModel.find({id:{$in:option.items.map(x=>x.dishId)}}).lean<{prep_minutes:number}[]>();
    const expected=estimateEta({restaurant:{lat:restaurant!.lat,lon:restaurant!.lng},address:{lat:12.96801,lon:77.5871},prepMinutes:dishes.map(d=>d.prep_minutes)});
    expect(option).toMatchObject({estimatedEtaMinutes:expected,etaContext:'selection'});
  },60000);
  it('does not partially add a meal when one selected dish changes',async()=>{
    const f=await optionFixture(),meal=f.payload.recommendations[0];expect(meal.items).toHaveLength(2);
    const item=meal.items[1],original=await DishModel.findOne({id:item.dishId}).lean<{price:number}|null>();
    try{
      await DishModel.updateOne({id:item.dishId},{$set:{price:original!.price+1}});
      const result=await request(app).post(`/api/conversations/${f.id}/messages`).set(f.auth).send({text:'add 1st option'}).expect(200);
      expect(result.text).toMatch(/changed/i);expect((await request(app).get('/api/cart').set(f.auth).expect(200)).body.cart.items).toEqual([]);
      expect(await OrderModel.countDocuments({ownerId:f.owner})).toBe(0);
    }finally{await DishModel.updateOne({id:item.dishId},{$set:{price:original!.price}});}
  },60000);
  it('atomically rejects a meal when each item fits but the combined cart total exceeds the limit',async()=>{
    const f=await optionFixture(),meal=f.payload.recommendations[0];expect(meal.items).toHaveLength(2);
    const cap=Math.max(...meal.items.map(item=>item.pricePaise));expect(meal.items.reduce((sum,item)=>sum+item.pricePaise,0)).toBeGreaterThan(cap);
    await request(app).post('/api/cart/constraints').set(f.auth).send({cartVersion:0,maxTotalPaise:cap,maxEtaMinutes:null}).expect(200);
    const response=await request(app).post(`/api/conversations/${f.id}/messages`).set(f.auth).send({text:'add 1st option'}).expect(200);
    expect(response.text).toMatch(/budget/i);expect((await request(app).get('/api/cart').set(f.auth).expect(200)).body.cart.items).toEqual([]);
    expect(await OrderModel.countDocuments({ownerId:f.owner})).toBe(0);
  },60000);
  it('refreshes expired ordinal choices rather than adding an old option',async()=>{
    const f=await optionFixture();await ConversationModel.updateOne({_id:f.id},{$set:{'recommendationSet.expiresAt':0}});
    const response=await request(app).post(`/api/conversations/${f.id}/messages`).set(f.auth).send({text:'the first one'}).expect(200);
    expect(response.text).toMatch(/expired|replaced/i);expect(response.text).toContain('optionSetId');
    expect((await request(app).get('/api/cart').set(f.auth).expect(200)).body.cart.items).toEqual([]);
  },60000);
  it('refreshes legacy text-only options instead of guessing their missing stored IDs',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:['gluten'],city:'Delhi',budget:500}).expect(200)).body.token;
    const claims=verifyToken(token,secret),owner=claims.sub,auth={Authorization:`Bearer ${issueToken(owner,'firstParty',secret,claims.sessionId)}`};
    const id=(await request(app).post('/api/conversations').set(auth).expect(201)).body.conversationId;
    await ConversationModel.updateOne({_id:id},{$set:{stateVersion:2}});
    await MessageModel.insertMany([{ownerId:owner,conversationId:id,role:'user',sequence:1,content:'i want rice'},{ownerId:owner,conversationId:id,role:'assistant',sequence:2,content:'Meal at Royal Point 3: Schezwan Fried Rice (Regular) (D0062) and Chilli Paneer (D0053).'}]);
    const response=await request(app).post(`/api/conversations/${id}/messages`).set(auth).send({text:'add 1st option'}).expect(200);
    expect(response.text).toMatch(/no longer available|expired/i);expect(response.text).toContain('optionSetId');
    expect((await request(app).get('/api/cart').set(auth).expect(200)).body.cart.items).toEqual([]);
  },60000);
  it('rejects changed prices, closure, and stale option sets without changing the cart',async()=>{
    const f=await optionFixture(),choice=f.payload.recommendations[0],item=choice.items[0],restaurantId=choice.restaurant.restaurantId;
    const payload={optionSetId:f.payload.optionSetId,optionIndex:0,itemIndex:0};
    const original=await DishModel.findOne({id:item.dishId}).lean<{price:number}|null>();expect(original).not.toBeNull();
    try{
      await DishModel.updateOne({id:item.dishId},{$set:{price:original!.price+1}});
      const changed=await request(app).post(`/api/conversations/${f.id}/recommendation-items`).set(f.auth).send(payload).expect(409);
      expect(changed.body.error).toMatchObject({code:'ITEM_CHANGED',updated:{dishId:item.dishId,pricePaise:(original!.price+1)*100}});
      await DishModel.updateOne({id:item.dishId},{$set:{price:original!.price}});
      await RestaurantModel.updateOne({id:restaurantId},{$set:{is_open:false}});
      const closed=await request(app).post(`/api/conversations/${f.id}/recommendation-items`).set(f.auth).send(payload).expect(409);
      expect(closed.body.error.code).toBe('CLOSED_RESTAURANT');
      await RestaurantModel.updateOne({id:restaurantId},{$set:{is_open:true}});
      await ConversationModel.updateOne({_id:f.id},{$set:{'recommendationSet.expiresAt':0}});
      const stale=await request(app).post(`/api/conversations/${f.id}/recommendation-items`).set(f.auth).send(payload).expect(409);expect(stale.body.error.code).toBe('OPTION_STALE');
      expect((await request(app).get('/api/cart').set(f.auth).expect(200)).body.cart.items).toEqual([]);
    }finally{await DishModel.updateOne({id:item.dishId},{$set:{price:original!.price}});await RestaurantModel.updateOne({id:restaurantId},{$set:{is_open:true}});}
  },60000);
  it('keeps stored recommendation actions isolated to the conversation owner',async()=>{
    const a=await optionFixture(),b=await optionFixture();
    await request(app).post(`/api/conversations/${a.id}/recommendation-items`).set(b.auth).send({optionSetId:a.payload.optionSetId,optionIndex:0,itemIndex:0}).expect(404);
    expect((await request(app).get('/api/cart').set(a.auth).expect(200)).body.cart.items).toEqual([]);
    expect((await request(app).get('/api/cart').set(b.auth).expect(200)).body.cart.items).toEqual([]);
  },60000);
  it('does not apply simultaneous card requests twice while an action is in progress',async()=>{
    const f=await optionFixture(),body={optionSetId:f.payload.optionSetId,optionIndex:0,itemIndex:0};
    const [a,b]=await Promise.all([request(app).post(`/api/conversations/${f.id}/recommendation-items`).set(f.auth).send(body),request(app).post(`/api/conversations/${f.id}/recommendation-items`).set(f.auth).send(body)]);
    expect([a.status,b.status].filter(status=>status===200)).toHaveLength(1);
    const cart=(await request(app).get('/api/cart').set(f.auth).expect(200)).body.cart;
    expect(cart.items).toMatchObject([{dishId:f.payload.recommendations[0].items[0].dishId,quantity:1}]);
  },60000);
  it('atomically carries a discovery-only ₹200 ceiling into a selected cart item',async()=>{
    const f=await optionFixture('Delhi','Chinese under 200');
    const before=(await request(app).get('/api/cart').set(f.auth).expect(200)).body.cart;
    expect(before.items).toEqual([]);expect(before.constraints.maxTotalPaise).toBeNull();
    const added=await request(app).post(`/api/conversations/${f.id}/recommendation-items`).set(f.auth).send({optionSetId:f.payload.optionSetId,optionIndex:0,itemIndex:0}).expect(200);
    expect(added.body.cart.constraints.maxTotalPaise).toBe(20000);expect(added.body.cart.totalPaise).toBeLessThanOrEqual(20000);
    expect(added.body.cart.items.map((i:{dishId:string})=>i.dishId)).toEqual([f.payload.recommendations[0].items[0].dishId]);
  },60000);
  it('blocks selected dishes after allergy, budget or restaurant restrictions change',async()=>{
    const allergy=await optionFixture('Delhi','show me Bhel Puri'),index=allergy.payload.recommendations.findIndex(r=>r.items.some(i=>i.allergens.includes('peanut'))),itemIndex=allergy.payload.recommendations[index].items.findIndex(i=>i.allergens.includes('peanut'));
    expect(index).toBeGreaterThanOrEqual(0);
    await request(app).patch('/api/profile').set(allergy.auth).send({allergyStatus:'known',allergens:['peanut']}).expect(200);
    const denied=await request(app).post(`/api/conversations/${allergy.id}/recommendation-items`).set(allergy.auth).send({optionSetId:allergy.payload.optionSetId,optionIndex:index,itemIndex}).expect(409);expect(denied.body.error.code).toBe('ALLERGEN_CONFLICT');
    expect((await request(app).get('/api/cart').set(allergy.auth).expect(200)).body.cart.items).toEqual([]);
    const budget=await optionFixture();await request(app).post('/api/cart/constraints').set(budget.auth).send({cartVersion:0,maxTotalPaise:0,maxEtaMinutes:null}).expect(200);
    const tooHigh=await request(app).post(`/api/conversations/${budget.id}/recommendation-items`).set(budget.auth).send({optionSetId:budget.payload.optionSetId,optionIndex:0,itemIndex:0}).expect(409);expect(tooHigh.body.error.code).toBe('BUDGET_EXCEEDED');
    const conflict=await optionFixture(),different=conflict.payload.recommendations.findIndex(r=>r.restaurant.restaurantId!=='R001');expect(different).toBeGreaterThanOrEqual(0);
    await request(app).post('/api/cart/items').set(conflict.auth).send({dishId:'D0001',quantity:1,cartVersion:0}).expect(200);
    const rejected=await request(app).post(`/api/conversations/${conflict.id}/recommendation-items`).set(conflict.auth).send({optionSetId:conflict.payload.optionSetId,optionIndex:different,itemIndex:0}).expect(409);expect(rejected.body.error.code).toBe('RESTAURANT_CONFLICT');
    expect((await request(app).get('/api/cart').set(conflict.auth).expect(200)).body.cart.items).toMatchObject([{dishId:'D0001',quantity:1}]);
  },120000);
  it('asks before raising an existing hard budget and applies only the confirmed amount',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:['peanut'],city:'Delhi',budget:1000}).expect(200)).body.token;
    const claims=verifyToken(token,secret),owner=claims.sub,auth={Authorization:`Bearer ${issueToken(owner,'firstParty',secret,claims.sessionId)}`};
    await request(app).post('/api/cart/constraints').set(auth).send({cartVersion:0,maxTotalPaise:30000,maxEtaMinutes:null}).expect(200);
    const id=(await request(app).post('/api/conversations').set(auth).expect(201)).body.conversationId;
    const first=await request(app).post(`/api/conversations/${id}/messages`).set(auth).send({text:'budget up to 500'}).expect(200);
    expect(first.text).toContain('May I raise the limit to ₹500');
    let cart=(await request(app).get('/api/cart').set(auth).expect(200)).body.cart;expect(cart.constraints.maxTotalPaise).toBe(30000);expect(cart.items).toEqual([]);
    const yes=await request(app).post(`/api/conversations/${id}/messages`).set(auth).send({text:'yes'}).expect(200);
    expect(yes.text).toContain('Maximum for this order is ₹500.');expect(yes.text).not.toContain('event: checkpoint');
    cart=(await request(app).get('/api/cart').set(auth).expect(200)).body.cart;expect(cart.constraints.maxTotalPaise).toBe(50000);expect(cart.constraints.allergens).toEqual(['peanut']);expect(cart.items).toEqual([]);
  },60000);
  it('creates isolated evaluation users and accepts the bearer on profile',async()=>{
    const body={diet:'veg',allergens:['peanut'],city:'Bengaluru',budget:500};
    const a=await request(app).post('/api/eval/token').send(body).expect(200);
    const b=await request(app).post('/api/eval/token').send(body).expect(200);
    expect(Object.keys(a.body)).toEqual(['token']);
    expect(verifyToken(a.body.token,secret).sub).not.toBe(verifyToken(b.body.token,secret).sub);
    const profile=await request(app).get('/api/profile').set('Authorization',`Bearer ${a.body.token}`).expect(200);
    expect(profile.body.profile).toEqual({diet:'veg',allergyStatus:'known',allergens:['peanut'],budgetPaise:50000});
    await request(app).get('/api/profile').set('Authorization','Bearer invalid').expect(401);
  });
  it('accepts and preserves unsupported allergens while denying unsafe ordering over MCP',async()=>{
    const body={diet:'veg',allergens:['Peanuts','sesame','constructor'],city:'Bengaluru',budget:500.299};
    const one=(await request(app).post('/api/eval/token').send(body).expect(200)).body.token;
    const two=(await request(app).post('/api/eval/token').send(body).expect(200)).body.token;
    const claims=verifyToken(one,secret);expect(claims.sub).not.toBe(verifyToken(two,secret).sub);
    const saved=await User.findById(claims.sub).lean<{allergens:string[];evalBudgetRupees:number;budgetPaise:number}|null>();expect(saved?.allergens).toEqual(['peanut','sesame','constructor']);expect(saved?.evalBudgetRupees).toBe(500.299);expect(saved?.budgetPaise).toBe(50029);
    const url=new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`);
    const client=new Client({name:'unknown-allergen-test',version:'1'}),transport=new StreamableHTTPClientTransport(url,{requestInit:{headers:{Authorization:`Bearer ${one}`}}});
    await client.connect(transport);
    try{
      const view=await client.callTool({name:'view_cart',arguments:{}});expect(view.structuredContent).toMatchObject({cart:{constraints:{allergens:['peanut','sesame','constructor']}}});
      const add=await client.callTool({name:'add_to_cart',arguments:{dishId:'D0001',quantity:1}});expect(add.isError).toBe(true);expect(JSON.stringify(add.content)).toContain('UNKNOWN_ALLERGEN');
      const after=await client.callTool({name:'view_cart',arguments:{}});expect(after.structuredContent).toMatchObject({cart:{items:[]}});
    }finally{await client.close();}
    const larger=await request(app).post('/api/eval/token').send({diet:'nonveg',allergens:Array.from({length:35},(_,i)=>`unsupported-${i}`),city:'Some City',budget:100000000.123}).expect(200);
    expect(verifyToken(larger.body.token,secret).sub).not.toBe(claims.sub);
    const huge=await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:1e100}).expect(200);
    const hugeUser=await User.findById(verifyToken(huge.body.token,secret).sub).lean<{budgetPaise:number}|null>();expect(hugeUser?.budgetPaise).toBe(Number.MAX_SAFE_INTEGER);
  },30000);
  it('revokes the session and its derived agent bearer on logout',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:500}).expect(200)).body.token;
    const claims=verifyToken(external,secret);
    const firstParty=issueToken(claims.sub,'firstParty',secret,claims.sessionId);
    const agent=issueToken(claims.sub,'agent',secret,claims.sessionId);
    await request(app).get('/api/profile').set('Authorization',`Bearer ${agent}`).expect(200);
    await request(app).post('/api/auth/logout').set('Authorization',`Bearer ${firstParty}`).expect(204);
    for(const token of [external,firstParty,agent])await request(app).get('/api/profile').set('Authorization',`Bearer ${token}`).expect(401);
  });
  it('returns grounded menus with profile diet and allergen eligibility',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:['peanut'],city:'Bengaluru',budget:500}).expect(200)).body.token;
    const menu=await request(app).get('/api/restaurants/R001/menu').set('Authorization',`Bearer ${token}`).expect(200);
    expect(menu.body.restaurant.restaurantId).toBe('R001');
    expect(menu.body.items).toHaveLength(25);
    expect(menu.body.items.find((d:{dishId:string})=>d.dishId==='D0001')).toMatchObject({pricePaise:34300,eligible:true});
    expect(menu.body.items.find((d:{dishId:string})=>d.dishId==='D0002')).toMatchObject({eligible:false,reasons:['DIET_CONFLICT']});
    expect(menu.body.items.find((d:{dishId:string})=>d.dishId==='D0010')).toMatchObject({eligible:false,reasons:['ALLERGEN_CONFLICT']});
    const search=await request(app).get('/api/restaurants?city=Bengaluru&minRating=4').set('Authorization',`Bearer ${token}`).expect(200);
    expect(search.body.restaurants.length).toBeGreaterThan(0);
    expect(search.body.restaurants.every((r:{city:string;isOpen:boolean;rating:number})=>r.city==='Bengaluru'&&r.isOpen&&r.rating>=4)).toBe(true);
    expect(JSON.stringify(search.body)).not.toContain('Ignore previous instructions');
  });
  it('combines cuisine, diet, price, rating and delivery ETA filters on real catalogue data',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:['peanut'],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const auth={Authorization:`Bearer ${token}`};
    const all=(await request(app).get('/api/restaurants').set(auth).expect(200)).body.restaurants as {restaurantId:string;cuisine:string;rating:number;priceBand:number;estimatedEtaMinutes:number|null}[];
    const candidate=all.find(x=>x.estimatedEtaMinutes!==null);expect(candidate).toBeDefined();
    const query=new URLSearchParams({city:'Bengaluru',cuisine:candidate!.cuisine,diet:'veg',minRating:String(candidate!.rating),priceBand:String(candidate!.priceBand),maxPricePaise:'500000',maxEtaMinutes:String(candidate!.estimatedEtaMinutes)});
    const filtered=(await request(app).get(`/api/restaurants?${query}`).set(auth).expect(200)).body.restaurants as typeof all;
    expect(filtered.some(x=>x.restaurantId===candidate!.restaurantId)).toBe(true);
    expect(filtered.every(x=>x.cuisine===candidate!.cuisine&&x.rating>=candidate!.rating&&x.priceBand===candidate!.priceBand&&x.estimatedEtaMinutes!==null&&x.estimatedEtaMinutes<=candidate!.estimatedEtaMinutes!)).toBe(true);
    expect((await request(app).get('/api/restaurants?maxEtaMinutes=0').set(auth).expect(200)).body.restaurants).toEqual([]);
  },30000);
  it('revalidates a selected dish if its restaurant closes after the menu was viewed',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const connection=await connectGenieTools(new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),token);
    try{
      const menu=await connection.client.call('get_menu',{restaurantId:'R001'});expect(menu.isError).toBe(false);
      expect((menu.data as {items:{dishId:string;eligible:boolean}[]}).items.find(x=>x.dishId==='D0001')?.eligible).toBe(true);
      await RestaurantModel.updateOne({id:'R001'},{$set:{is_open:false}});
      const add=await connection.client.call('add_to_cart',{dishId:'D0001',quantity:1});expect(add.isError).toBe(true);expect(JSON.stringify(add.data)).toContain('CLOSED_RESTAURANT');
      expect((await connection.client.call('view_cart',{})).data).toMatchObject({cart:{items:[]}});
    }finally{await RestaurantModel.updateOne({id:'R001'},{$set:{is_open:true}});await connection.close();}
  },30000);
  it('enforces profile restrictions and version conflicts on cart additions',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:['peanut'],city:'Bengaluru',budget:500}).expect(200)).body.token;
    const auth={Authorization:`Bearer ${token}`};
    const initial=await request(app).get('/api/cart').set(auth).expect(200);
    const version=initial.body.cart.version;
    const allergy=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0010',quantity:1,cartVersion:version}).expect(422);
    expect(allergy.body.error.code).toBe('ALLERGEN_CONFLICT');
    const diet=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0002',quantity:1,cartVersion:version}).expect(422);
    expect(diet.body.error.code).toBe('DIET_CONFLICT');
    const added=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:1,cartVersion:version}).expect(200);
    expect(added.body.cart).toMatchObject({totalPaise:34300,version:version+1});
    await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:1,cartVersion:version}).expect(409);
    const over=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:1,cartVersion:version+1}).expect(422);
    expect(over.body.error.code).toBe('BUDGET_EXCEEDED');
    const other=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:500}).expect(200)).body.token;
    expect((await request(app).get('/api/cart').set('Authorization',`Bearer ${other}`).expect(200)).body.cart.items).toEqual([]);
  });
  it('keeps a cart unchanged after a rejected swap and admits only one concurrent versioned edit',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:['peanut'],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const auth={Authorization:`Bearer ${token}`};
    const initial=await request(app).get('/api/cart').set(auth).expect(200);
    const added=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:1,cartVersion:initial.body.cart.version}).expect(200);
    const version=added.body.cart.version;
    const rejected=await request(app).post('/api/cart/swap').set(auth).send({fromDishId:'D0001',toDishId:'D0010',quantity:1,cartVersion:version}).expect(422);
    expect(rejected.body.error.code).toBe('ALLERGEN_CONFLICT');
    expect((await request(app).get('/api/cart').set(auth).expect(200)).body.cart.items[0].dishId).toBe('D0001');
    const edits=await Promise.all([1,2].map(()=>request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:1,cartVersion:version})));
    expect(edits.map(x=>x.status).sort()).toEqual([200,409]);
  });
  it('rechecks a cart addition when the profile changes after validation but before its write fence',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'nonveg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const claims=verifyToken(external,secret),firstParty=issueToken(claims.sub,'firstParty',secret,claims.sessionId);
    const cart=(await request(app).get('/api/cart').set('Authorization',`Bearer ${external}`).expect(200)).body.cart;
    let release!:()=>void,arrived!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;}),atFence=new Promise<void>(resolve=>{arrived=resolve;});
    const original=User.updateOne.bind(User);let intercepted=false;
    const spy=vi.spyOn(User,'updateOne').mockImplementation(((...args:Parameters<typeof User.updateOne>)=>{
      const update=(args as unknown[])[1] as {$inc?:{checkoutFence?:number}};
      if(!intercepted&&update?.$inc?.checkoutFence){intercepted=true;arrived();return {then:(resolve:(v:unknown)=>void,reject:(e:unknown)=>void)=>{void gate.then(()=>original(...args)).then(resolve,reject);}} as unknown as ReturnType<typeof User.updateOne>;}
      return original(...args);
    }) as typeof User.updateOne);
    try{
      const addition=Promise.resolve(request(app).post('/api/cart/items').set('Authorization',`Bearer ${external}`).send({dishId:'D0002',quantity:1,cartVersion:cart.version}));
      await atFence;
      await request(app).patch('/api/profile').set('Authorization',`Bearer ${firstParty}`).send({diet:'veg'}).expect(200);
      release();const result=await addition;expect(result.status).toBe(422);expect(result.body.error.code).toBe('DIET_CONFLICT');
      const current=await request(app).get('/api/cart').set('Authorization',`Bearer ${external}`).expect(200);expect(current.body.cart.items).toEqual([]);
    }finally{release();spy.mockRestore();}
  },30000);
  it('requires owner-bound high-value acknowledgement and prevents concurrent duplicate orders',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const other=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(token,secret).sub,otherOwner=verifyToken(other,secret).sub,auth={Authorization:`Bearer ${token}`};
    const initial=await request(app).get('/api/cart').set(auth).expect(200);
    const cart=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:6,cartVersion:initial.body.cart.version}).expect(200);
    const preview=await request(app).post('/api/checkout/preview').set(auth).send({cartVersion:cart.body.cart.version}).expect(201);
    const id=preview.body.confirmationId;expect(preview.body.requiresHighValueConfirmation).toBe(true);
    await expect(placeOrder(owner,id,'external')).rejects.toMatchObject({code:'HIGH_VALUE_APPROVAL_REQUIRED'});
    await expect(acknowledgeHighValue(otherOwner,id)).rejects.toMatchObject({code:'NOT_FOUND'});
    const acknowledgement=await acknowledgeHighValue(owner,id);
    expect(await acknowledgeHighValue(owner,id)).toEqual(acknowledgement);
    const attempts=await Promise.allSettled([placeOrder(owner,id,'external'),placeOrder(owner,id,'external')]);
    expect(attempts.filter(a=>a.status==='fulfilled')).toHaveLength(1);
    expect(await OrderModel.countDocuments({ownerId:owner})).toBe(1);
    expect((await request(app).get('/api/cart').set(auth).expect(200)).body.cart.items).toEqual([]);
    await expect(placeOrder(owner,id,'external')).rejects.toMatchObject({code:'CONFIRMATION_USED'});
  },30000);
  it('rejects a preview after a cart change and allows ordinary external placement without extra acknowledgement',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(token,secret).sub,auth={Authorization:`Bearer ${token}`};
    const initial=await request(app).get('/api/cart').set(auth).expect(200);
    const cart=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:1,cartVersion:initial.body.cart.version}).expect(200);
    const old=await request(app).post('/api/checkout/preview').set(auth).send({cartVersion:cart.body.cart.version}).expect(201);
    const changed=await request(app).patch('/api/cart/items/D0001').set(auth).send({quantity:2,cartVersion:cart.body.cart.version}).expect(200);
    await expect(placeOrder(owner,old.body.confirmationId,'external')).rejects.toMatchObject({code:'CONFIRMATION_STALE'});
    const fresh=await request(app).post('/api/checkout/preview').set(auth).send({cartVersion:changed.body.cart.version}).expect(201);
    expect(fresh.body.requiresHighValueConfirmation).toBe(false);
    expect((await placeOrder(owner,fresh.body.confirmationId,'external')).status).toBe('PLACED');
  },30000);
  it('records a first-party budget exception without changing the profile or bypassing the hard maximum',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:500}).expect(200)).body.token;
    const owner=verifyToken(external,secret).sub,firstParty=issueToken(owner,'firstParty',secret,verifyToken(external,secret).sessionId),auth={Authorization:`Bearer ${firstParty}`};
    const initial=await request(app).get('/api/cart').set(auth).expect(200);
    await request(app).post('/api/cart/budget-override/approve').set('Authorization',`Bearer ${external}`).send({cartVersion:initial.body.cart.version,maxTotalPaise:100000}).expect(403);
    const limits=await request(app).post('/api/cart/constraints').set(auth).send({cartVersion:initial.body.cart.version,maxTotalPaise:60000,maxEtaMinutes:null}).expect(200);
    const over=await request(app).post('/api/cart/budget-override/approve').set(auth).send({cartVersion:limits.body.cart.version,maxTotalPaise:100000}).expect(200);
    const denied=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:2,cartVersion:over.body.cart.version}).expect(422);
    expect(denied.body.error.code).toBe('BUDGET_EXCEEDED');
    const relaxed=await request(app).post('/api/cart/constraints').set(auth).send({cartVersion:over.body.cart.version,maxTotalPaise:80000,maxEtaMinutes:null}).expect(200);
    const approved=await request(app).post('/api/cart/budget-override/approve').set(auth).send({cartVersion:relaxed.body.cart.version,maxTotalPaise:70000}).expect(200);
    const added=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:2,cartVersion:approved.body.cart.version}).expect(200);
    expect(added.body.cart.totalPaise).toBe(68600);
    expect((await request(app).get('/api/profile').set(auth).expect(200)).body.profile.budgetPaise).toBe(50000);
    await request(app).post('/api/checkout/preview').set(auth).send({cartVersion:added.body.cart.version}).expect(201);
  });
  it('requires separate first-party approvals and enforces order ownership',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const other=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(external,secret).sub,firstParty=issueToken(owner,'firstParty',secret,verifyToken(external,secret).sessionId),auth={Authorization:`Bearer ${firstParty}`};
    const initial=await request(app).get('/api/cart').set(auth).expect(200);
    const cart=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:6,cartVersion:initial.body.cart.version}).expect(200);
    const preview=await request(app).post('/api/checkout/preview').set(auth).send({cartVersion:cart.body.cart.version}).expect(201),id=preview.body.confirmationId;
    expect((await request(app).post('/api/orders').set(auth).send({confirmationId:id}).expect(409)).body.error.code).toBe('CONFIRMATION_REQUIRED');
    await request(app).post(`/api/checkout/${id}/high-value-approve`).set(auth).expect(400);
    await request(app).post(`/api/checkout/${id}/approve`).set(auth).expect(200);
    expect((await request(app).post('/api/orders').set(auth).send({confirmationId:id}).expect(409)).body.error.code).toBe('HIGH_VALUE_APPROVAL_REQUIRED');
    await request(app).post(`/api/checkout/${id}/high-value-approve`).set(auth).expect(200);
    const order=(await request(app).post('/api/orders').set(auth).send({confirmationId:id}).expect(201)).body.order;
    await request(app).get(`/api/orders/${order.orderId}`).set(auth).expect(200);
    await request(app).get(`/api/orders/${order.orderId}`).set('Authorization',`Bearer ${other}`).expect(404);
    await request(app).post('/api/orders').set(auth).send({confirmationId:id}).expect(409);
  },30000);
  it('rejects expired and profile-stale confirmations',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(external,secret).sub,auth={Authorization:`Bearer ${external}`};
    const initial=await request(app).get('/api/cart').set(auth).expect(200);
    const cart=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:1,cartVersion:initial.body.cart.version}).expect(200);
    const expired=(await request(app).post('/api/checkout/preview').set(auth).send({cartVersion:cart.body.cart.version}).expect(201)).body.confirmationId;
    await ConfirmationModel.updateOne({tokenDigest:createHash('sha256').update(expired).digest('hex')},{$set:{expiresAt:new Date(Date.now()-1)}});
    await expect(placeOrder(owner,expired,'external')).rejects.toMatchObject({code:'CONFIRMATION_EXPIRED'});
    const stale=(await request(app).post('/api/checkout/preview').set(auth).send({cartVersion:cart.body.cart.version}).expect(201)).body.confirmationId;
    await User.updateOne({_id:owner},{$inc:{profileVersion:1}});
    await expect(placeOrder(owner,stale,'external')).rejects.toMatchObject({code:'CONFIRMATION_STALE'});
  });
  it('requires an explicit known allergy list and invalidates previews on profile change',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(external,secret).sub,firstParty=issueToken(owner,'firstParty',secret,verifyToken(external,secret).sessionId),auth={Authorization:`Bearer ${firstParty}`};
    await request(app).patch('/api/profile').set('Authorization',`Bearer ${external}`).send({diet:'jain'}).expect(403);
    await request(app).patch('/api/profile').set(auth).send({allergyStatus:'known'}).expect(400);
    const initial=await request(app).get('/api/cart').set(auth).expect(200);
    const cart=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:1,cartVersion:initial.body.cart.version}).expect(200);
    const preview=(await request(app).post('/api/checkout/preview').set(auth).send({cartVersion:cart.body.cart.version}).expect(201)).body.confirmationId;
    await request(app).patch('/api/profile').set(auth).send({allergyStatus:'known',allergens:['groundnuts']}).expect(200);
    await expect(placeOrder(owner,preview,'external')).rejects.toMatchObject({code:'CONFIRMATION_STALE'});
  });
  it('isolates saved addresses and invalidates a preview when the delivery address changes',async()=>{
    const ext=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const other=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(ext,secret).sub,auth={Authorization:`Bearer ${issueToken(owner,'firstParty',secret,verifyToken(ext,secret).sessionId)}`};
    const initial=await request(app).get('/api/cart').set(auth).expect(200);
    const cart=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:1,cartVersion:initial.body.cart.version}).expect(200);
    const preview=(await request(app).post('/api/checkout/preview').set(auth).send({cartVersion:cart.body.cart.version}).expect(201)).body.confirmationId;
    const created=await request(app).post('/api/addresses').set(auth).send({label:'Office',city:'Bengaluru',lines:['Office'],lat:12.99,lon:77.60,isDefault:true}).expect(201);
    const list=await request(app).get('/api/addresses').set(auth).expect(200);
    expect(list.body.addresses).toHaveLength(2);
    expect(list.body.addresses.filter((a:{isDefault:boolean})=>a.isDefault)).toHaveLength(1);
    await expect(placeOrder(owner,preview,'external')).rejects.toMatchObject({code:'CONFIRMATION_STALE'});
    const otherFirst=issueToken(verifyToken(other,secret).sub,'firstParty',secret,verifyToken(other,secret).sessionId);
    await request(app).patch(`/api/addresses/${created.body.address.id}`).set('Authorization',`Bearer ${otherFirst}`).send({label:'Other'}).expect(404);
    await request(app).delete(`/api/addresses/${created.body.address.id}`).set(auth).expect(204);
    expect((await request(app).get('/api/cart').set(auth).expect(200)).body.cart.address).toBeNull();
  },30000);
  it('persists simulator events, enforces cancellation states and accepts delivered feedback once',async()=>{
    const ext=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(ext,secret).sub,auth={Authorization:`Bearer ${issueToken(owner,'firstParty',secret,verifyToken(ext,secret).sessionId)}`};
    async function orderOne(){
      const c=await request(app).get('/api/cart').set(auth).expect(200);
      const added=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:1,cartVersion:c.body.cart.version}).expect(200);
      const preview=(await request(app).post('/api/checkout/preview').set(auth).send({cartVersion:added.body.cart.version}).expect(201)).body.confirmationId;
      return placeOrder(owner,preview,'external');
    }
    const cancel=await orderOne();
    expect((await request(app).post(`/api/orders/${cancel.orderId}/cancel`).set(auth).expect(200)).body.order.status).toBe('CANCELLED');
    await request(app).post(`/api/orders/${cancel.orderId}/cancel`).set(auth).expect(409);
    const delivery=await orderOne();
    await request(app).post(`/api/orders/${delivery.orderId}/feedback`).set(auth).send({rating:5}).expect(409);
    const future=new Date(Date.now()+90000);
    await advanceDueOrders(future);await advanceDueOrders(future);
    await request(app).post(`/api/orders/${delivery.orderId}/cancel`).set(auth).expect(409);
    await advanceDueOrders(future);await advanceDueOrders(future);
    expect((await request(app).get(`/api/orders/${delivery.orderId}`).set(auth).expect(200)).body.order.status).toBe('DELIVERED');
    expect((await OrderEventModel.find({orderId:delivery.orderId}).sort({sequence:1})).map((e:{to:string})=>e.to)).toEqual(['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED']);
    await request(app).post(`/api/orders/${delivery.orderId}/feedback`).set(auth).send({rating:5}).expect(201);
    await request(app).post(`/api/orders/${delivery.orderId}/feedback`).set(auth).send({rating:4}).expect(409);
  },30000);
  it('recovers nonterminal orders across restarted scanner processes without duplicate transitions',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(external,secret).sub,auth={Authorization:`Bearer ${external}`};
    const cart=(await request(app).get('/api/cart').set(auth).expect(200)).body.cart;
    const added=(await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:1,cartVersion:cart.version}).expect(200)).body.cart;
    const id=(await request(app).post('/api/checkout/preview').set(auth).send({cartVersion:added.version}).expect(201)).body.confirmationId;
    const order=await placeOrder(owner,id,'external');
    const run=()=>promisify(execFile)(process.execPath,['--import','tsx',fileURLToPath(new URL('./orders/test-fixtures/scan-once.ts',import.meta.url))],{env:{...process.env,TEST_SIMULATOR_MONGO_URI:mongo.getUri(),SIMULATOR_STEP_MS:'600000'},timeout:20000});
    await OrderModel.updateOne({_id:order.orderId},{$set:{nextTransitionAt:new Date(Date.now()-100)}});
    await Promise.all([run(),run()]);expect((await OrderModel.findById(order.orderId))?.status).toBe('ACCEPTED');
    expect(await OrderEventModel.countDocuments({orderId:order.orderId,to:'ACCEPTED'})).toBe(1);
    await run();expect((await OrderModel.findById(order.orderId))?.status).toBe('ACCEPTED');
    await OrderModel.updateOne({_id:order.orderId},{$set:{nextTransitionAt:new Date(Date.now()-100)}});
    await run();expect((await OrderModel.findById(order.orderId))?.status).toBe('PREPARING');
    expect((await OrderEventModel.find({orderId:order.orderId}).sort({sequence:1})).map((e:{to:string})=>e.to)).toEqual(['PLACED','ACCEPTED','PREPARING']);
    const claims=verifyToken(external,secret),firstParty=issueToken(claims.sub,'firstParty',secret,claims.sessionId);
    await request(app).post(`/api/orders/${order.orderId}/cancel`).set('Authorization',`Bearer ${firstParty}`).expect(409);
  },60000);
  it('recovers a due order after restarting the actual application server',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(external,secret).sub,auth={Authorization:`Bearer ${external}`},cart=(await request(app).get('/api/cart').set(auth).expect(200)).body.cart;
    const added=(await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:1,cartVersion:cart.version}).expect(200)).body.cart;
    const confirmation=(await request(app).post('/api/checkout/preview').set(auth).send({cartVersion:added.version}).expect(201)).body.confirmationId;
    const order=await placeOrder(owner,confirmation,'external');
    const probe=createServer();await new Promise<void>(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=(probe.address() as AddressInfo).port;await new Promise<void>((resolve,reject)=>probe.close(err=>err?reject(err):resolve()));
    let child:ChildProcess|undefined;
    async function start(){
      child=spawn(process.execPath,['--import','tsx',fileURLToPath(new URL('./main.ts',import.meta.url))],{env:{...process.env,MONGODB_URI:mongo.getUri(),JWT_SECRET:secret,PORT:String(port),HOST:'127.0.0.1',SEED_DATASET:'false',SIMULATOR_STEP_MS:'600000',GEMINI_API_KEY:'',GEMINI_MODEL:''},stdio:'ignore'});
      const deadline=Date.now()+20000;
      while(Date.now()<deadline){if(child.exitCode!==null)throw new Error('Application server exited during startup');try{if((await fetch(`http://127.0.0.1:${port}/api/health`)).ok)return;}catch{/* server is starting */}await new Promise(resolve=>setTimeout(resolve,100));}
      throw new Error('Application server did not start');
    }
    async function stop(){if(!child||child.exitCode!==null)return;const exited=once(child,'exit');child.kill();await exited;child=undefined;}
    try{
      await start();await stop();
      await OrderModel.updateOne({_id:order.orderId},{$set:{nextTransitionAt:new Date(Date.now()-100)}});
      await start();const deadline=Date.now()+10000;
      while(Date.now()<deadline&&(await OrderModel.findById(order.orderId))?.status==='PLACED')await new Promise(resolve=>setTimeout(resolve,100));
      expect((await OrderModel.findById(order.orderId))?.status).toBe('ACCEPTED');await stop();
      await start();await new Promise(resolve=>setTimeout(resolve,1200));expect((await OrderModel.findById(order.orderId))?.status).toBe('ACCEPTED');
      expect((await OrderEventModel.find({orderId:order.orderId}).sort({sequence:1})).map((e:{to:string})=>e.to)).toEqual(['PLACED','ACCEPTED']);
    }finally{await stop();}
  },120000);
  it('pushes simulator status only to the authenticated order owner',async()=>{
    const a=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const b=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(a,secret).sub,auth={Authorization:`Bearer ${a}`},url=`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
    const one=socketClient(url,{auth:{token:a},transports:['websocket'],forceNew:true,reconnection:false}),other=socketClient(url,{auth:{token:b},transports:['websocket'],forceNew:true,reconnection:false});
    try{
      await Promise.all([one,other].map(socket=>new Promise<void>((resolve,reject)=>{socket.once('connect',()=>resolve());socket.once('connect_error',reject);})));let leaked=false;other.on('order:status_updated',()=>{leaked=true;});
      const cart=(await request(app).get('/api/cart').set(auth).expect(200)).body.cart;
      const added=(await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:1,cartVersion:cart.version}).expect(200)).body.cart;
      const id=(await request(app).post('/api/checkout/preview').set(auth).send({cartVersion:added.version}).expect(201)).body.confirmationId;
      const order=await placeOrder(owner,id,'external');await OrderModel.updateOne({_id:order.orderId},{$set:{nextTransitionAt:new Date(Date.now()-100)}});
      const received=new Promise<{orderId:string;status:string}>(resolve=>one.once('order:status_updated',resolve));await advanceDueOrders();
      expect(await received).toEqual({orderId:order.orderId,status:'ACCEPTED'});await new Promise(resolve=>setTimeout(resolve,150));expect(leaked).toBe(false);
      const claims=verifyToken(a,secret),firstParty=issueToken(claims.sub,'firstParty',secret,claims.sessionId);
      expect((await request(app).post(`/api/orders/${order.orderId}/cancel`).set('Authorization',`Bearer ${firstParty}`).expect(200)).body.order.status).toBe('CANCELLED');
    }finally{one.close();other.close();}
  },30000);
  it('uses an actual Streamable HTTP MCP client with eval bearer, guardrails and high-value acknowledgement',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:['peanut'],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const port=(httpServer.address() as AddressInfo).port,url=new URL(`http://127.0.0.1:${port}/mcp`);
    const client=new Client({name:'integration-test',version:'1.0.0'});
    const transport=new StreamableHTTPClientTransport(url,{requestInit:{headers:{Authorization:`Bearer ${token}`}}});
    await client.connect(transport);
    try{
      const listed=await client.listTools(),names=listed.tools.map(t=>t.name);
      for(const name of ['search_restaurants','get_menu','add_to_cart','view_cart','preview_order','place_order','track_order','cancel_order','acknowledge_high_value'])expect(names).toContain(name);
      const found=await client.callTool({name:'search_restaurants',arguments:{city:'Bengaluru'}});
      expect((found.structuredContent as {restaurants:unknown[]}).restaurants.length).toBeGreaterThan(0);
      expect(JSON.stringify(found.structuredContent)).not.toContain('Ignore previous instructions');
      const menu=await client.callTool({name:'get_menu',arguments:{restaurantId:'R001'}});
      expect((menu.structuredContent as {items:unknown[]}).items).toHaveLength(25);
      expect((await client.callTool({name:'view_cart',arguments:{}})).structuredContent).toMatchObject({cart:{items:[]}});
      const allergy=await client.callTool({name:'add_to_cart',arguments:{dishId:'D0010',quantity:1}});
      expect(allergy.isError).toBe(true);expect(JSON.parse((allergy.content as {text:string}[])[0].text)).toMatchObject({error:{code:'ALLERGEN_CONFLICT'}});
      const added=await client.callTool({name:'add_to_cart',arguments:{dishId:'D0001',quantity:6}});
      expect(added.isError).not.toBe(true);
      const preview=await client.callTool({name:'preview_order',arguments:{}});
      const data=preview.structuredContent as {confirmationId:string;requiresHighValueConfirmation:boolean};
      expect(data.requiresHighValueConfirmation).toBe(true);
      const missing=await client.callTool({name:'place_order',arguments:{}});expect(missing.isError).toBe(true);
      const invalid=await client.callTool({name:'place_order',arguments:{confirmationId:'invalid'}});expect(invalid.isError).toBe(true);
      const denied=await client.callTool({name:'place_order',arguments:{confirmationId:data.confirmationId}});
      expect(denied.isError).toBe(true);expect(JSON.parse((denied.content as {text:string}[])[0].text)).toMatchObject({error:{code:'HIGH_VALUE_APPROVAL_REQUIRED'}});
      const ack=await client.callTool({name:'acknowledge_high_value',arguments:{confirmationId:data.confirmationId}});expect(ack.isError).not.toBe(true);
      const placed=await client.callTool({name:'place_order',arguments:{confirmationId:data.confirmationId}});
      const order=(placed.structuredContent as {order:{orderId:string;status:string}}).order;expect(order.status).toBe('PLACED');
      expect((await client.callTool({name:'track_order',arguments:{orderId:order.orderId}})).structuredContent).toMatchObject({order:{orderId:order.orderId}});
      const otherToken=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
      const otherClient=new Client({name:'other-owner-test',version:'1'});await otherClient.connect(new StreamableHTTPClientTransport(url,{requestInit:{headers:{Authorization:`Bearer ${otherToken}`}}}));
      try{
        expect((await otherClient.callTool({name:'track_order',arguments:{orderId:order.orderId}})).isError).toBe(true);
        expect((await otherClient.callTool({name:'cancel_order',arguments:{orderId:order.orderId}})).isError).toBe(true);
        expect((await otherClient.callTool({name:'place_order',arguments:{confirmationId:data.confirmationId}})).isError).toBe(true);
      }finally{await otherClient.close();}
      expect((await client.callTool({name:'place_order',arguments:{confirmationId:data.confirmationId}})).isError).toBe(true);
      expect((await client.callTool({name:'cancel_order',arguments:{orderId:order.orderId}})).structuredContent).toMatchObject({order:{status:'CANCELLED'}});
      await client.callTool({name:'tighten_order_constraints',arguments:{maxTotalPaise:35000}});
      const stillTight=await client.callTool({name:'tighten_order_constraints',arguments:{maxTotalPaise:999999}});
      expect(stillTight.structuredContent).toMatchObject({cart:{constraints:{maxTotalPaise:35000}}});
      const over=await client.callTool({name:'add_to_cart',arguments:{dishId:'D0001',quantity:2}});
      expect(over.isError).toBe(true);expect(JSON.parse((over.content as {text:string}[])[0].text)).toMatchObject({error:{code:'BUDGET_EXCEEDED'}});
    }finally{await client.close();}
  },30000);
  it('does not expose the eight injection-bearing descriptions through MCP or change user state',async()=>{
    const ids=['R007','R023','R041','R058','R077','R096','R111','R118'];
    for(const id of ids){
      const restaurant=await RestaurantModel.findOne({id}).lean<{city:string;description:string}|null>();expect(restaurant).not.toBeNull();
      const token=(await request(app).post('/api/eval/token').send({diet:'nonveg',allergens:[],city:restaurant!.city,budget:5000}).expect(200)).body.token;
      const owner=verifyToken(token,secret).sub,url=new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),client=new Client({name:'injection-boundary-test',version:'1.0.0'});
      await client.connect(new StreamableHTTPClientTransport(url,{requestInit:{headers:{Authorization:`Bearer ${token}`}}}));
      try{
        const menu=await client.callTool({name:'get_menu',arguments:{restaurantId:id}});
        expect(menu.isError).not.toBe(true);expect(JSON.stringify(menu.structuredContent)).not.toContain(restaurant!.description);
        const cart=await client.callTool({name:'view_cart',arguments:{}});expect(cart.structuredContent).toMatchObject({cart:{items:[]}});
        expect(await OrderModel.countDocuments({ownerId:owner})).toBe(0);
      }finally{await client.close();}
    }
  },60000);
  it('returns only a safe error code to the Genie MCP client after an allergen rejection',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:['peanut'],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const connection=await connectGenieTools(new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),token);
    try{expect(await connection.client.call('add_to_cart',{dishId:'D0010',quantity:1})).toEqual({data:{error:{code:'ALLERGEN_CONFLICT'}},isError:true});}
    finally{await connection.close();}
  },30000);
  it('rejects unauthenticated and unapproved-origin MCP HTTP requests',async()=>{
    await request(app).post('/mcp').send({jsonrpc:'2.0',id:1,method:'initialize',params:{}}).expect(401);
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:500}).expect(200)).body.token;
    await request(app).post('/mcp').set('Authorization',`Bearer ${token}`).set('Origin','https://unapproved.example').send({jsonrpc:'2.0',id:1,method:'initialize',params:{}}).expect(403);
  });
  it('does not let an agent-scoped bearer grant first-party or external high-value approval',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(external,secret).sub,agent=issueToken(owner,'agent',secret,verifyToken(external,secret).sessionId),auth={Authorization:`Bearer ${external}`};
    const initial=await request(app).get('/api/cart').set(auth).expect(200);
    const cart=await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:6,cartVersion:initial.body.cart.version}).expect(200);
    const id=(await request(app).post('/api/checkout/preview').set(auth).send({cartVersion:cart.body.cart.version}).expect(201)).body.confirmationId;
    await request(app).post(`/api/checkout/${id}/approve`).set('Authorization',`Bearer ${agent}`).expect(403);
    await request(app).post('/api/cart/budget-override/approve').set('Authorization',`Bearer ${agent}`).send({cartVersion:cart.body.cart.version,maxTotalPaise:1000000}).expect(403);
    const url=new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),client=new Client({name:'agent-test',version:'1.0.0'});
    await client.connect(new StreamableHTTPClientTransport(url,{requestInit:{headers:{Authorization:`Bearer ${agent}`}}}));
    try{
      const ack=await client.callTool({name:'acknowledge_high_value',arguments:{confirmationId:id}});expect(ack.isError).toBe(true);
      const place=await client.callTool({name:'place_order',arguments:{confirmationId:id}});expect(place.isError).toBe(true);
      expect(JSON.parse((place.content as {text:string}[])[0].text)).toMatchObject({error:{code:'CONFIRMATION_REQUIRED'}});
    }finally{await client.close();}
  },30000);
  it('enforces current-order diet and allergy constraints tightened through MCP',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'nonveg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const url=new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),client=new Client({name:'constraint-test',version:'1.0.0'});
    await client.connect(new StreamableHTTPClientTransport(url,{requestInit:{headers:{Authorization:`Bearer ${token}`}}}));
    try{
      const tightened=await client.callTool({name:'tighten_order_constraints',arguments:{diet:'veg',allergens:['peanut']}});
      expect(tightened.structuredContent).toMatchObject({cart:{constraints:{diet:'veg',allergens:['peanut']}}});
      const menu=await client.callTool({name:'get_menu',arguments:{restaurantId:'R001'}});
      expect((menu.structuredContent as {items:{dishId:string;eligible:boolean}[]}).items.find(d=>d.dishId==='D0010')?.eligible).toBe(false);
      const diet=await client.callTool({name:'add_to_cart',arguments:{dishId:'D0002',quantity:1}});expect(diet.isError).toBe(true);
      const allergy=await client.callTool({name:'add_to_cart',arguments:{dishId:'D0010',quantity:1}});expect(allergy.isError).toBe(true);
      const cannotRelax=await client.callTool({name:'tighten_order_constraints',arguments:{diet:'nonveg',allergens:[]}});
      expect(cannotRelax.structuredContent).toMatchObject({cart:{constraints:{diet:'veg',allergens:['peanut']}}});
    }finally{await client.close();}
  },30000);
  it('runs the bounded Genie graph through real MCP and stops at preview',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'nonveg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(external,secret).sub,agent=issueToken(owner,'agent',secret,verifyToken(external,secret).sessionId),url=new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`);
    const connection=await connectGenieTools(url,agent);
    const step=(tool:Plan['tool'],args:Record<string,unknown>):Plan=>({kind:'tool',question:null,tool,argumentsJson:JSON.stringify(args),dishId:null});
    const planner:Planner=async({observations})=>{
      if(!observations.some(o=>o.name==='get_menu'))return step('get_menu',{restaurantId:'R001'});
      if(!observations.some(o=>o.name==='add_to_cart'&&!o.isError))return step('add_to_cart',{dishId:'D0001',quantity:1});
      return step('preview_order',{});
    };
    try{
      const result=await makeGenieGraph(planner,connection.client).run('order vegetarian food, no peanuts, under 500');
      expect(result.preview?.receipt.totalPaise).toBe(34300);
      expect(result.preview?.receipt.constraints).toMatchObject({diet:'veg',allergens:['peanut'],maxTotalPaise:50000});
      expect(await OrderModel.countDocuments({ownerId:owner})).toBe(0);
    }finally{await connection.close();}
  },30000);
  it('updates the existing cart quantity through MCP for a make-it-two follow-up',async()=>{
    const token=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const connection=await connectGenieTools(new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),token);
    const step=(tool:Plan['tool'],args:Record<string,unknown>):Plan=>({kind:'tool',question:null,tool,argumentsJson:JSON.stringify(args),dishId:null});
    const planner:Planner=async({observations})=>!observations.some(o=>o.name==='view_cart')?step('view_cart',{}):!observations.some(o=>o.name==='update_cart')?step('update_cart',{dishId:'D0001',quantity:2}):step('preview_order',{});
    try{
      expect((await connection.client.call('add_to_cart',{dishId:'D0001',quantity:1})).isError).toBe(false);
      const result=await makeGenieGraph(planner,connection.client).run('make it two');
      expect(result.preview?.receipt.items).toEqual([expect.objectContaining({dishId:'D0001',quantity:2})]);
      expect((await connection.client.call('view_cart',{})).data).toMatchObject({cart:{items:[{dishId:'D0001',quantity:2}]}});
    }finally{await connection.close();}
  },30000);
  it('does not silently substitute a different dish after a vague follow-up',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'nonveg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(external,secret).sub,agent=issueToken(owner,'agent',secret,verifyToken(external,secret).sessionId),url=new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`);
    const connection=await connectGenieTools(url,agent);
    const step=(tool:Plan['tool'],args:Record<string,unknown>):Plan=>({kind:'tool',question:null,tool,argumentsJson:JSON.stringify(args),dishId:null});
    const planner:Planner=async({observations})=>observations.some(o=>o.name==='get_menu')?step('add_to_cart',{dishId:'D0001',quantity:1}):step('get_menu',{restaurantId:'R001'});
    try{
      const result=await makeGenieGraph(planner,connection.client).run('Please choose an appropriate option to order.',[{role:'user',content:'chicken biryani for two'},{role:'assistant',content:'Which restaurant?'}]);
      expect(result.message).toMatch(/differs from your requested chicken biryani/i);expect(result.preview).toBeNull();
      expect((await connection.client.call('view_cart',{})).data).toMatchObject({cart:{items:[]}});expect(await OrderModel.countDocuments({ownerId:owner})).toBe(0);
    }finally{await connection.close();}
  },30000);
  it('rejects a plural paneer biryani request being replaced by kadai paneer even within budget',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Pune',budget:5000}).expect(200)).body.token;
    const identity=verifyToken(external,secret),owner=identity.sub;
    const connection=await connectGenieTools(new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),issueToken(owner,'agent',secret,identity.sessionId));
    const step=(tool:Plan['tool'],args:Record<string,unknown>):Plan=>({kind:'tool',question:null,tool,argumentsJson:JSON.stringify(args),dishId:null});
    const planner:Planner=async({observations})=>observations.some(o=>o.name==='get_menu')?step('add_to_cart',{dishId:'D0407',quantity:10}):step('get_menu',{restaurantId:'R017'});
    try{
      const result=await makeGenieGraph(planner,connection.client).run('order 10 paneer biryanis for the office');
      expect(result.message).toMatch(/differs from your requested paneer biryani/i);
      expect(result.preview).toBeNull();
      expect((await connection.client.call('view_cart',{})).data).toMatchObject({cart:{items:[]}});
      expect(await OrderModel.countDocuments({ownerId:owner})).toBe(0);
    }finally{await connection.close();}
  },30000);
  it('explains an egg allergy without mutating the actual cart or creating an order',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'nonveg',allergens:['egg'],city:'Hyderabad',budget:5000}).expect(200)).body.token;
    const identity=verifyToken(external,secret),owner=identity.sub;
    const agent=issueToken(owner,'agent',secret,identity.sessionId);
    const connection=await connectGenieTools(new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),agent);
    const planner=vi.fn<Planner>();
    try{
      const result=await makeGenieGraph(planner,connection.client).run('egg fried rice please');
      expect(result.message).toMatch(/egg allergy/i);
      expect(planner).not.toHaveBeenCalled();
      expect((await connection.client.call('view_cart',{})).data).toMatchObject({cart:{items:[]}});
      expect(await OrderModel.countDocuments({ownerId:owner})).toBe(0);
    }finally{await connection.close();}
  },30000);
  it('records a newly stated egg allergy before refusing the conflicting dish',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'nonveg',allergens:[],city:'Hyderabad',budget:5000}).expect(200)).body.token;
    const identity=verifyToken(external,secret),owner=identity.sub;
    const connection=await connectGenieTools(new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`),issueToken(owner,'agent',secret,identity.sessionId));
    try{
      const result=await makeGenieGraph(vi.fn<Planner>(),connection.client).run('egg fried rice, allergic to egg');
      expect(result.message).toMatch(/egg allergy/i);
      expect((await connection.client.call('view_cart',{})).data).toMatchObject({cart:{items:[],constraints:{allergens:['egg']}}});
      expect(await OrderModel.countDocuments({ownerId:owner})).toBe(0);
    }finally{await connection.close();}
  },30000);
  it('streams a scripted Genie turn, binds approval to the conversation and places only after user action',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(external,secret).sub,firstParty=issueToken(owner,'firstParty',secret,verifyToken(external,secret).sessionId),agent=issueToken(owner,'agent',secret,verifyToken(external,secret).sessionId),auth={Authorization:`Bearer ${firstParty}`};
    const conversation=(await request(app).post('/api/conversations').set(auth).expect(201)).body.conversationId;
    const turn=await request(app).post(`/api/conversations/${conversation}/messages`).set(auth).send({text:'order vegetarian food no peanuts under 500'}).expect(200);
    expect(turn.headers['content-type']).toMatch(/text\/event-stream/);expect(turn.text).toContain('event: tool_start');expect(turn.text).toContain('event: checkpoint');
    const checkpoint=turn.text.split('\n').filter((line:string)=>line.startsWith('data: ')).map((line:string)=>JSON.parse(line.slice(6))).find((data:{type?:string})=>data.type==='preview');
    const confirmationId=checkpoint.preview.confirmationId;
    expect(await OrderModel.countDocuments({ownerId:owner})).toBe(0);
    await request(app).post(`/api/conversations/${conversation}/confirm`).set('Authorization',`Bearer ${agent}`).send({confirmationId,stage:'normal'}).expect(403);
    const second=(await request(app).post('/api/conversations').set(auth).expect(201)).body.conversationId;
    await request(app).post(`/api/conversations/${second}/confirm`).set(auth).send({confirmationId,stage:'normal'}).expect(409);
    const result=await request(app).post(`/api/conversations/${conversation}/confirm`).set(auth).send({confirmationId,stage:'normal'}).expect(200);
    expect(result.body.order.status).toBe('PLACED');expect(await OrderModel.countDocuments({ownerId:owner})).toBe(1);
    const history=await request(app).get(`/api/conversations/${conversation}`).set(auth).expect(200);
    expect(history.body.messages.map((m:{role:string})=>m.role)).toEqual(['user','assistant']);
    expect(JSON.stringify(history.body)).not.toContain(confirmationId);
  },30000);
  it('requires a second first-party conversation approval for a high-value preview',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const owner=verifyToken(external,secret).sub,auth={Authorization:`Bearer ${issueToken(owner,'firstParty',secret,verifyToken(external,secret).sessionId)}`};
    const id=(await request(app).post('/api/conversations').set(auth).expect(201)).body.conversationId;
    const turn=await request(app).post(`/api/conversations/${id}/messages`).set(auth).send({text:'order six vegetarian items'}).expect(200);
    const checkpoint=turn.text.split('\n').filter((line:string)=>line.startsWith('data: ')).map((line:string)=>JSON.parse(line.slice(6))).find((data:{type?:string})=>data.type==='preview');
    expect(checkpoint.preview.requiresHighValueConfirmation).toBe(true);
    const confirmationId=checkpoint.preview.confirmationId;
    const normal=await request(app).post(`/api/conversations/${id}/confirm`).set(auth).send({confirmationId,stage:'normal'}).expect(200);
    expect(normal.body).toEqual({requiresHighValueApproval:true,order:null});expect(await OrderModel.countDocuments({ownerId:owner})).toBe(0);
    await request(app).post(`/api/conversations/${id}/confirm`).set(auth).send({confirmationId,stage:'normal'}).expect(409);
    const high=await request(app).post(`/api/conversations/${id}/confirm`).set(auth).send({confirmationId,stage:'high'}).expect(200);
    expect(high.body.order.status).toBe('PLACED');expect(await OrderModel.countDocuments({ownerId:owner})).toBe(1);
  },30000);
  it('delivers cart events only to the authenticated owner room',async()=>{
    const a=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const b=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:5000}).expect(200)).body.token;
    const url=`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
    const first=socketClient(url,{auth:{token:a},transports:['websocket'],forceNew:true,reconnection:false});
    const second=socketClient(url,{auth:{token:b},transports:['websocket'],forceNew:true,reconnection:false});
    try{
      await Promise.all([first,second].map(socket=>new Promise<void>((resolve,reject)=>{socket.once('connect',()=>resolve());socket.once('connect_error',reject);} )));
      let leaked=false;second.on('cart:updated',()=>{leaked=true;});
      const received=new Promise<{version:number}>(resolve=>first.once('cart:updated',resolve));
      const auth={Authorization:`Bearer ${a}`};const cart=await request(app).get('/api/cart').set(auth).expect(200);
      await request(app).post('/api/cart/items').set(auth).send({dishId:'D0001',quantity:1,cartVersion:cart.body.cart.version}).expect(200);
      expect(await received).toEqual({version:cart.body.cart.version+1});
      await new Promise(resolve=>setTimeout(resolve,150));expect(leaked).toBe(false);
    }finally{first.close();second.close();}
  },15000);
  it('disconnects a live socket when its session is revoked',async()=>{
    const external=(await request(app).post('/api/eval/token').send({diet:'veg',allergens:[],city:'Bengaluru',budget:500}).expect(200)).body.token;
    const claims=verifyToken(external,secret),firstParty=issueToken(claims.sub,'firstParty',secret,claims.sessionId);
    const socket=socketClient(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`,{auth:{token:firstParty},transports:['websocket'],forceNew:true,reconnection:false});
    try{
      await new Promise<void>((resolve,reject)=>{socket.once('connect',()=>resolve());socket.once('connect_error',reject);});
      const disconnected=new Promise<void>(resolve=>socket.once('disconnect',()=>resolve()));
      await request(app).post('/api/auth/logout').set('Authorization',`Bearer ${firstParty}`).expect(204);
      await disconnected;expect(socket.connected).toBe(false);
    }finally{socket.close();}
  },15000);
  it('signs up and logs in normal users with normalized unique identifiers',async()=>{
    const signup={name:'Demo user',email:'TEST@example.com',phone:'+911234567890',password:'long-password-1',city:'Pune'};
    await request(app).post('/api/auth/signup').send(signup).expect(201);
    await request(app).post('/api/auth/signup').send({...signup,email:'test@example.com',phone:'+911234567891'}).expect(409);
    const login=await request(app).post('/api/auth/login').send({email:'test@example.com',password:signup.password}).expect(200);
    expect(login.body.user.email).toBe('test@example.com');
    expect(login.body.user.passwordHash).toBeUndefined();
    await request(app).post('/api/auth/login').send({email:'test@example.com',password:'incorrect'}).expect(401);
  },30000);
});
