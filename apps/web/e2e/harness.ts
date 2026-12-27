import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { DishModel, mongoose, OrderModel, RestaurantModel } from '../../server/src/db/models';
import { advanceDueOrders } from '../../server/src/orders/service';
import { seedDataset } from '../../server/src/db/seed';
import { createApp } from '../../server/src/app';
import { attachRealtime } from '../../server/src/realtime/socket';
import type { Plan, Planner } from '../../server/src/agent/graph';

process.env.MONGOMS_DOWNLOAD_DIR ??= fileURLToPath(new URL('../../../node_modules/.cache/mongodb-memory-server/',import.meta.url));
process.env.MONGOMS_VERSION ??= '7.0.24';
process.env.VITE_API_MODE='real';process.env.VITE_PROXY_TARGET='http://127.0.0.1:3199';
const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});await mongoose.connect(mongo.getUri());await seedDataset();
const step=(tool:Plan['tool'],args:Record<string,unknown>):Plan=>({kind:'tool',question:null,tool,argumentsJson:JSON.stringify(args),dishId:null});
// Scripted planner is only a browser integration fixture, never a model evaluation.
const planner:Planner=async({request,observations})=>{
  if(request==='add jeera rice too my cart')return {kind:'ask',question:'Royal Point 3 does not serve jeera rice. Would you like to search for a different restaurant that offers jeera rice?',tool:null,argumentsJson:null,dishId:null};
  if(request==='I would like jeera rice and a vegetable dish.')return {kind:'ask',question:'Which restaurant would you like to order the jeera rice and vegetable dish from?',tool:null,argumentsJson:null,dishId:null};
  if(!observations.some(o=>o.name==='get_menu'))return step('get_menu',{restaurantId:'R001'});
  if(!observations.some(o=>o.name==='add_to_cart'&&!o.isError))return step('add_to_cart',{dishId:'D0001',quantity:1});
  return step('preview_order',{});
};
const secret='browser-test-secret-at-least-32-characters';
const app=createApp({jwtSecret:secret,allowedOrigins:['http://127.0.0.1:5199'],agent:{planner,mcpUrl:()=>new URL('http://127.0.0.1:3199/mcp')}});
// Test-only local control: make one order due and run the real simulator.
app.post('/api/__test__/advance',async(req,res)=>{await OrderModel.updateOne({_id:req.body.orderId},{$set:{nextTransitionAt:new Date(Date.now()-100)}});await advanceDueOrders();res.sendStatus(204);});
// Local fixture only: simulate a catalogue change after a card was presented.
app.post('/api/__test__/catalogue',async(req,res)=>{
  if(typeof req.body.dishId==='string'&&Number.isInteger(req.body.price))await DishModel.updateOne({id:req.body.dishId},{$set:{price:req.body.price}});
  if(typeof req.body.restaurantId==='string'&&typeof req.body.isOpen==='boolean')await RestaurantModel.updateOne({id:req.body.restaurantId},{$set:{is_open:req.body.isOpen}});
  res.sendStatus(204);
});
const backend=await new Promise<ReturnType<typeof app.listen>>(resolve=>{const server=app.listen(3199,'127.0.0.1',()=>resolve(server));});
const realtime=attachRealtime(backend,{jwtSecret:secret,allowedOrigins:['http://127.0.0.1:5199']});
const vite=await createServer({configFile:fileURLToPath(new URL('../vite.config.ts',import.meta.url)),server:{host:'127.0.0.1',port:5199,strictPort:true}});await vite.listen();
console.log(`Browser test server ready on ${(vite.httpServer!.address() as AddressInfo).port}`);
async function close(){await vite.close();await realtime.close();await mongoose.disconnect();await mongo.stop();}
process.on('SIGTERM',()=>void close().then(()=>process.exit(0)));process.on('SIGINT',()=>void close().then(()=>process.exit(0)));
