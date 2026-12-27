import { createHash, randomBytes } from 'node:crypto';
import type { ClientSession, Types } from 'mongoose';
import type { CheckoutPreview, Order, Receipt, Restaurant } from '@twiggy/shared';
import { CartModel, ConfirmationModel, mongoose, OrderEventModel, OrderModel, RestaurantModel, User } from '../db/models';
import { CartError, getValidatedCart } from '../cart/service';
import { checkHighValue } from '../guardrails/policy';
import { simulatorStepMs } from '../orders/service';
import { publish } from '../realtime/events';

type Confirmation={_id:Types.ObjectId;ownerId:Types.ObjectId;cartVersion:number;profileVersion:number;receipt:Receipt;expiresAt:Date;state:string;firstPartyApprovedAt:Date|null;highValueApprovedAt:Date|null;externalHighValueAcknowledgedAt:Date|null};
type UserVersion={profileVersion:number};
type OrderRecord={_id:Types.ObjectId;status:Order['status'];receipt:Receipt;createdAt:Date;updatedAt:Date};
const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
function stable(value:unknown):string {
  if(Array.isArray(value))return `[${value.map(stable).join(',')}]`;
  if(value && typeof value==='object')return `{${Object.entries(value as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([key,v])=>`${JSON.stringify(key)}:${stable(v)}`).join(',')}}`;
  return JSON.stringify(value);
}
async function pending(ownerId:string,token:string,session?:ClientSession):Promise<Confirmation>{
  const record=await ConfirmationModel.findOne({ownerId,tokenDigest:digest(token)}).session(session??null).lean<Confirmation|null>();
  if(!record)throw new CartError('NOT_FOUND',404,'Preview not found.');
  if(record.state==='consumed')throw new CartError('CONFIRMATION_USED',409,'Preview was already used.');
  if(record.state!=='pending')throw new CartError('CONFIRMATION_STALE',409,'Preview is no longer valid.');
  if(record.expiresAt.getTime()<=Date.now())throw new CartError('CONFIRMATION_EXPIRED',409,'Preview expired.');
  return record;
}
async function receiptFor(ownerId:string,session?:ClientSession):Promise<{receipt:Receipt;cartVersion:number;profileVersion:number}>{
  const cart=await getValidatedCart(ownerId,session);
  if(!cart.restaurantId || !cart.address || cart.etaMinutes===null)throw new CartError('ADDRESS_REQUIRED',422,'A delivery address is required.');
  const restaurant=await RestaurantModel.findOne({id:cart.restaurantId}).session(session??null).lean<Restaurant|null>();
  const user=await User.findById(ownerId).session(session??null).lean<UserVersion|null>();
  if(!restaurant || !user)throw new CartError('NOT_FOUND',404,'Checkout data is unavailable.');
  return {cartVersion:cart.version,profileVersion:user.profileVersion,receipt:{restaurantId:cart.restaurantId,restaurantName:restaurant.name,items:cart.items,address:cart.address,constraints:cart.constraints,subtotalPaise:cart.subtotalPaise,feesPaise:cart.feesPaise,totalPaise:cart.totalPaise,etaMinutes:cart.etaMinutes}};
}
async function validateSnapshot(ownerId:string,record:Confirmation,session?:ClientSession):Promise<void>{
  const current=await receiptFor(ownerId,session);
  if(current.cartVersion!==record.cartVersion || current.profileVersion!==record.profileVersion || stable(current.receipt)!==stable(record.receipt)) throw new CartError('CONFIRMATION_STALE',409,'Checkout changed; request a new preview.');
}
export async function previewOrder(ownerId:string,expectedVersion:number):Promise<CheckoutPreview>{
  const current=await receiptFor(ownerId);
  if(current.cartVersion!==expectedVersion)throw new CartError('CART_VERSION_CONFLICT',409,'Cart changed; refresh and try again.');
  const token=randomBytes(32).toString('base64url'),expiresAt=new Date(Date.now()+5*60*1000);
  await ConfirmationModel.create({ownerId,tokenDigest:digest(token),cartVersion:current.cartVersion,profileVersion:current.profileVersion,receipt:current.receipt,expiresAt,state:'pending'});
  return {confirmationId:token,expiresAt:expiresAt.toISOString(),receipt:current.receipt,requiresHighValueConfirmation:current.receipt.totalPaise>200000};
}
export async function approveFirstParty(ownerId:string,token:string,highValue:boolean):Promise<{confirmationId:string;approvedAt:string}>{
  const record=await pending(ownerId,token);await validateSnapshot(ownerId,record);
  if(highValue && (record.receipt.totalPaise<=200000 || !record.firstPartyApprovedAt))throw new CartError('INVALID_INPUT',400,'A normal approval and high-value preview are required.');
  const field=highValue?'highValueApprovedAt':'firstPartyApprovedAt', now=new Date();
  const updated=await ConfirmationModel.findOneAndUpdate({_id:record._id,ownerId,state:'pending',expiresAt:{$gt:now}},{$set:{[field]:now}},{returnDocument:'after'}).lean<Confirmation|null>();
  if(!updated)throw new CartError('CONFIRMATION_STALE',409,'Preview is no longer valid.');
  return {confirmationId:token,approvedAt:now.toISOString()};
}
export async function acknowledgeHighValue(ownerId:string,token:string):Promise<{confirmationId:string;acknowledgedAt:string}>{
  const record=await pending(ownerId,token);await validateSnapshot(ownerId,record);
  if(record.receipt.totalPaise<=200000)throw new CartError('INVALID_INPUT',400,'High-value acknowledgement is not applicable.');
  if(record.externalHighValueAcknowledgedAt)return {confirmationId:token,acknowledgedAt:record.externalHighValueAcknowledgedAt.toISOString()};
  const now=new Date();
  const updated=await ConfirmationModel.findOneAndUpdate({_id:record._id,ownerId,state:'pending',expiresAt:{$gt:now},externalHighValueAcknowledgedAt:null},{$set:{externalHighValueAcknowledgedAt:now}},{returnDocument:'after'}).lean<Confirmation|null>();
  if(updated?.externalHighValueAcknowledgedAt)return {confirmationId:token,acknowledgedAt:updated.externalHighValueAcknowledgedAt.toISOString()};
  const current=await pending(ownerId,token);await validateSnapshot(ownerId,current);
  if(!current.externalHighValueAcknowledgedAt)throw new CartError('CONFIRMATION_STALE',409,'Preview is no longer valid.');
  return {confirmationId:token,acknowledgedAt:current.externalHighValueAcknowledgedAt.toISOString()};
}
export async function placeOrder(ownerId:string,token:string,channel:'firstParty'|'external'):Promise<Order>{
  let result:OrderRecord|undefined;
  let updatedCartVersion:number|undefined;
  await mongoose.connection.transaction(async(session)=>{
    const record=await pending(ownerId,token,session);await validateSnapshot(ownerId,record,session);
    if(channel==='firstParty' && !record.firstPartyApprovedAt)throw new CartError('CONFIRMATION_REQUIRED',409,'Explicit preview approval is required.');
    const evidenceTime=channel==='firstParty'?record.highValueApprovedAt:record.externalHighValueAcknowledgedAt;
    const evidence=evidenceTime?{ownerId,confirmationId:token,kind:channel==='firstParty'?'firstParty' as const:'externalAcknowledgement' as const,recordedAt:evidenceTime.getTime()}:null;
    const high=checkHighValue({ownerId,confirmationId:token,channel,totalPaise:record.receipt.totalPaise,expiresAt:record.expiresAt.getTime(),now:Date.now(),evidence});
    if(!high.ok)throw new CartError(high.code,409,'Separate high-value approval is required.');
    const userFence=await User.updateOne({_id:ownerId,profileVersion:record.profileVersion},{$inc:{checkoutFence:1}},{session});
    if(userFence.modifiedCount!==1)throw new CartError('CONFIRMATION_STALE',409,'Profile changed; request a new preview.');
    const cartUpdate=await CartModel.updateOne({ownerId,version:record.cartVersion},{$set:{restaurantId:null,items:[],hardMaxPaise:null,hardMaxEtaMinutes:null,orderDiet:null,orderAllergens:[],override:null},$inc:{version:1}},{session});
    if(cartUpdate.modifiedCount!==1)throw new CartError('CONFIRMATION_STALE',409,'Cart changed; request a new preview.');
    const consumed=await ConfirmationModel.updateOne({_id:record._id,ownerId,state:'pending',expiresAt:{$gt:new Date()}},{$set:{state:'consumed'}},{session});
    if(consumed.modifiedCount!==1)throw new CartError('CONFIRMATION_STALE',409,'Preview is no longer valid.');
    const now=new Date();
    const [order]=await OrderModel.create([{ownerId,confirmationId:record._id,receipt:record.receipt,status:'PLACED',version:0,nextTransitionAt:new Date(now.getTime()+simulatorStepMs())}],{session});
    await OrderEventModel.create([{ownerId,orderId:order._id,sequence:0,from:null,to:'PLACED',at:now}],{session});
    result=order.toObject() as OrderRecord;
    updatedCartVersion=record.cartVersion+1;
  });
  if(!result)throw new Error('Order transaction did not return a result');
  publish({ownerId,name:'order:placed',data:{orderId:String(result._id),status:result.status}});
  if(updatedCartVersion!==undefined)publish({ownerId,name:'cart:updated',data:{version:updatedCartVersion}});
  return {orderId:String(result._id),status:result.status,receipt:result.receipt,createdAt:result.createdAt.toISOString(),updatedAt:result.updatedAt.toISOString()};
}
