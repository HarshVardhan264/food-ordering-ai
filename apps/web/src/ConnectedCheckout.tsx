import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import type { CheckoutPreview, Order } from '@twiggy/shared';
import { Button } from '@/components/ui/button';
import { money } from '@/lib/utils';
import { api } from '@/services/api';
import { catalogue } from '@/services/catalogue';
import { Progress } from './ConnectedOrders';
import { DishPhoto } from './components/DishPhoto';
import { useAuth } from '@/stores/auth';

export function ConnectedCheckout(){
  const token=useAuth(s=>s.token), qc=useQueryClient();
  const {data:cart}=useQuery({queryKey:['cart'],queryFn:catalogue.cart,enabled:!!token});
  const [preview,setPreview]=useState<CheckoutPreview|null>(null),[normal,setNormal]=useState(false),[high,setHigh]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[order,setOrder]=useState<Order|null>(null);
  async function perform(action:()=>Promise<void>){setBusy(true);setError('');try{await action();}catch(e){setError(e instanceof Error?e.message:'Request failed');void qc.invalidateQueries({queryKey:['cart']});setPreview(null);setNormal(false);setHigh(false);}finally{setBusy(false);}}
  if(!token)return <div className="page-wrap">Please <Link to="/login" className="font-bold text-brandOrange">sign in</Link> to check out.</div>;
  if(order)return <div className="page-wrap order-page"><h1>Order placed</h1>
    <section className="order-card"><div className="order-top"><h2>{order.receipt.restaurantName}</h2><strong>Simulated order</strong></div>
    <p>Order {order.orderId} · {order.status}</p><Progress status={order.status}/>
    {order.receipt.items.map(item=><div key={item.dishId} className="order-item"><DishPhoto name={item.name}/><span>{item.quantity} × {item.name}</span><b>{money(item.lineTotalPaise)}</b></div>)}
    <div className="order-total"><b>Total {money(order.receipt.totalPaise)}</b><Link className="primary-action" to="/orders">View your orders</Link></div></section></div>;
  const receipt=preview?.receipt;
  return <div className="page-wrap"><Link to="/cart" className="text-sm font-bold text-brandOrange">← Back to cart</Link><h1 className="mt-6 text-4xl font-extrabold">Review your order</h1><p className="mt-2 text-sm text-[#85877b]">Check the items and delivery details before you approve.</p>
    <div className="mt-7 grid gap-5 lg:grid-cols-[1fr_360px]"><section className="rounded-[24px] border border-[#e7e6ee] bg-white p-6">
      {!receipt?<><p className="text-sm">{cart?.items.length?`${cart.items.length} ${cart.items.length===1?"dish":"dishes"} in your cart.`:'Your cart is empty.'}</p>{cart?.items.map(i=><div key={i.dishId} className="order-item"><DishPhoto name={i.name}/><span>{i.quantity} × {i.name}</span><b>{money(i.lineTotalPaise)}</b></div>)}<Button className="mt-4" disabled={busy||!cart?.items.length} onClick={()=>void perform(async()=>{setPreview(await api.preview(token,cart!.version));setNormal(false);setHigh(false);})}>Create preview</Button></>:<><h2 className="text-xl font-bold">{receipt.restaurantName}</h2><ul className="mt-4 divide-y">{receipt.items.map(item=><li key={item.dishId} className="order-item"><DishPhoto name={item.name}/><span>{item.quantity} × {item.name}</span><strong>{money(item.lineTotalPaise)}</strong></li>)}</ul><p className="mt-4 text-sm">Deliver to: {receipt.address.label}, {receipt.address.lines.join(', ')} {receipt.address.city}</p><p className="mt-2 text-sm">Estimated time: {receipt.etaMinutes} minutes · Simulated fees: {money(receipt.feesPaise)}</p><p className="mt-2 text-sm">Diet: {receipt.constraints.diet ?? 'not specified'} · Allergens: {receipt.constraints.allergens.join(', ')||'none declared'}</p><p className="mt-2 text-sm font-bold">Total: {money(receipt.totalPaise)}</p><p className="mt-3 text-xs text-[#85877b]">Preview expires {new Date(preview.expiresAt).toLocaleString()}. Changes to the cart or profile require a fresh preview.</p></>}
    </section><section className="rounded-[24px] border border-[#e7e6ee] bg-white p-6"><h2 className="text-xl font-bold">Approval</h2><p className="mt-3 text-sm">Review the preview before approving. Orders above ₹2,000 require an additional approval.</p>
      {preview&&<><Button className="mt-5 w-full" disabled={busy||normal} onClick={()=>void perform(async()=>{await api.approve(token,preview.confirmationId,false);setNormal(true);})}>{normal?'Preview approved':'Approve this preview'}</Button>{preview.requiresHighValueConfirmation&&<Button variant="secondary" className="mt-2 w-full" disabled={busy||!normal||high} onClick={()=>void perform(async()=>{await api.approve(token,preview.confirmationId,true);setHigh(true);})}>{high?'High-value order approved':'Approve order above ₹2,000'}</Button>}<Button className="mt-2 w-full" disabled={busy||!normal||(preview.requiresHighValueConfirmation&&!high)} onClick={()=>void perform(async()=>{const placed=await api.place(token,preview.confirmationId);setOrder(placed);await Promise.all([qc.invalidateQueries({queryKey:['cart']}),qc.invalidateQueries({queryKey:['orders']})]);})}>Place simulated order</Button></>}
      {error&&<p role="alert" className="mt-4 text-sm text-red-700">{error} Create a fresh preview to retry.</p>}
    </section></div></div>;
}
