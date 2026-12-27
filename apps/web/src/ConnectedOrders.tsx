import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { money } from '@/lib/utils';
import { api } from '@/services/api';
import { useAuth } from '@/stores/auth';
import { catalogue } from '@/services/catalogue';
import { realMode } from '@/services/config';
import { DishPhoto } from '@/components/DishPhoto';

const stages=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'];
export function Progress({status}:{status:string}) {
  const current=stages.indexOf(status);
  if (current<0) return null;
  return <ol className="order-steps" aria-label="Order progress">
    {['Placed','Accepted','Preparing','On the way','Delivered'].map((step,i)=>
      <li key={step} className={i<=current?'reached':''} aria-current={i===current?'step':undefined}><span/>{step}</li>)}
  </ol>;
}

export function TrackingDemo(){
  const [step,select]=useState(1);
  const sample = useQuery({queryKey:['example-menu','R001'],queryFn:()=>catalogue.menu('R001'),enabled:!realMode});
  const item=sample.data?.items[0];
  return <section className="order-card demo-tracker">
    <div className="order-top"><div><p className="eyebrow">Tracking example</p><h2>Sample order</h2></div><strong>{stages[step].replaceAll('_',' ')}</strong></div>
    <p>Try each delivery stage. This example does not place an order.</p>
    {item&&<div className="order-item"><DishPhoto name={item.name}/><span>1 × {item.name}</span><b>{money(item.pricePaise)}</b></div>}
    <Progress status={stages[step]}/>
    <div className="tracking-actions"><Button variant="secondary" disabled={!step} onClick={()=>select(step-1)}>Previous</Button>
      <Button onClick={()=>select((step+1)%stages.length)}>{step===4?'Start over':'Next stage'}</Button></div>
  </section>;
}

export function ConnectedOrders({compact=false}:{compact?:boolean}){
 const token=useAuth(s=>s.token),qc=useQueryClient(),[confirmId,setConfirmId]=useState('');
 const query=useQuery({queryKey:['orders'],queryFn:()=>api.orders(token!),enabled:!!token,refetchInterval:15000});
 const cancel=useMutation({mutationFn:(id:string)=>api.cancel(token!,id),onSuccess:()=>{setConfirmId('');void qc.invalidateQueries({queryKey:['orders']});}});
 const orders=query.data?.orders;
 const content=<> 
    {!realMode ? <TrackingDemo/> : !token ? <p>Please <Link className="text-brandOrange" to="/login">sign in</Link> to see your orders.</p> :
    query.isLoading ? <p role="status">Loading orders…</p> : query.isError ?
      <p role="alert">Could not load orders. <button onClick={()=>query.refetch()}>Retry</button></p> :
    !orders?.length ? <div className="no-orders"><h2>No orders yet</h2><p>Your next meal will appear here.</p><Link to="/">Explore restaurants</Link></div> :
    orders.map(order=><article key={order.orderId} className="order-card">
      <div className="order-top"><h2>{order.receipt.restaurantName}</h2><strong role="status">{order.status.replaceAll('_',' ')}</strong></div>
      <small>{new Date(order.createdAt).toLocaleString()} · {order.orderId}</small>
      <Progress status={order.status}/>
      {order.receipt.items.map(item=><div className="order-item" key={item.dishId}>
        <DishPhoto name={item.name}/><span>{item.quantity} × {item.name}</span><b>{money(item.lineTotalPaise)}</b></div>)}
      <div className="order-total"><b>Total {money(order.receipt.totalPaise)}</b>
        {['PLACED','ACCEPTED'].includes(order.status)&&(confirmId===order.orderId?<div className="tracking-actions">
          <Button disabled={cancel.isPending} onClick={()=>cancel.mutate(order.orderId)}>Confirm cancellation</Button>
          <Button variant="secondary" onClick={()=>setConfirmId('')}>Keep order</Button>
        </div>:<Button variant="secondary" onClick={()=>setConfirmId(order.orderId)}>Cancel order</Button>)}
      </div>
    </article>)}
    {cancel.error&&<p role="alert" className="notice-error">{cancel.error.message}</p>}
    {query.data?.nextCursor&&<p>Only the first page of orders is shown.</p>}
  </>;
  return compact ? <section className="compact-orders" aria-label="Order tracking">{content}</section> :
    <div className="page-wrap order-page"><p className="eyebrow">Order history</p><h1>Your orders</h1>
      {!realMode && <p>Demo mode · No orders have been placed. <Link to="/tracking-preview">Open example</Link></p>}
      {content}</div>;
}
