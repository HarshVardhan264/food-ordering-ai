import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { AddressModel, mongoose, OrderModel, SessionModel, User } from './db/models';
import { normalizeProfileAllergens } from './guardrails/policy';
import { issueToken, verifyToken, type SessionClaims } from './auth/token';
import { addItem, authorizeBudgetOverride, CartError, clearCart, getCart, removeItem, setConstraints, swapItem, updateItem } from './cart/service';
import { approveFirstParty, placeOrder, previewOrder } from './checkout/service';
import { createAddress, deleteAddress, listAddresses, updateAddress } from './addresses/service';
import { addFeedback, cancelOrder, getOrder, listOrders } from './orders/service';
import { getMenu, searchRestaurants } from './catalogue/service';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpServer } from './mcp/server';
import { addRecommendationCard, confirmConversation, createConversation, readConversation, runConversationTurn } from './agent/conversations';
import { SelectionError } from './agent/selection';
import type { Planner } from './agent/graph';
import { publish } from './realtime/events';

const diets=z.enum(['veg','jain','eggetarian','nonveg']);
const evalSchema=z.object({diet:diets,allergens:z.array(z.string().min(1)),city:z.string().trim().min(1),budget:z.number().finite().nonnegative()});
const normalAddress=z.object({label:z.string().min(1).max(80),city:z.string().min(1).max(100),lines:z.array(z.string().max(200)).max(5),lat:z.number().min(-90).max(90),lon:z.number().min(-180).max(180)}).strict();
const signupSchema=z.object({name:z.string().trim().min(1).max(100),email:z.string().trim().email().max(254),phone:z.string().trim().min(6).max(30),password:z.string().min(8).max(72),city:z.string().trim().min(1).max(100),address:normalAddress.optional()}).strict();
const loginSchema=z.object({email:z.string().trim().email().max(254),password:z.string().min(1).max(72)}).strict();
const profilePatchSchema=z.object({diet:diets.nullable().optional(),allergyStatus:z.enum(['known','unknown']).optional(),allergens:z.array(z.string().min(1)).max(30).optional(),budgetPaise:z.number().int().nonnegative().safe().nullable().optional()}).strict().refine(v=>Object.keys(v).length>0);
const searchSchema=z.object({city:z.string().trim().min(1).max(100).optional(),cuisine:z.string().trim().min(1).max(100).optional(),diet:diets.optional(),
  minRating:z.coerce.number().min(0).max(5).optional(),priceBand:z.coerce.number().int().min(1).max(4).optional(),
  maxPricePaise:z.coerce.number().int().min(0).optional(),maxEtaMinutes:z.coerce.number().int().min(0).optional(),maxSpiceLevel:z.coerce.number().int().min(0).max(5).optional(),cursor:z.string().optional()}).strict();
const locations:Record<string,[number,number]>={Bengaluru:[12.96801,77.58710],Chennai:[13.06893,80.27467],Delhi:[28.62248,77.21457],Hyderabad:[17.38923,78.48036],Mumbai:[19.05897,72.87822],Pune:[18.51159,73.87447]};
type AuthenticatedRequest=Request & {identity?:SessionClaims};
function asyncRoute(fn:(req:AuthenticatedRequest,res:Response)=>Promise<void>) { return (req:AuthenticatedRequest,res:Response,next:NextFunction) => { void fn(req,res).catch(next); }; }
function error(res:Response,status:number,code:string,message:string) { res.status(status).json({error:{code,message,requestId:res.locals.requestId}}); }
function budgetPaiseFloor(rupees:number):number {
  // Decimal-string arithmetic avoids crossing the supplied ceiling due to floating-point rounding.
  const [mantissa,exponentText]=rupees.toString().toLowerCase().split('e');
  const [whole,fraction='']=mantissa.split('.'),digits=BigInt(whole+fraction);
  const power=Number(exponentText??0)-fraction.length+2;
  if(power>16)return Number.MAX_SAFE_INTEGER;
  if(power< -400)return 0;
  const value=power>=0?digits*10n**BigInt(power):digits/10n**BigInt(-power);
  return Number(value>BigInt(Number.MAX_SAFE_INTEGER)?BigInt(Number.MAX_SAFE_INTEGER):value);
}

export function createApp(options:{jwtSecret:string;allowedOrigins?:string[];allowedHosts?:string[];agent?:{planner:Planner;mcpUrl:()=>URL;onToolCall?:(name:string)=>void;onToolResult?:(name:string,data:unknown,isError:boolean,args:Record<string,unknown>)=>void}}) {
  if (options.jwtSecret.length<32) throw new Error('JWT_SECRET must contain at least 32 characters');
  const app=express(); app.disable('x-powered-by'); app.use((_req,res,next)=>{ res.locals.requestId=randomUUID(); next(); });
  app.use('/api',cors({origin:(origin,done)=>done(null,!!origin && (options.allowedOrigins??[]).includes(origin)),methods:['GET','POST','PATCH','DELETE','OPTIONS'],allowedHeaders:['Content-Type','Authorization']}));
  app.use(express.json({limit:'64kb'}));
  const requireAuth=async(req:AuthenticatedRequest,res:Response,next:NextFunction)=>{
    const authorization=req.get('Authorization')??'';
    try {
      if (!authorization.startsWith('Bearer ')) throw new Error('Missing bearer');
      req.identity=verifyToken(authorization.slice(7),options.jwtSecret);
      if (!(await User.exists({_id:req.identity.sub})) || !(await SessionModel.exists({_id:req.identity.sessionId,ownerId:req.identity.sub,revokedAt:null,expiresAt:{$gt:new Date()}}))) throw new Error('Missing user or session');
      next();
    } catch { error(res,401,'UNAUTHENTICATED','Valid authentication is required.'); }
  };
  app.get('/api/health',(_req,res)=>res.json({status:'ok'}));
  app.get('/api/health/live',(_req,res)=>res.json({status:'ok'}));
  app.get('/api/health/ready',asyncRoute(async(_req,res)=>{
    if(mongoose.connection.readyState!==1||!mongoose.connection.db){res.status(503).json({status:'unavailable'});return;}
    try{await mongoose.connection.db.admin().ping();res.json({status:'ready'});}catch{res.status(503).json({status:'unavailable'});}
  }));
  const mcpOrigin=(req:Request,res:Response,next:NextFunction)=>{
    const host=req.get('host')??'';let hostname='';
    if(!/^(?:[a-z0-9.-]+|\[::1\])(?::\d+)?$/i.test(host)){error(res,403,'FORBIDDEN','Invalid host.');return;}
    try {hostname=new URL(`http://${host}`).hostname.toLowerCase();}catch {error(res,403,'FORBIDDEN','Invalid host.');return;}
    if(!(options.allowedHosts??['localhost','127.0.0.1','[::1]']).includes(hostname)){error(res,403,'FORBIDDEN','Host is not allowed.');return;}
    const origin=req.get('origin');if(origin && !(options.allowedOrigins??[]).includes(origin)){error(res,403,'FORBIDDEN','Origin is not allowed.');return;}
    next();
  };
  app.post('/mcp',mcpOrigin,requireAuth,asyncRoute(async(req,res)=>{
    const server=createMcpServer(req.identity!);
    const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
    res.on('close',()=>{void transport.close();void server.close();});
    await server.connect(transport);
    await transport.handleRequest(req,res,req.body);
  }));
  app.get('/mcp',mcpOrigin,requireAuth,(_req,res)=>res.status(405).json({jsonrpc:'2.0',error:{code:-32000,message:'Method not allowed.'},id:null}));
  app.delete('/mcp',mcpOrigin,requireAuth,(_req,res)=>res.status(405).json({jsonrpc:'2.0',error:{code:-32000,message:'Method not allowed.'},id:null}));
  app.post('/api/eval/token',asyncRoute(async(req,res)=>{
    const parsed=evalSchema.safeParse(req.body); if (!parsed.success) {error(res,400,'INVALID_INPUT','Invalid evaluation profile.');return;}
    const input=parsed.data, allergies=normalizeProfileAllergens(input.allergens);
    const budgetPaise=budgetPaiseFloor(input.budget);
    const coords=Object.hasOwn(locations,input.city)?locations[input.city]:undefined;
    const address=coords?{label:'Synthetic evaluation location',city:input.city,lines:[],lat:coords[0],lon:coords[1],synthetic:true}:null;
    const sessionId=randomUUID();
    const user=await mongoose.connection.transaction(async session=>{
      const [created]=await User.create([{kind:'eval',city:input.city,diet:input.diet,allergyStatus:'known',allergens:allergies,budgetPaise,evalBudgetRupees:input.budget,address}],{session});
      if(address)await AddressModel.create([{...address,ownerId:created._id,isDefault:true}],{session});
      await SessionModel.create([{_id:sessionId,ownerId:created._id,expiresAt:new Date(Date.now()+3600000)}],{session});
      return created;
    });
    res.json({token:issueToken(String(user._id),'external',options.jwtSecret,sessionId)});
  }));
  app.post('/api/auth/signup',asyncRoute(async(req,res)=>{
    const parsed=signupSchema.safeParse(req.body); if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid signup information.');return;}
    const input=parsed.data, phone=input.phone.replace(/[\s()-]/g,'');
    if (!/^\+?\d{6,15}$/.test(phone) || Buffer.byteLength(input.password,'utf8')>72 || (input.address && input.address.city!==input.city)) {error(res,400,'INVALID_INPUT','Invalid phone, password length or address city.');return;}
    const passwordHash=await bcrypt.hash(input.password,12);
    try {
      const sessionId=randomUUID();
      const user=await mongoose.connection.transaction(async session=>{
        const [created]=await User.create([{kind:'normal',name:input.name,emailNormalized:input.email.toLowerCase(),phoneNormalized:phone,passwordHash,city:input.city,address:input.address??null}],{session});
        if(input.address)await AddressModel.create([{...input.address,ownerId:created._id,isDefault:true}],{session});
        await SessionModel.create([{_id:sessionId,ownerId:created._id,expiresAt:new Date(Date.now()+3600000)}],{session});
        return created;
      });
      res.status(201).json({user:{id:String(user._id),name:user.name,email:user.emailNormalized,phone:user.phoneNormalized,city:user.city},accessToken:issueToken(String(user._id),'firstParty',options.jwtSecret,sessionId)});
    } catch(e) {if ((e as {code?:number}).code===11000) {error(res,409,'IDENTITY_EXISTS','Account information is already in use.');return;} throw e;}
  }));
  app.post('/api/auth/login',asyncRoute(async(req,res)=>{
    const parsed=loginSchema.safeParse(req.body); if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid login information.');return;}
    if(Buffer.byteLength(parsed.data.password,'utf8')>72){error(res,401,'UNAUTHENTICATED','Invalid email or password.');return;}
    const user=await User.findOne({emailNormalized:parsed.data.email.toLowerCase(),kind:'normal'}).select('+passwordHash');
    if (!user?.passwordHash || !(await bcrypt.compare(parsed.data.password,user.passwordHash))) {error(res,401,'UNAUTHENTICATED','Invalid email or password.');return;}
    const sessionId=randomUUID();await SessionModel.create({_id:sessionId,ownerId:user._id,expiresAt:new Date(Date.now()+3600000)});
    res.json({user:{id:String(user._id),name:user.name,email:user.emailNormalized,phone:user.phoneNormalized,city:user.city},accessToken:issueToken(String(user._id),'firstParty',options.jwtSecret,sessionId)});
  }));
  app.post('/api/auth/logout',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party user action is required.');return;}
    await SessionModel.updateOne({_id:req.identity!.sessionId,ownerId:req.identity!.sub,revokedAt:null},{$set:{revokedAt:new Date()}});
    publish({ownerId:req.identity!.sub,name:'session:revoked',data:{sessionId:req.identity!.sessionId}});res.status(204).end();
  }));
  app.get('/api/profile',requireAuth,asyncRoute(async(req,res)=>{
    const user=await User.findById(req.identity!.sub); if (!user){error(res,401,'UNAUTHENTICATED','Valid authentication is required.');return;}
    res.json({profile:{diet:user.diet,allergyStatus:user.allergyStatus,allergens:user.allergens,budgetPaise:user.budgetPaise}});
  }));
  app.patch('/api/profile',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party user action is required.');return;}
    const parsed=profilePatchSchema.safeParse(req.body);if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid profile update.');return;}
    const input=parsed.data;
    if((input.allergens!==undefined && input.allergyStatus!=='known') || (input.allergyStatus==='known' && input.allergens===undefined) || (input.allergyStatus==='unknown' && input.allergens!==undefined)){
      error(res,400,'INVALID_INPUT','Provide allergens explicitly when setting a known allergy status.');return;
    }
    const updates:Record<string,unknown>={};
    if(input.diet!==undefined)updates.diet=input.diet;
    if(input.budgetPaise!==undefined)updates.budgetPaise=input.budgetPaise;
    if(input.allergyStatus==='unknown'){updates.allergyStatus='unknown';updates.allergens=[];}
    if(input.allergyStatus==='known'){
      updates.allergyStatus='known';updates.allergens=normalizeProfileAllergens(input.allergens!);
    }
    const user=await User.findOneAndUpdate({_id:req.identity!.sub},{$set:updates,$inc:{profileVersion:1}},{returnDocument:'after',runValidators:true});
    if(!user){error(res,401,'UNAUTHENTICATED','Valid authentication is required.');return;}
    res.json({profile:{diet:user.diet,allergyStatus:user.allergyStatus,allergens:user.allergens,budgetPaise:user.budgetPaise}});
  }));
  app.get('/api/addresses',requireAuth,asyncRoute(async(req,res)=>{res.json({addresses:await listAddresses(req.identity!.sub)});}));
  app.post('/api/addresses',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party user action is required.');return;}
    const parsed=normalAddress.extend({isDefault:z.boolean().optional()}).strict().safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid address.');return;}
    res.status(201).json({address:await createAddress(req.identity!.sub,parsed.data)});
  }));
  app.patch('/api/addresses/:addressId',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party user action is required.');return;}
    const parsed=normalAddress.extend({isDefault:z.boolean().optional()}).partial().strict().refine(v=>Object.keys(v).length>0).safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid address update.');return;}
    res.json({address:await updateAddress(req.identity!.sub,req.params.addressId,parsed.data)});
  }));
  app.delete('/api/addresses/:addressId',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party user action is required.');return;}
    await deleteAddress(req.identity!.sub,req.params.addressId);res.status(204).end();
  }));
  app.get('/api/restaurants',requireAuth,asyncRoute(async(req,res)=>{
    const parsed=searchSchema.safeParse(req.query);if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid search filters.');return;}
    res.json(await searchRestaurants(req.identity!.sub,parsed.data));
  }));
  app.get('/api/restaurants/:restaurantId/menu',requireAuth,asyncRoute(async(req,res)=>{
    res.json(await getMenu(req.identity!.sub,req.params.restaurantId));
  }));
  app.get('/api/cart',requireAuth,asyncRoute(async(req,res)=>{res.json({cart:await getCart(req.identity!.sub)});}));
  app.post('/api/cart/items',requireAuth,asyncRoute(async(req,res)=>{
    const parsed=z.object({dishId:z.string().min(1),quantity:z.number().int().min(1).max(99),cartVersion:z.number().int().nonnegative()}).strict().safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid cart item.');return;}
    res.json({cart:await addItem(req.identity!.sub,parsed.data)});
  }));
  app.patch('/api/cart/items/:dishId',requireAuth,asyncRoute(async(req,res)=>{
    const parsed=z.object({quantity:z.number().int().min(1).max(99),cartVersion:z.number().int().nonnegative()}).strict().safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid cart item.');return;}
    res.json({cart:await updateItem(req.identity!.sub,{dishId:req.params.dishId,...parsed.data})});
  }));
  app.delete('/api/cart/items/:dishId',requireAuth,asyncRoute(async(req,res)=>{
    const parsed=z.object({cartVersion:z.number().int().nonnegative()}).strict().safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid cart version.');return;}
    res.json({cart:await removeItem(req.identity!.sub,{dishId:req.params.dishId,...parsed.data})});
  }));
  app.post('/api/cart/clear',requireAuth,asyncRoute(async(req,res)=>{
    const parsed=z.object({cartVersion:z.number().int().nonnegative()}).strict().safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid cart version.');return;}
    res.json({cart:await clearCart(req.identity!.sub,parsed.data.cartVersion)});
  }));
  app.post('/api/cart/swap',requireAuth,asyncRoute(async(req,res)=>{
    const parsed=z.object({fromDishId:z.string().min(1),toDishId:z.string().min(1),quantity:z.number().int().min(1).max(99),cartVersion:z.number().int().nonnegative()}).strict().safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid cart swap.');return;}
    res.json({cart:await swapItem(req.identity!.sub,parsed.data)});
  }));
  app.post('/api/cart/constraints',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party user action is required.');return;}
    const parsed=z.object({cartVersion:z.number().int().nonnegative(),maxTotalPaise:z.number().int().nonnegative().safe().nullable(),maxEtaMinutes:z.number().int().nonnegative().safe().nullable()}).strict().safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid order constraints.');return;}
    res.json({cart:await setConstraints(req.identity!.sub,parsed.data)});
  }));
  app.post('/api/cart/budget-override/approve',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party user action is required.');return;}
    const parsed=z.object({cartVersion:z.number().int().nonnegative(),maxTotalPaise:z.number().int().nonnegative().safe()}).strict().safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid budget override.');return;}
    res.json({cart:await authorizeBudgetOverride(req.identity!.sub,parsed.data)});
  }));
  app.post('/api/checkout/preview',requireAuth,asyncRoute(async(req,res)=>{
    const parsed=z.object({cartVersion:z.number().int().nonnegative()}).strict().safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid cart version.');return;}
    res.status(201).json(await previewOrder(req.identity!.sub,parsed.data.cartVersion));
  }));
  app.post('/api/checkout/:confirmationId/approve',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party approval is required.');return;}
    res.json(await approveFirstParty(req.identity!.sub,req.params.confirmationId,false));
  }));
  app.post('/api/checkout/:confirmationId/high-value-approve',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party approval is required.');return;}
    res.json(await approveFirstParty(req.identity!.sub,req.params.confirmationId,true));
  }));
  app.post('/api/orders',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party order flow is required.');return;}
    const parsed=z.object({confirmationId:z.string().min(1).max(200)}).strict().safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','A confirmation ID is required.');return;}
    res.status(201).json({order:await placeOrder(req.identity!.sub,parsed.data.confirmationId,'firstParty')});
  }));
  app.get('/api/orders',requireAuth,asyncRoute(async(req,res)=>{
    const query=z.object({cursor:z.string().min(1).optional()}).strict().safeParse(req.query);
    if(!query.success){error(res,400,'INVALID_INPUT','Invalid order cursor.');return;}
    res.json(await listOrders(req.identity!.sub,query.data.cursor));
  }));
  app.get('/api/orders/:orderId',requireAuth,asyncRoute(async(req,res)=>{
    res.json({order:await getOrder(req.identity!.sub,req.params.orderId)});
  }));
  app.post('/api/orders/:orderId/cancel',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party user action is required.');return;}
    res.json({order:await cancelOrder(req.identity!.sub,req.params.orderId)});
  }));
  app.post('/api/orders/:orderId/feedback',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party user action is required.');return;}
    const parsed=z.object({rating:z.number().int().min(1).max(5),comment:z.string().trim().max(2000).optional()}).strict().safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid feedback.');return;}
    res.status(201).json({feedback:await addFeedback(req.identity!.sub,req.params.orderId,parsed.data)});
  }));
  app.post('/api/conversations',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party user action is required.');return;}
    res.status(201).json(await createConversation(req.identity!.sub));
  }));
  app.get('/api/conversations/:conversationId',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party user action is required.');return;}
    res.json(await readConversation(req.identity!.sub,req.params.conversationId));
  }));
  app.post('/api/conversations/:conversationId/messages',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party user action is required.');return;}
    const parsed=z.object({text:z.string().trim().min(1).max(2000),city:z.string().trim().min(1).max(100).optional()}).strict().safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid conversation message.');return;}
    if(!options.agent){error(res,503,'GENIE_UNAVAILABLE','Genie is not configured.');return;}
    res.status(200);res.setHeader('Content-Type','text/event-stream');res.setHeader('Cache-Control','no-cache, no-transform');res.setHeader('X-Accel-Buffering','no');res.flushHeaders();
    const send=(event:string,data:unknown)=>{if(!res.writableEnded&&!res.destroyed)res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);};
    try{await runConversationTurn(req.identity!.sub,req.identity!.sessionId,req.params.conversationId,parsed.data.text,{...options.agent,jwtSecret:options.jwtSecret},send,parsed.data.city);send('done',{});}
    catch(err){send('error',{code:err instanceof CartError?err.code:'GENIE_ERROR',message:err instanceof CartError?err.message:'Genie could not complete that request. Please try again.'});}
    finally{res.end();}
  }));
  app.post('/api/conversations/:conversationId/recommendation-items',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party user action is required.');return;}
    const parsed=z.object({optionSetId:z.string().uuid(),optionIndex:z.number().int().min(0).max(20),itemIndex:z.number().int().min(0).max(1)}).strict().safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid recommendation selection.');return;}
    if(!options.agent){error(res,503,'GENIE_UNAVAILABLE','Genie is not configured.');return;}
    try{const result=await addRecommendationCard(req.identity!.sub,req.identity!.sessionId,req.params.conversationId,parsed.data,{...options.agent,jwtSecret:options.jwtSecret});res.json({cart:result.cart});}
    catch(err){if(err instanceof SelectionError){res.status(409).json({error:{code:err.code,message:err.message,...(err.updated?{updated:err.updated}:{}),requestId:res.locals.requestId}});return;}throw err;}
  }));
  app.post('/api/conversations/:conversationId/confirm',requireAuth,asyncRoute(async(req,res)=>{
    if(req.identity!.channel!=='firstParty'){error(res,403,'FORBIDDEN','First-party user action is required.');return;}
    const parsed=z.object({confirmationId:z.string().min(1).max(200),stage:z.enum(['normal','high'])}).strict().safeParse(req.body);
    if(!parsed.success){error(res,400,'INVALID_INPUT','Invalid confirmation.');return;}
    if(!options.agent){error(res,503,'GENIE_UNAVAILABLE','Genie is not configured.');return;}
    res.json(await confirmConversation(req.identity!.sub,req.identity!.sessionId,req.params.conversationId,parsed.data.confirmationId,parsed.data.stage,{...options.agent,jwtSecret:options.jwtSecret}));
  }));
  app.use((err:unknown,_req:Request,res:Response,_next:NextFunction)=>{
    if ((err as {type?:string}).type==='entity.parse.failed'){error(res,400,'INVALID_INPUT','Malformed JSON.');return;}
    if ((err as {type?:string}).type==='entity.too.large'){error(res,413,'INVALID_INPUT','Request body is too large.');return;}
    if(err instanceof CartError){error(res,err.status,err.code,err.message);return;}
    error(res,500,'INTERNAL_ERROR','The request could not be completed.');
  });
  return app;
}
