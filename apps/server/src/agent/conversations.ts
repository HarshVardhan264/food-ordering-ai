import { createHash, randomUUID } from 'node:crypto';
import type { Types } from 'mongoose';
import { ConversationModel, MessageModel, mongoose } from '../db/models';
import { authorizeBudgetOverride, CartError, getAuthorizedBudgetCeiling, getCart, setConstraints } from '../cart/service';
import { approveFirstParty } from '../checkout/service';
import { issueToken } from '../auth/token';
import { makeGenieGraph, type HistoryEntry, type Planner, type ToolClient } from './graph';
import { connectGenieTools } from './mcp-client';
import { budgetReply } from './budget';
import { contextualBudget, extractConstraints, mergeConstraints } from './constraints';
import { estimateRecommendedEta } from '../catalogue/service';
import { recommendationSchema, type Recommendation } from '@twiggy/shared';
import { addStoredSelection, ordinal, SelectionError, type StoredOptions } from './selection';
import { isDiscovery } from './discovery';

type Conversation={_id:Types.ObjectId;ownerId:Types.ObjectId;pendingDigest:string|null;pendingStage:'none'|'normal'|'high';pendingHigh:boolean;runId:string|null;runUntil:Date|null;stateVersion:number;recommendationSet:StoredOptions|null};
type Message={_id:Types.ObjectId;role:'user'|'assistant';content:string;sequence:number};
type Sender=(event:string,data:unknown)=>void;
export type AgentConfig={planner:Planner;mcpUrl:()=>URL;jwtSecret:string;onToolCall?:(name:string)=>void;onToolResult?:(name:string,data:unknown,isError:boolean,args:Record<string,unknown>)=>void};
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');

async function acquire(ownerId:string,id:string){
  if(!mongoose.isValidObjectId(id))throw new CartError('NOT_FOUND',404,'Conversation not found.');
  const runId=randomUUID(),now=new Date();
  const conversation=await ConversationModel.findOneAndUpdate({_id:id,ownerId,$or:[{runUntil:null},{runUntil:{$lt:now}}]},{$set:{runId,runUntil:new Date(now.getTime()+300000)}},{returnDocument:'after'}).select('+pendingDigest +runId +recommendationSet').lean<Conversation|null>();
  if(!conversation){if(!(await ConversationModel.exists({_id:id,ownerId})))throw new CartError('NOT_FOUND',404,'Conversation not found.');throw new CartError('CONVERSATION_BUSY',409,'A conversation action is already running.');}
  return {conversation,runId};
}
async function release(ownerId:string,id:string,runId:string){await ConversationModel.updateOne({_id:id,ownerId,runId},{$set:{runId:null,runUntil:null}});}
export async function createConversation(ownerId:string){const conversation=await ConversationModel.create({ownerId});return {conversationId:String(conversation._id)};}
export async function readConversation(ownerId:string,id:string){
  if(!mongoose.isValidObjectId(id))throw new CartError('NOT_FOUND',404,'Conversation not found.');
  const conversation=await ConversationModel.findOne({_id:id,ownerId});if(!conversation)throw new CartError('NOT_FOUND',404,'Conversation not found.');
  const messages=await MessageModel.find({ownerId,conversationId:id}).sort({sequence:1}).limit(200).lean<Message[]>();
  return {conversation:{conversationId:id,stateVersion:conversation.stateVersion},messages:messages.map(m=>({id:String(m._id),role:m.role,content:m.content,sequence:m.sequence}))};
}
async function appendMessage(ownerId:string,id:string,runId:string,role:'user'|'assistant',content:string){
  const conversation=await ConversationModel.findOneAndUpdate({_id:id,ownerId,runId,runUntil:{$gt:new Date()}},{$inc:{stateVersion:1}},{returnDocument:'after'});
  if(!conversation)throw new Error('Conversation action expired');
  await MessageModel.create({ownerId,conversationId:id,role,content,sequence:conversation.stateVersion});
}
async function saveOptions(ownerId:string,id:string,runId:string,request:string,values:unknown[],history:HistoryEntry[],budgetResetIndex?:number):Promise<{id:string;options:Recommendation[]}>{
  const options=values.flatMap(value=>{const parsed=recommendationSchema.safeParse(value);return parsed.success?[parsed.data]:[];});
  const enriched=await Promise.all(options.map(async option=>{
    try{return {...option,...await estimateRecommendedEta(ownerId,option.restaurant.restaurantId,option.items.map(i=>i.dishId))};}
    catch{return {...option,estimatedEtaMinutes:null};}
  }));
  const constraints=mergeConstraints([...history.flatMap((entry,index)=>{if(entry.role!=='user')return [];const value=extractConstraints(entry.content).constraints;if(budgetResetIndex!==undefined&&index<budgetResetIndex)delete value.maxTotalPaise;return [value];}),extractConstraints(request).constraints]);
  const set:StoredOptions={id:randomUUID(),expiresAt:Date.now()+15*60*1000,request,options:enriched,constraints};
  const updated=await ConversationModel.updateOne({_id:id,ownerId,runId,runUntil:{$gt:new Date()}},{$set:{recommendationSet:set}});
  if(updated.matchedCount!==1)throw new Error('Conversation action expired');
  return {id:set.id,options:enriched};
}
function selectionMessage(error:unknown){return error instanceof SelectionError?error.message:'The restaurant service could not complete this request. Please try again.';}
export async function addRecommendationCard(ownerId:string,sessionId:string,id:string,input:{optionSetId:string;optionIndex:number;itemIndex:number},config:AgentConfig){
  const {conversation,runId}=await acquire(ownerId,id);let connection:Awaited<ReturnType<typeof connectGenieTools>>|undefined;
  try{
    connection=await connectGenieTools(config.mcpUrl(),issueToken(ownerId,'agent',config.jwtSecret,sessionId));
    const tools:ToolClient={call:async(name,args)=>{config.onToolCall?.(name);const result=await connection!.client.call(name,args);config.onToolResult?.(name,result.data,result.isError,args);return result;}};
    const result=await addStoredSelection(tools,conversation.recommendationSet,input.optionSetId,input.optionIndex,input.itemIndex);
    await ConversationModel.updateOne({_id:id,ownerId,runId},{$set:{pendingDigest:null,pendingStage:'none',pendingHigh:false}});
    return result;
  }finally{if(connection)await connection.close();await release(ownerId,id,runId);}
}
export async function runConversationTurn(ownerId:string,sessionId:string,id:string,text:string,config:AgentConfig,send:Sender,selectedCity?:string){
  const {conversation,runId}=await acquire(ownerId,id);let connection:Awaited<ReturnType<typeof connectGenieTools>>|undefined;
  try{
    const previous=await MessageModel.find({ownerId,conversationId:id}).sort({sequence:-1}).limit(20).lean<Message[]>();
    const history:HistoryEntry[]=previous.reverse().map(m=>({role:m.role,content:m.content}));
    await ConversationModel.updateOne({_id:id,ownerId,runId},{$set:{pendingDigest:null,pendingStage:'none',pendingHigh:false}});
    await appendMessage(ownerId,id,runId,'user',text);
    const budget=budgetReply(text,history);
    let current=await getCart(ownerId),override=await getAuthorizedBudgetCeiling(ownerId,current.version),budgetNotice='';
    const pastBudgets=history.flatMap((entry,index)=>{if(entry.role!=='user')return [];const amount=contextualBudget(entry.content,history.slice(0,index));return amount===undefined?[]:[{amount,index}];});
    const lastPast=pastBudgets.at(-1),alreadyUpdated=lastPast&&current.constraints.maxTotalPaise===lastPast.amount&&history.some(h=>h.role==='assistant'&&h.content.startsWith(`Maximum for this order is ₹${lastPast.amount/100}.`));
    const prior=alreadyUpdated?pastBudgets.filter(v=>v.index>=lastPast!.index):pastBudgets;
    if(budget){
      const oldLimit=Math.min(current.constraints.maxTotalPaise??Infinity,...prior.map(v=>v.amount));
      const requiresHardIncrease=budget.amount>oldLimit;
      const requiresDefaultException=current.constraints.profileBudgetPaise!==null&&budget.amount>current.constraints.profileBudgetPaise&&(override===null||override<budget.amount);
      if((requiresHardIncrease||requiresDefaultException)&&!budget.authorizeIncrease){
        const reason=requiresHardIncrease?`The current order maximum is ₹${oldLimit/100}.`:`Your saved default budget is ₹${current.constraints.profileBudgetPaise!/100}.`;
        const question=`${reason} May I raise the limit to ₹${budget.amount/100} for this cart?`;
        await appendMessage(ownerId,id,runId,'assistant',question);send('delta',{text:question});return;
      }
      try{
        if(current.constraints.maxTotalPaise!==budget.amount){current=await setConstraints(ownerId,{cartVersion:current.version,maxTotalPaise:budget.amount,maxEtaMinutes:current.constraints.maxEtaMinutes});override=null;}
        if(current.constraints.profileBudgetPaise!==null&&budget.amount>current.constraints.profileBudgetPaise&&(override===null||override<budget.amount)){
          if(!budget.authorizeIncrease)throw new Error('Authorization required');
          current=await authorizeBudgetOverride(ownerId,{cartVersion:current.version,maxTotalPaise:budget.amount});override=budget.amount;
        }
      }catch{
        const message='I could not update the order budget because the cart may have changed. Please review your cart and try again.';
        await appendMessage(ownerId,id,runId,'assistant',message);send('delta',{text:message});return;
      }
      budgetNotice=`Maximum for this order is ₹${budget.amount/100}.\n\n`;
      send('delta',{text:budgetNotice});
    }
    const budgetHistory=budget?[...pastBudgets,{amount:budget.amount,index:history.length}]:pastBudgets;
    const latest=budgetHistory.at(-1),budgetResetIndex=latest&&current.constraints.maxTotalPaise===latest.amount&&budgetHistory.some(v=>v.index<latest.index&&v.amount<latest.amount)?latest.index:undefined;
    connection=await connectGenieTools(config.mcpUrl(),issueToken(ownerId,'agent',config.jwtSecret,sessionId));
    const tools:ToolClient={call:async(name,args)=>{
      if(!(await ConversationModel.exists({_id:id,ownerId,runId,runUntil:{$gt:new Date()}})))throw new Error('Conversation action expired');
      config.onToolCall?.(name);const result=await connection!.client.call(name,args);config.onToolResult?.(name,result.data,result.isError,args);return result;
    }};
    const chosen=ordinal(text);
    if(chosen!==null){
      const set=conversation.recommendationSet;
      try{
        if(!set)throw new SelectionError('OPTION_STALE','Those earlier options are no longer available.');
        const selectedTools:ToolClient={call:async(name,args)=>{send('tool_start',{tool:name,status:'started'});try{const outcome=await tools.call(name,args);send('tool_result',{tool:name,status:outcome.isError?'error':'completed'});return outcome;}catch(error){send('tool_result',{tool:name,status:'error'});throw error;}}};
        const result=await addStoredSelection(selectedTools,set,set.id,chosen);
        const message=`Added ${result.items.map(i=>i.name).join(' and ')} to your cart. No order has been placed.`;
        await appendMessage(ownerId,id,runId,'assistant',message);send('delta',{text:message});return;
      }catch(error){
        if(error instanceof SelectionError&&['OPTION_STALE','OPTION_MISSING','ITEM_UNAVAILABLE','ITEM_CHANGED','NOT_FOUND','CLOSED_RESTAURANT','ALLERGEN_CONFLICT','DIET_CONFLICT','BUDGET_EXCEEDED'].includes(error.code)){
          const query=set?.request??[...history].reverse().find(h=>h.role==='user'&&isDiscovery(h.content,[]))?.content;
          if(query){
            const fresh=await makeGenieGraph(config.planner,tools,trace=>send(trace.status==='started'?'tool_start':'tool_result',{tool:trace.tool,status:trace.status})).run(query,history,{...(selectedCity?{selectedCity}:{}),...(override===null?{}:{authorizedBudgetPaise:override}),...(budgetResetIndex===undefined?{}:{budgetResetIndex})});
            const hasOptions='recommendations' in fresh&&Array.isArray(fresh.recommendations)&&fresh.recommendations.length>0;
            if(hasOptions&&'recommendations' in fresh&&Array.isArray(fresh.recommendations)){const saved=await saveOptions(ownerId,id,runId,query,fresh.recommendations,history,budgetResetIndex);send('recommendations',{optionSetId:saved.id,sourceRequest:query,recommendations:saved.options});}
            const detail=error.updated?` Current item: ${error.updated.name}, ₹${(error.updated.pricePaise/100).toFixed(2)}.`:'';
            const prefix=error.message+detail+(hasOptions?' Here are updated choices; please review and select again. ':' ');
            const message=prefix+fresh.message;
            await appendMessage(ownerId,id,runId,'assistant',message);send('delta',{text:message,...('cardText' in fresh?{cardText:prefix+fresh.cardText}:{})});return;
          }
        }
        const message=selectionMessage(error)+(error instanceof SelectionError&&error.updated?` Current item: ${error.updated.name}, ₹${(error.updated.pricePaise/100).toFixed(2)}. Please review the menu before choosing again.`:'');
        await appendMessage(ownerId,id,runId,'assistant',message);send('delta',{text:message});return;
      }
    }
    const effectiveText=budget?`${text} (budget up to ₹${budget.amount/100})`:text;
    const result=await makeGenieGraph(config.planner,tools,trace=>send(trace.status==='started'?'tool_start':'tool_result',{tool:trace.tool,status:trace.status})).run(effectiveText,history,{...(selectedCity?{selectedCity}:{}),...(override===null?{}:{authorizedBudgetPaise:override}),...(budgetResetIndex===undefined?{}:{budgetResetIndex})});
    let introduction='';
    if('recommendations' in result && Array.isArray(result.recommendations) && result.recommendations.length){
      introduction=`I found ${result.recommendations.length} eligible ${result.recommendations.length===1?'option':'options'}.\n\n`;
      send('delta',{text:introduction});
    }
    if('recommendations' in result&&Array.isArray(result.recommendations)&&result.recommendations.length){const source='recommendationRequest' in result&&typeof result.recommendationRequest==='string'?result.recommendationRequest:effectiveText;const saved=await saveOptions(ownerId,id,runId,source,result.recommendations,history,budgetResetIndex);send('recommendations',{optionSetId:saved.id,sourceRequest:source,recommendations:saved.options});}
    if(result.preview){
      const updated=await ConversationModel.updateOne({_id:id,ownerId,runId,runUntil:{$gt:new Date()}},{$set:{pendingDigest:hash(result.preview.confirmationId),pendingStage:'normal',pendingHigh:result.preview.requiresHighValueConfirmation}});
      if(updated.modifiedCount!==1)throw new Error('Conversation action expired');
      send('checkpoint',{type:'preview',preview:result.preview});
    }
    if(!(await ConversationModel.exists({_id:id,ownerId,runId,runUntil:{$gt:new Date()}})))throw new Error('Conversation action expired');
    const message=budgetNotice+introduction+result.message;
    await appendMessage(ownerId,id,runId,'assistant',message);
    send('delta',{text:result.message,...('cardText' in result?{cardText:result.cardText}:{})});
  }finally{if(connection)await connection.close();await release(ownerId,id,runId);}
}
export async function confirmConversation(ownerId:string,sessionId:string,id:string,confirmationId:string,stage:'normal'|'high',config:AgentConfig){
  const {conversation,runId}=await acquire(ownerId,id);let connection:Awaited<ReturnType<typeof connectGenieTools>>|undefined;
  try{
    if(conversation.pendingDigest!==hash(confirmationId)||conversation.pendingStage!==stage)throw new CartError('CONFIRMATION_STALE',409,'This is not the current conversation preview.');
    await approveFirstParty(ownerId,confirmationId,stage==='high');
    if(stage==='normal'&&conversation.pendingHigh){
      await ConversationModel.updateOne({_id:id,ownerId,runId},{$set:{pendingStage:'high'}});
      return {requiresHighValueApproval:true,order:null};
    }
    if(!(await ConversationModel.exists({_id:id,ownerId,runId,runUntil:{$gt:new Date()}})))throw new Error('Conversation action expired');
    connection=await connectGenieTools(config.mcpUrl(),issueToken(ownerId,'agent',config.jwtSecret,sessionId));
    config.onToolCall?.('place_order');const order=await connection.place(confirmationId);
    await ConversationModel.updateOne({_id:id,ownerId,runId},{$set:{pendingDigest:null,pendingStage:'none',pendingHigh:false}});
    return {requiresHighValueApproval:false,order};
  }finally{if(connection)await connection.close();await release(ownerId,id,runId);}
}
