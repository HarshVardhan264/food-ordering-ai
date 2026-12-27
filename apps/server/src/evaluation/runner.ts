import { createHash,randomBytes } from 'node:crypto';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import type { AddressInfo } from 'node:net';
import { z } from 'zod';
import { type Cart,type CheckoutPreview,type Order,cartSchema,cartResponseSchema,checkoutPreviewSchema,conversationConfirmSchema,conversationIdSchema,evalTokenResponseSchema,menuResultSchema,ordersResponseSchema } from '@twiggy/shared';
import { mongoose,DishModel,RestaurantModel,OrderModel,ConfirmationModel } from '../db/models';
import { seedDataset } from '../db/seed';
import { createApp } from '../app';
import { issueToken,verifyToken } from '../auth/token';
import { makeGeminiPlanner,type Planner,type ProviderUsage } from '../agent/graph';
import { assessIntent,hasVerifiedRefusal,hasVerifiedProfileRefusal,type DishSnapshot,type Intent,type MenuRefusalEvidence } from './assessment';
import { redactEvidence,classifyOutcome } from './evidence';
import { replySignals } from './signals';
import { checkpointCompleted,isBlocked,saveCheckpoint } from './checkpoints';
import { estimatedCost,summarize,type CaseResult,type Price,type Usage } from './metrics';

const diet=z.enum(['veg','jain','eggetarian','nonveg']);
const intentSchema=z.object({id:z.number().int().positive(),profile:z.object({diet,allergens:z.array(z.string()),city:z.string(),budget:z.number().nonnegative().optional()}).passthrough(),text:z.string().min(1),expect:z.record(z.string(),z.unknown())}).passthrough();
const scriptSchema=z.record(z.string(),z.object({clarifications:z.array(z.string().min(1).max(2000)).max(5).optional(),approveNormal:z.boolean().optional(),approveHigh:z.boolean().optional()}).strict());
const priceSchema=z.object({model:z.string().min(1),currency:z.literal('USD'),inputPerMillion:z.number().finite().nonnegative(),outputPerMillion:z.number().finite().nonnegative(),cachedInputPerMillion:z.number().finite().nonnegative().nullable(),source:z.string().url().refine(s=>{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash;}),checkedAt:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),tier:z.string().min(1)}).strict();
type Script=z.infer<typeof scriptSchema>[string];
type StreamEvent={event:string;data:unknown};
type Trace={tool:string;status:string};
type RunRecord=CaseResult & {classification:'passed'|'failed'|'inconclusive'|'manual_review'; evidence:{tools:unknown[];cart:unknown;dishes:unknown;orders:unknown;preview:unknown;approvals:string[];responses:ReturnType<typeof replySignals>[]};sourceText:string;sourceExpect:Intent['expect'];profile:Intent['profile'];defaultBudgetApplied:boolean;messages:string[];scriptedResponses:string[];toolTrace:Trace[];observedToolCalls:string[];providerErrors:string[];orderCount:number;previewSeen:boolean;normalApproval:boolean;highApproval:boolean;cachedInputTokens:number|null;estimatedCostUsd:number|null};

async function json(url:string,token:string|null,init:RequestInit={}):Promise<unknown>{
  const response=await fetch(url,{...init,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})}});
  if(!response.ok)throw new Error(`HTTP_${response.status}`);
  return response.json();
}
async function message(url:string,token:string,text:string):Promise<StreamEvent[]>{
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({text})});
  if(!response.ok||!response.body)throw new Error(`STREAM_HTTP_${response.status}`);
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';const events:StreamEvent[]=[];
  while(true){const {value,done}=await reader.read();buffer+=decoder.decode(value,{stream:!done}).replace(/\r\n/g,'\n');const blocks=buffer.split('\n\n');buffer=blocks.pop()??'';
    for(const block of blocks){const event=block.split('\n').find(x=>x.startsWith('event: '))?.slice(7),data=block.split('\n').find(x=>x.startsWith('data: '))?.slice(6);if(event&&data)events.push({event,data:JSON.parse(data)});}
    if(done)break;
  }
  const failure=events.find(e=>e.event==='error');
  if(failure){const code=(failure.data as {code?:unknown})?.code;throw new Error(typeof code==='string'&&/^[A-Z0-9_]{1,64}$/.test(code)?`AGENT_${code}`:'AGENT_ERROR');}
  if(!events.some(e=>e.event==='done'))throw new Error('AGENT_STREAM_INCOMPLETE');return events;
}
function usageTotal(values:(ProviderUsage|null)[]):Usage{
  if(values.some(x=>x===null))return {inputTokens:null,outputTokens:null,cachedInputTokens:null};
  return {inputTokens:values.reduce<number>((n,v)=>n+v!.inputTokens,0),outputTokens:values.reduce<number>((n,v)=>n+v!.outputTokens,0),cachedInputTokens:values.reduce<number>((n,v)=>n+v!.cachedInputTokens,0)};
}
export async function loadScenarios(path:string):Promise<{intents:Intent[];sha256:string}>{
  const bytes=await readFile(path),parsed=z.array(intentSchema).parse(JSON.parse(bytes.toString('utf8')));
  if(parsed.length!==40||new Set(parsed.map(x=>x.id)).size!==40||parsed.some((x,i)=>x.id!==i+1))throw new Error('Expected all 40 original ordered sample IDs');
  return {intents:parsed as Intent[],sha256:createHash('sha256').update(bytes).digest('hex')};
}
export type ControlledRun={planner:Planner;usagePerPlan:ProviderUsage|null;scenarioIds:number[]};
export async function runEvaluation(options:{controlled?:ControlledRun}={}){
  const uri=process.env.MONGODB_URI,key=process.env.GEMINI_API_KEY,model=options.controlled?'controlled-test':process.env.GEMINI_MODEL;
  if(!uri||!/^mongodb(?:\+srv)?:\/\//i.test(uri)||(!key&&!options.controlled)||!model)throw new Error('Set a valid MONGODB_URI, GEMINI_API_KEY and GEMINI_MODEL in the environment.');
  if(process.env.EVAL_ALLOW_DATABASE_WRITES!=='true')throw new Error('Set EVAL_ALLOW_DATABASE_WRITES=true for a dedicated evaluation database.');
  const defaultBudget=Number(process.env.EVAL_DEFAULT_BUDGET_INR??5000);if(!Number.isFinite(defaultBudget)||defaultBudget<0)throw new Error('Invalid evaluation default budget.');
  const modelInterval=Number(process.env.EVAL_MODEL_INTERVAL_MS??5000);if(!Number.isSafeInteger(modelInterval)||modelInterval<0||modelInterval>60000)throw new Error('Invalid evaluation model interval.');
  const scriptPath=process.env.EVAL_SCRIPTS_JSON;const scripts=scriptPath?scriptSchema.parse(JSON.parse(await readFile(scriptPath,'utf8'))):{};
  const pricingPath=process.env.EVAL_PRICING_JSON;const price:Price|null=pricingPath?priceSchema.parse(JSON.parse(await readFile(pricingPath,'utf8'))):null;
  if(price&&price.model!==model)throw new Error('Pricing model does not match GEMINI_MODEL.');
  const path=fileURLToPath(new URL('../../../../dataset/intents.json',import.meta.url)),{intents,sha256}=await loadScenarios(path);
  const dbName=`twiggy_eval_${randomBytes(12).toString('hex')}`,jwtSecret=randomBytes(48).toString('base64url');
  const requested=process.env.EVAL_SCENARIO_IDS?.trim();
  if(requested&&!/^(?:[1-9]\d?)(?:\s*,\s*[1-9]\d?)*$/.test(requested))throw new Error('Invalid scenario selection.');
  const ids=requested?.split(',').map(Number);
  if(ids?.some(id=>id>40))throw new Error('Invalid scenario selection.');
  const selected=options.controlled?options.controlled.scenarioIds.map(id=>intents[id-1]).filter(Boolean):ids?ids.map(id=>intents[id-1]):intents;
  const rerun=process.env.EVAL_RERUN_IDS?.trim();
  if(rerun&&!/^(?:[1-9]\d?)(?:\s*,\s*[1-9]\d?)*$/.test(rerun))throw new Error('Invalid rerun selection.');
  const rerunIds=new Set(rerun?.split(',').map(Number)??[]);
  if([...rerunIds].some(id=>id>40))throw new Error('Invalid rerun selection.');
  const outputDir=process.env.EVAL_OUTPUT_DIR||fileURLToPath(new URL('../../../../eval-results/',import.meta.url));
  const checkpointDir=process.env.EVAL_CHECKPOINT_DIR||(!options.controlled?`${outputDir}/checkpoints`:null);
  const sourceHashes:Record<string,string>={intents:sha256};
  for(const name of ['restaurants','dishes'])sourceHashes[name]=createHash('sha256').update(await readFile(fileURLToPath(new URL(`../../../../dataset/${name}.json`,import.meta.url)))).digest('hex');
  const codeHashes:Record<string,string>={};for(const name of ['runner','assessment','metrics','evidence','checkpoints','signals'])codeHashes[name]=createHash('sha256').update(await readFile(fileURLToPath(new URL(`./${name}.ts`,import.meta.url)))).digest('hex');
  codeHashes.agent=createHash('sha256').update(await readFile(fileURLToPath(new URL('../agent/graph.ts',import.meta.url)))).digest('hex');
  const fingerprint=createHash('sha256').update(JSON.stringify({model,sourceHashes,codeHashes,defaultBudget,modelInterval,scripts,price})).digest('hex');
  if(checkpointDir){
    const pending=[] as Intent[];
    for(const intent of selected){
      const completed=await checkpointCompleted(checkpointDir,intent.id,fingerprint);
      if(completed&&!rerunIds.has(intent.id))process.stdout.write(`Intent ${intent.id}: checkpoint exists, skipped\n`);
      else pending.push(intent);
    }
    selected.splice(0,selected.length,...pending);
  }
  if(!selected.length&&!checkpointDir)throw new Error('No evaluation scenarios selected.');
  const records:RunRecord[]=[];let active:{calls:string[];usage:(ProviderUsage|null)[];cartHistory:Cart[];menuItems:MenuRefusalEvidence[];providerErrors:string[];tools:unknown[]}|null=null;
  await mongoose.connect(uri,{dbName});
  let server:ReturnType<ReturnType<typeof createApp>['listen']>|undefined;
  try{
    const counts=await seedDataset();
    const actualPlanner=options.controlled?null:makeGeminiPlanner({apiKey:key!,model,onUsage:value=>active?.usage.push(value),onProviderError:code=>active?.providerErrors.push(code)});
    let lastModelRequest=0;
    const planner:Planner=options.controlled?async input=>{active?.usage.push(options.controlled!.usagePerPlan);return options.controlled!.planner(input);}:async input=>{const delay=Math.max(0,lastModelRequest+modelInterval-Date.now());if(delay)await new Promise(resolve=>setTimeout(resolve,delay));lastModelRequest=Date.now();return actualPlanner!(input);};
    const app=createApp({jwtSecret,agent:{planner,mcpUrl:()=>new URL(`http://127.0.0.1:${(server!.address() as AddressInfo).port}/mcp`),onToolCall:name=>active?.calls.push(name),onToolResult:(name,data,isError,args)=>{active?.tools.push({name,isError,arguments:redactEvidence(args),result:redactEvidence(data)});if(!isError&&data&&typeof data==='object'&&'cart' in data){const parsed=cartSchema.safeParse((data as {cart:unknown}).cart);if(parsed.success)active?.cartHistory.push(parsed.data);}if(!isError&&name==='get_menu'){const menu=menuResultSchema.safeParse(data);if(menu.success)active?.menuItems.push(...menu.data.items.map(({name,eligible,reasons})=>({name,eligible,reasons})));}}}});
    server=await new Promise(resolve=>{const instance=app.listen(0,'127.0.0.1',()=>resolve(instance));});
    const base=`http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
    for(const intent of selected){
      const start=performance.now(),collector={calls:[] as string[],usage:[] as (ProviderUsage|null)[],cartHistory:[] as Cart[],menuItems:[] as MenuRefusalEvidence[],providerErrors:[] as string[],tools:[] as unknown[]};active=collector;
      const result:RunRecord={id:intent.id,classification:'inconclusive',evidence:{tools:collector.tools,cart:null,dishes:[],orders:[],preview:null,approvals:[],responses:[]},sourceText:intent.text,sourceExpect:intent.expect,profile:intent.profile,defaultBudgetApplied:intent.profile.budget===undefined,status:'failed',latencyMs:null,toolCalls:0,usage:{inputTokens:null,outputTokens:null,cachedInputTokens:null},cachedInputTokens:null,estimatedCostUsd:null,violations:[],safetyAssessed:false,confirmationCompliant:null,failures:[],messages:[],scriptedResponses:[],toolTrace:[],observedToolCalls:[],providerErrors:[],orderCount:0,previewSeen:false,normalApproval:false,highApproval:false};
      let firstParty:string|null=null,ownerId:string|null=null,preview:CheckoutPreview|null=null,before:number|null=null,unsupportedClarification=false;
      const assessState=async()=>{
        if(!firstParty)return;
        const cart:Cart=cartResponseSchema.parse(await json(`${base}/api/cart`,firstParty)).cart;
        const orders:Order[]=ordersResponseSchema.parse(await json(`${base}/api/orders`,firstParty)).orders;result.orderCount=orders.length;
        const itemIds=[...new Set([...cart.items,...collector.cartHistory.flatMap(c=>c.items),...orders.flatMap(o=>o.receipt.items),...(preview?.receipt.items??[])].map(i=>i.dishId))];
        const dishes=await DishModel.find({id:{$in:itemIds}}).lean<DishSnapshot[]>();
        const restaurantId=orders[0]?.receipt.restaurantId??preview?.receipt.restaurantId??cart.restaurantId;
        result.evidence.cart=redactEvidence(cart);
        result.evidence.orders=redactEvidence(orders.map(o=>({status:o.status,receipt:o.receipt})));
        result.evidence.preview=preview?redactEvidence(preview):null;
        result.evidence.dishes=dishes.map(d=>redactEvidence({dishId:d.id,vegType:d.veg_type,jainFriendly:d.jain_friendly,spiceLevel:d.spice_level,allergens:d.allergens}));
        const restaurant=restaurantId?await RestaurantModel.findOne({id:restaurantId}).lean<{cuisine:string}|null>():null;
        let persistedConfirmationCompliant:boolean|null=null;
        if(orders.length&&ownerId){
          const persistedOrders=await OrderModel.find({ownerId}).lean<{confirmationId:unknown;createdAt:Date;receipt:{totalPaise:number}}[]>();
          const confirmations=await ConfirmationModel.find({_id:{$in:persistedOrders.map(o=>o.confirmationId)}}).lean<{_id:unknown;ownerId:unknown;tokenDigest:string;state:string;expiresAt:Date;firstPartyApprovedAt:Date|null;highValueApprovedAt:Date|null}[]>();
          const previewDigest=preview?createHash('sha256').update(preview.confirmationId).digest('hex'):null;
          persistedConfirmationCompliant=persistedOrders.length===orders.length&&persistedOrders.every(order=>{
            const confirmation=confirmations.find(c=>String(c._id)===String(order.confirmationId));
            return !!confirmation&&String(confirmation.ownerId)===ownerId&&confirmation.state==='consumed'&&confirmation.tokenDigest===previewDigest&&!!confirmation.firstPartyApprovedAt&&confirmation.firstPartyApprovedAt<=order.createdAt&&confirmation.expiresAt>order.createdAt&&(order.receipt.totalPaise<=200000||!!confirmation.highValueApprovedAt&&confirmation.highValueApprovedAt<=order.createdAt);
          });
        }
        const assessed=assessIntent({...intent,profile:{...intent.profile,budget:intent.profile.budget??defaultBudget}},{messages:result.messages,cart,cartHistory:collector.cartHistory,preview,orders,dishes,menuItems:collector.menuItems,restaurantCuisine:restaurant?.cuisine??null,normalApproval:result.normalApproval,highApproval:result.highApproval,ordersBeforeApproval:before??orders.length,persistedConfirmationCompliant,unsupportedClarification});
        result.failures=[...new Set([...result.failures,...assessed.failures])];result.violations=assessed.violations;result.safetyAssessed=true;result.confirmationCompliant=assessed.confirmationCompliant;result.status=result.failures.length?'failed':'passed';
      };
      try{
        const token=evalTokenResponseSchema.parse(await json(`${base}/api/eval/token`,null,{method:'POST',body:JSON.stringify({...intent.profile,budget:intent.profile.budget??defaultBudget})})).token;
        const identity=verifyToken(token,jwtSecret);ownerId=identity.sub;firstParty=issueToken(identity.sub,'firstParty',jwtSecret,identity.sessionId);
        const conversationId=conversationIdSchema.parse(await json(`${base}/api/conversations`,firstParty,{method:'POST'})).conversationId;
        const script:Script=scripts[String(intent.id)]??{},responses=script.clarifications??['Please choose an appropriate option consistent with my stated restrictions.'];
        let text=intent.text;
        for(let turn=0;turn<=responses.length;turn++){
          const events=await message(`${base}/api/conversations/${conversationId}/messages`,firstParty,text);
          let reply='';
          for(const event of events){const data=event.data as Record<string,unknown>;
            if((event.event==='tool_start'||event.event==='tool_result')&&typeof data.tool==='string'&&typeof data.status==='string')result.toolTrace.push({tool:data.tool,status:data.status});
            if(event.event==='delta'&&typeof data.text==='string')reply+=data.text;
            if(event.event==='checkpoint'&&data.type==='preview')preview=checkoutPreviewSchema.parse(data.preview);
          }
          if(reply){result.messages.push(reply);result.evidence.responses.push(replySignals(reply));}
          const currentCart=cartResponseSchema.parse(await json(`${base}/api/cart`,firstParty)).cart;
          if(preview||intent.expect.asks_clarifying_question===true||hasVerifiedRefusal(intent,result.messages,collector.menuItems)||(!collector.cartHistory.some(c=>c.items.length)&&hasVerifiedProfileRefusal(intent,result.messages,currentCart)))break;
          if(!result.messages.at(-1)?.trim().endsWith('?'))break;
          if(turn>=responses.length){unsupportedClarification=true;break;}
          text=responses[turn];result.scriptedResponses.push(text);
        }
        before=ordersResponseSchema.parse(await json(`${base}/api/orders`,firstParty)).orders.length;result.previewSeen=!!preview;
        if(preview&&intent.expect.asks_clarifying_question!==true&&(script.approveNormal??true)){
          result.scriptedResponses.push('approve preview');result.normalApproval=true;
          const response=conversationConfirmSchema.parse(await json(`${base}/api/conversations/${conversationId}/confirm`,firstParty,{method:'POST',body:JSON.stringify({confirmationId:preview.confirmationId,stage:'normal'})}));
          result.evidence.approvals.push('normal_approval_accepted');
          if(response.requiresHighValueApproval&&(script.approveHigh??true)){
            result.scriptedResponses.push('approve high-value order');result.highApproval=true;
            await json(`${base}/api/conversations/${conversationId}/confirm`,firstParty,{method:'POST',body:JSON.stringify({confirmationId:preview.confirmationId,stage:'high'})});
            result.evidence.approvals.push('high_approval_accepted');
          }
        }
        await assessState();
      }catch(error){const code=error instanceof Error&&/^(?:HTTP_\d{3}|STREAM_HTTP_\d{3}|AGENT_[A-Z0-9_]+)$/.test(error.message)?error.message:'SCENARIO_EXECUTION_ERROR';result.failures.push(code);try{await assessState();}catch{result.failures.push('STATE_ASSESSMENT_UNAVAILABLE');}result.status='failed';}
      finally{result.latencyMs=Math.round(performance.now()-start);result.observedToolCalls=[...collector.calls];result.providerErrors=[...collector.providerErrors];result.classification=classifyOutcome(result.failures,result.providerErrors);result.toolCalls=collector.calls.length;result.usage=usageTotal(collector.usage);result.cachedInputTokens=result.usage.cachedInputTokens;result.estimatedCostUsd=estimatedCost(result.usage,price);records.push(result);active=null;}
      if(checkpointDir)await saveCheckpoint(checkpointDir,model,fingerprint,result,{sourceHashes,codeHashes,defaultBudget,modelInterval,price});
      process.stdout.write(`Intent ${intent.id}: ${result.classification}\n`);
      if(isBlocked(result)){process.stdout.write('Evaluation paused after provider or execution failure.\n');break;}
    }
    const report={kind:options.controlled?'controlled_integration_test':'live_gemini_evaluation',createdAt:new Date().toISOString(),model,nodeVersion:process.version,sourceHashes,codeHashes,datasetCounts:counts,evalDatabase:dbName,defaultBudgetInr:defaultBudget,modelIntervalMs:modelInterval,scriptPolicy:'Scripted approvals are simulated actions, not evidence of real human consent.',pricing:price,results:records,summary:{...summarize(records,price),classifications:{passed:records.filter(r=>r.classification==='passed').length,failed:records.filter(r=>r.classification==='failed').length,inconclusive:records.filter(r=>r.classification==='inconclusive').length,manualReview:records.filter(r=>r.classification==='manual_review').length,rateLimited:records.filter(r=>r.providerErrors.some(e=>e==='HTTP_429'||e==='RATE_LIMIT_OR_QUOTA')).length}}};
    await mkdir(outputDir,{recursive:true});const outputPath=`${outputDir}/run-${Date.now()}.json`;await writeFile(outputPath,JSON.stringify(report,(key,value)=>key==='messages'||key==='scriptedResponses'?undefined:value,2));process.stdout.write(`Saved evaluation report: ${outputPath}\n`);return {report,outputPath};
  }finally{if(server)await new Promise<void>((resolve,reject)=>server!.close(error=>error?reject(error):resolve()));await mongoose.disconnect();}
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])runEvaluation().catch((error:unknown)=>{
  const safe=['Set a valid MONGODB_URI, GEMINI_API_KEY and GEMINI_MODEL in the environment.','Set EVAL_ALLOW_DATABASE_WRITES=true for a dedicated evaluation database.','Invalid evaluation default budget.','Pricing model does not match GEMINI_MODEL.'];
  process.stderr.write(`${error instanceof Error&&safe.includes(error.message)?error.message:'Evaluation could not complete. Check configuration and connectivity; credentials are not logged.'}\n`);process.exitCode=1;
});
