import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { catalogue } from '@/services/catalogue';
import { money } from '@/lib/utils';
import { realMode } from '@/services/config';
import { DishPhoto } from './DishPhoto';

export function CartPanel({compact=false,embedded=false,locked=false}:{compact?:boolean;embedded?:boolean;locked?:boolean}) {

  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useQuery({ queryKey: ['cart'], queryFn: catalogue.cart });
  const change = useMutation({ mutationFn: ({ id, quantity }: {id:string;quantity:number}) => catalogue.setQuantity({dishId:id, quantity, cartVersion:data?.version}), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['cart'] }) });
  const clear = useMutation({ mutationFn: () => catalogue.clear({cartVersion:data?.version}), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['cart'] }) });
  const restaurant = useQuery({queryKey:['menu',data?.restaurantId],queryFn:()=>catalogue.menu(data!.restaurantId!),enabled:!!data?.restaurantId});

  const disabled=locked||clear.isPending||change.isPending;
  const count=data?.items.reduce((n,item)=>n+item.quantity,0)??0;
  return <section className={'basket'+(embedded?' embedded':'')} aria-label={realMode?'Cart':'Demo cart'}>
    <h2>My cart ({count})</h2>
    {isLoading && <p role="status">Loading cart…</p>}
    {isError && <p role="alert">Could not load cart. <Link to="/login">Sign in</Link> or try again.</p>}
    {data && !data.items.length && <div className="empty-bag">
      <ShoppingBag size={32} strokeWidth={1.5}/><b>Your cart is empty</b>
      <p>{embedded?'Choose a dish from the menu to get started.':'Add something from a restaurant to start an order.'}</p>
      {!embedded && <Link to="/#restaurants">Explore restaurants →</Link>}
    </div>}
    {data && !!data.items.length && <>
      <p className="basket-place">{restaurant.data?.restaurant.name ?? data.restaurantId}</p>
      <ul>{data.items.map(item=><li key={item.dishId}>
        <DishPhoto name={item.name}/>
        <div><h3>{item.name}</h3><small>{money(item.unitPricePaise)} each</small>
          <div className="stepper">
            <button aria-label={'Remove one '+item.name} disabled={disabled} onClick={()=>change.mutate({id:item.dishId,quantity:item.quantity-1})}><Minus size={14}/></button>
            <b key={item.quantity}>{item.quantity}</b>
            <button aria-label={'Add one '+item.name} disabled={disabled||item.quantity>=99} onClick={()=>change.mutate({id:item.dishId,quantity:item.quantity+1})}><Plus size={14}/></button>
          </div>
        </div><strong>{money(item.lineTotalPaise)}</strong>
      </li>)}</ul>
      <button className="clear-cart" disabled={disabled} onClick={()=>clear.mutate()}><Trash2 size={14}/> {realMode?'Clear cart':'Clear demo cart'}</button>
    </>}
    {(change.error||clear.error) && <p role="alert" className="notice-error">{(change.error||clear.error)?.message}</p>}
    {data && compact && <div className="basket-end"><div><b>Total</b><b aria-live="polite">{money(data.totalPaise)}</b></div>
      {!!data.items.length && <Link className="primary-action" to="/cart">View cart</Link>}
    </div>}
  </section>;
}
