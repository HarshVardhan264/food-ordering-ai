import type { Types } from 'mongoose';
import type { Receipt } from '@twiggy/shared';
import { FeedbackModel, mongoose, OrderEventModel, OrderModel } from '../db/models';
import { CartError } from '../cart/service';
import { publish } from '../realtime/events';

type OrderRecord={_id:Types.ObjectId;ownerId:Types.ObjectId;status:'PLACED'|'ACCEPTED'|'PREPARING'|'OUT_FOR_DELIVERY'|'DELIVERED'|'CANCELLED';receipt:Receipt;version:number;nextTransitionAt:Date|null;createdAt:Date;updatedAt:Date};
const transitions:Partial<Record<OrderRecord['status'],OrderRecord['status']>>={PLACED:'ACCEPTED',ACCEPTED:'PREPARING',PREPARING:'OUT_FOR_DELIVERY',OUT_FOR_DELIVERY:'DELIVERED'};
export function simulatorStepMs():number {const value=Number(process.env.SIMULATOR_STEP_MS??15000);if(!Number.isSafeInteger(value)||value<100||value>86400000)throw new Error('Invalid SIMULATOR_STEP_MS');return value;}
function view(o:OrderRecord){return {orderId:String(o._id),status:o.status,receipt:o.receipt,createdAt:o.createdAt.toISOString(),updatedAt:o.updatedAt.toISOString()};}
export async function getOrder(ownerId:string,id:string){
  if(!mongoose.isValidObjectId(id))throw new CartError('NOT_FOUND',404,'Order not found.');
  const order=await OrderModel.findOne({_id:id,ownerId}).lean<OrderRecord|null>();if(!order)throw new CartError('NOT_FOUND',404,'Order not found.');return view(order);
}
export async function listOrders(ownerId:string,cursor?:string){
  if(cursor && !mongoose.isValidObjectId(cursor))throw new CartError('INVALID_INPUT',400,'Invalid order cursor.');
  const filter=cursor?{ownerId,_id:{$lt:new mongoose.Types.ObjectId(cursor)}}:{ownerId};
  const rows=await OrderModel.find(filter).sort({_id:-1}).limit(101).lean<OrderRecord[]>();const orders=rows.slice(0,100);
  return {orders:orders.map(view),nextCursor:rows.length>100?String(orders[orders.length-1]._id):null};
}
export async function cancelOrder(ownerId:string,id:string){
  if(!mongoose.isValidObjectId(id))throw new CartError('NOT_FOUND',404,'Order not found.');
  let result:OrderRecord|undefined;
  await mongoose.connection.transaction(async session=>{
    const order=await OrderModel.findOne({_id:id,ownerId}).session(session).lean<OrderRecord|null>();if(!order)throw new CartError('NOT_FOUND',404,'Order not found.');
    if(!['PLACED','ACCEPTED'].includes(order.status))throw new CartError('INVALID_ORDER_TRANSITION',409,'This order can no longer be cancelled.');
    const at=new Date(),updated=await OrderModel.findOneAndUpdate({_id:id,ownerId,version:order.version,status:order.status},{$set:{status:'CANCELLED',nextTransitionAt:null},$inc:{version:1}},{returnDocument:'after',session}).lean<OrderRecord|null>();
    if(!updated)throw new CartError('INVALID_ORDER_TRANSITION',409,'Order status changed.');
    await OrderEventModel.create([{ownerId,orderId:order._id,sequence:order.version+1,from:order.status,to:'CANCELLED',at}],{session});result=updated;
  });
  if(!result)throw new Error('Cancellation did not complete');
  publish({ownerId,name:'order:cancelled',data:{orderId:id,status:'CANCELLED'}});return view(result);
}
export async function advanceDueOrders(now:Date=new Date(),limit=100):Promise<number>{
  const due=await OrderModel.find({status:{$in:Object.keys(transitions)},nextTransitionAt:{$lte:now}}).sort({nextTransitionAt:1}).limit(limit).lean<OrderRecord[]>();let advanced=0;
  for(const candidate of due){
    let changed=false;
    let emitted:{ownerId:string;orderId:string;status:string}|undefined;
    await mongoose.connection.transaction(async session=>{
      changed=false;
      emitted=undefined;
      const order=await OrderModel.findOne({_id:candidate._id}).session(session).lean<OrderRecord|null>();
      if(!order || !order.nextTransitionAt || order.nextTransitionAt>now)return;
      const next=transitions[order.status];if(!next)return;
      const nextTransitionAt=next==='DELIVERED'?null:new Date(order.nextTransitionAt.getTime()+simulatorStepMs());
      const updated=await OrderModel.updateOne({_id:order._id,version:order.version,status:order.status,nextTransitionAt:order.nextTransitionAt},{$set:{status:next,nextTransitionAt},$inc:{version:1}},{session});
      if(updated.modifiedCount!==1)return;
      await OrderEventModel.create([{ownerId:order.ownerId,orderId:order._id,sequence:order.version+1,from:order.status,to:next,at:now}],{session});changed=true;emitted={ownerId:String(order.ownerId),orderId:String(order._id),status:next};
    });
    if(changed && emitted){
      advanced++;const event=emitted as {ownerId:string;orderId:string;status:string};
      publish({ownerId:event.ownerId,name:'order:status_updated',data:{orderId:event.orderId,status:event.status}});
      if(event.status==='DELIVERED'){publish({ownerId:event.ownerId,name:'order:delivered',data:{orderId:event.orderId,status:event.status}});publish({ownerId:event.ownerId,name:'feedback:requested',data:{orderId:event.orderId}});}
    }
  }
  return advanced;
}
export async function addFeedback(ownerId:string,orderId:string,input:{rating:number;comment?:string}){
  if(!mongoose.isValidObjectId(orderId))throw new CartError('NOT_FOUND',404,'Order not found.');
  const order=await OrderModel.findOne({_id:orderId,ownerId});if(!order)throw new CartError('NOT_FOUND',404,'Order not found.');
  if(order.status!=='DELIVERED')throw new CartError('INVALID_ORDER_TRANSITION',409,'Feedback is available after delivery.');
  try{const feedback=await FeedbackModel.create({ownerId,orderId,...input});return {orderId:String(feedback.orderId),rating:feedback.rating,...(feedback.comment?{comment:feedback.comment}:{})};}
  catch(e){if((e as {code?:number}).code===11000)throw new CartError('FEEDBACK_EXISTS',409,'Feedback already submitted.');throw e;}
}
