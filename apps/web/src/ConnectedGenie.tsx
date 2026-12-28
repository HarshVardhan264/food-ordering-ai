import { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Maximize2, Minimize2, X, SendHorizontal, Minus, ReceiptText, ShoppingBag, MessagesSquare, Utensils } from 'lucide-react';
import { checkoutPreviewSchema, recommendationSchema, type CheckoutPreview, type Recommendation } from '@twiggy/shared';
import { CartPanel } from '@/components/CartPanel';
import { Button } from '@/components/ui/button';
import { money } from '@/lib/utils';
import { api, ApiError, streamConversation } from '@/services/api';
import { useCraving } from '@/stores/craving';
import { useAuth } from '@/stores/auth';
import { useUI } from '@/stores/ui';
import { catalogue } from '@/services/catalogue';
import { realMode } from '@/services/config';
import { GenieFace, GenieGreeting, DishPhoto } from './components/DishPhoto';
import genieFox from '@/assets/genie-fox.png';
import { GenieMenu } from './components/GenieMenu';
import { GenieRecommendations } from './components/GenieRecommendations';
import { ConnectedOrders } from './ConnectedOrders';

import { ReplyText, ToolActivity, type Phase, type ToolEvent } from './components/ChatReply';

type Message = {role:'You'|'Genie';text:string;time:string;turn?:number;phase?:Phase;events?:ToolEvent[];problem?:string;recommendations?:Recommendation[];optionSetId?:string;sourceRequest?:string};
type Dock = 'compact'|'expanded';
const sections = [
  {label:'Menu',Icon:Utensils},{label:'Chat',Icon:MessagesSquare},
  {label:'Cart',Icon:ShoppingBag},{label:'Orders',Icon:ReceiptText}
] as const;
type Section=typeof sections[number]['label'];

// One chat owner per signed-in session. Moving between views never repeats a send or approval.
export function GeniePage({host=false}:{host?:boolean}) {
  const token=useAuth(s=>s.token),qc=useQueryClient();
  const [conversation,setConversation]=useState(''),[text,setText]=useState(""),[messages,setMessages]=useState<Message[]>([]),[preview,setPreview]=useState<CheckoutPreview|null>(null),[stage,setStage]=useState<'normal'|'high'>('normal'),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const cardLock=useRef(false),[cardBusy,setCardBusy]=useState(false);
  const add=(role:Message['role'],value:string)=>setMessages(previous=>[...previous,{role,text:value,time:new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}]);
  const turnCounter = useRef(0), sending = useRef(false);
  async function send(override?:string) {
    const input=(override??text).trim();
    if (!realMode || !token || !input || busy || sending.current || cardLock.current) return;
    sending.current=true;followLatest.current=true;
    const turn=++turnCounter.current;
    const update=(change:(message:Message)=>Message)=>setMessages(list=>list.map(m=>m.turn===turn?change(m):m));
    setText('');setBusy(true);setError('');setPreview(null);setStage('normal');
    add('You',input);
    setMessages(list=>[...list,{turn,role:'Genie',text:'',time:new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),phase:'working',events:[]}]);
    let connected=false;
    try {
      const id=conversation || (await api.createConversation(token)).conversationId;
      setConversation(id);
      await streamConversation(token,id,input,(event,data)=>{
        connected=true;
        const value=data as Record<string,unknown>;
        if ((event==='tool_start'||event==='tool_result') && typeof value.tool==='string' && typeof value.status==='string') {
          const entry={tool:value.tool,status:value.status};
          update(m=>({...m,events:[...(m.events??[]),entry]}));
        } else if (event==='recommendations' && Array.isArray(value.recommendations)) {
          const cards=value.recommendations.flatMap(card=>{const parsed=recommendationSchema.safeParse(card);return parsed.success?[parsed.data]:[];});
          update(m=>({...m,recommendations:cards,optionSetId:typeof value.optionSetId==='string'?value.optionSetId:undefined,sourceRequest:typeof value.sourceRequest==='string'?value.sourceRequest:input}));
        } else if (event==='delta' && typeof value.text==='string') {
          const chunk=value.text, cardText=value.cardText;
          update(m=>({...m,text:m.text+(m.recommendations?.length&&m.optionSetId&&typeof cardText==='string'?cardText:chunk)}));
        } else if (event==='checkpoint') {
          const parsed=checkoutPreviewSchema.safeParse(value.preview);
          if(parsed.success){setPreview(parsed.data);track(false);}else setError('Could not read the order preview.');
        } else if (event==='done') {
          update(m=>({...m,phase:'done'}));
        } else if (event==='error') {
          const problem=typeof value.message==='string'?value.message:'Genie could not complete this request.';
          setPreview(null);
          update(m=>({...m,phase:'failed',problem}));
        }
      },city);
    } catch(e) {
      setPreview(null);
      const interrupted=connected || !(e instanceof ApiError);
      update(m=>({...m,phase:interrupted?'interrupted':'failed',problem:interrupted?'Connection interrupted. Check your cart before continuing.':e instanceof Error?e.message:'Genie could not start this reply.'}));
    } finally {
      await Promise.all([qc.invalidateQueries({queryKey:['cart']}),qc.invalidateQueries({queryKey:['orders']})]);
      sending.current=false;setBusy(false);
    }
  }
  async function addCard(optionSetId:string,optionIndex:number,itemIndex:number){if(!token||!conversation||busy||cardLock.current)throw new Error('Please wait for the current action to finish.');cardLock.current=true;setCardBusy(true);try{await api.addRecommendation(token,conversation,{optionSetId,optionIndex,itemIndex});setPreview(null);setStage('normal');await qc.invalidateQueries({queryKey:['cart']});}finally{cardLock.current=false;setCardBusy(false);}}
  async function confirm(){if(!realMode||!token||!preview||busy)return;setBusy(true);setError('');try{const result=await api.confirmConversation(token,conversation,{confirmationId:preview.confirmationId,stage});if(result.requiresHighValueApproval){setStage('high');}else if(result.order){add('Genie',`Order ${result.order.orderId} placed · ${result.order.status}`);setPreview(null);void qc.invalidateQueries({queryKey:['cart']});void qc.invalidateQueries({queryKey:['orders']});}else setError('The server did not return an order.');}catch(e){setError(e instanceof Error?e.message:'Approval failed');setPreview(null);}finally{setBusy(false);}}

  const {pathname,key} = useLocation();
  const navigate = useNavigate();
  const city=useUI(s=>s.city);
  const full=!host||pathname==='/genie';
  const [dock,setDock]=useState<Dock|null>(null);
  const [section,show]=useState<Section>('Chat');
  const [tracking,track]=useState(false);
  const [returnTo,setReturn]=useState('/');
  const [dockPath,setPath]=useState('');
  const overlay=!full && !!dock && dockPath===pathname;
  const visible=full||overlay;
  const dialog=useRef<HTMLDialogElement>(null);
  const field=useRef<HTMLInputElement>(null);
  const log=useRef<HTMLDivElement>(null);
  const followLatest=useRef(true);
  const draft=useCraving(s=>s.draft);
  const canBrowse=!realMode||!!token;
  const cart=useQuery({queryKey:['cart'],queryFn:catalogue.cart,enabled:visible&&canBrowse});
  const quantity=cart.data?.items.reduce((sum,line)=>sum+line.quantity,0)??0;
  const menuId=pathname.startsWith('/restaurant/')?pathname.split('/')[2]:cart.data?.restaurantId??undefined;

  useEffect(()=>{
    if(full && draft!==null){
      setText(draft); show('Chat'); track(false); useCraving.getState().setDraft(null);
    }
  },[full,draft]);
  useEffect(()=>{
    // Router navigation may commit after the resize state update.
    if(!full && !overlay && dock)setDock(null);
    if(!overlay)return;
    const el=dialog.current;
    el?.showModal();
    return ()=>el?.close();
  },[overlay,key,dock,full]);
  useEffect(()=>{
    if(visible && followLatest.current && log.current)log.current.scrollTop=log.current.scrollHeight;
  },[visible,section,messages,preview,stage,error,busy]);
  useEffect(()=>{
    if(!visible)return;
    let frame=0;
    const resize=()=>{
      if(!followLatest.current)return;
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight;});
    };
    window.addEventListener('resize',resize);
    return ()=>{window.removeEventListener('resize',resize);cancelAnimationFrame(frame);};
  },[visible]);
  useEffect(()=>{
    if(busy||!preview||!cart.data)return;
    const lines=preview.receipt.items;
    if(lines.length!==cart.data.items.length||cart.data.items.some(line=>
      !lines.some(i=>i.dishId===line.dishId&&i.quantity===line.quantity))) {
      setPreview(null); setStage('normal');setError('Your cart changed. Ask Genie for a fresh preview.');
    }
  },[cart.data,preview,busy]);

  function open(size:Dock){
    const location=full?returnTo:pathname;
    if(!full)setReturn(pathname);
    setDock(size); setPath(location); show('Chat');
    if(full)navigate(location);
  }
  function choose(tab:Section){
    show(tab);
    if(tab==='Cart'||tab==='Orders')track(tab==='Orders');
  }

  if(!visible)return ['/login','/signup','/onboarding'].includes(pathname)?null:
    <button type="button" className="genie-launcher" aria-label="Open Genie chat" aria-haspopup="dialog" onClick={()=>open('compact')}>
      <GenieGreeting/>
      <img className="genie-face" src={genieFox} width="120" height="120" alt="" draggable={false}/>
    </button>;

  const controls=<div className="window-tools">
    {!full && <button aria-label="Open Genie full page" title="Full page" onClick={()=>{setDock(null);navigate('/genie');}}><ArrowUpRight/></button>}
    {dock==='compact' ? <button aria-label="Expand Genie" title="Expand" onClick={()=>open('expanded')}><Maximize2/></button>
      : <button aria-label="Shrink Genie" title="Compact view" onClick={()=>open('compact')}><Minimize2/></button>}
    <button aria-label={full?'Minimize Genie':'Close Genie'} title={full?'Minimize':'Close'} onClick={()=>full?navigate(returnTo):setDock(null)}>
      {full?<Minus/>:<X/>}
    </button>
  </div>;

  const workspace=<div className={'genie-space '+(full?'full':dock)} data-pane={section}>
    <div className="genie-tabs">
      {sections.map(({label,Icon})=><button type="button" key={label} aria-pressed={section===label} onClick={()=>choose(label)}>
        <Icon size={16}/>{label}{label==='Cart' && quantity>0?' '+quantity:''}
      </button>)}
      {controls}
    </div>
    <aside className="genie-menu" aria-label="Genie menu">
      <h1>What’s on <br/>the menu?</h1>
      <p>Explore {city} or tell Genie what you’re in the mood for.</p>
      {canBrowse?<GenieMenu key={city} restaurantId={menuId} locked={busy} onAdded={()=>{track(false);show(pane=>pane==='Orders'?'Cart':pane);}}/>:<Link className="primary-action" to="/login">Sign in to browse</Link>}
    </aside>
    <section className="chat-column" aria-label="Genie chat">
      <div className="chat-title"><GenieFace/><h2>Genie Chat</h2>{!realMode&&<small>Demo</small>}{controls}</div>
      <div className="chat-log" ref={log} onScroll={e=>{const el=e.currentTarget;followLatest.current=el.scrollHeight-el.scrollTop-el.clientHeight<48;}} role="log" aria-label="Conversation">
        <div className="message from-genie"><GenieFace/><div>Hi, I’m Genie! What would you like to eat? Tell me your budget and any dietary needs.</div></div>
        {messages.length===0&&<div className="chat-ideas">
          {['Spicy under ₹300','A vegetarian dinner','Show me desserts'].map(prompt=>
            <button key={prompt} onClick={()=>{setText(prompt);field.current?.focus();}}>{prompt}<ArrowUpRight size={14}/></button>)}
        </div>}
        {messages.map((m,i)=><div key={i}>
          {m.events?.length && m.phase ? <ToolActivity events={m.events} phase={m.phase}/> : null}
          {(m.text||m.recommendations?.length) ? <div className={'message '+(m.role==='You'?'from-you':'from-genie')}>
            {m.role==='Genie'&&<GenieFace/>}
            <div><span className="sr-only">{m.role} </span>{m.role==='Genie'?<ReplyText text={m.text} pending={m.phase==='working'||m.phase==='interrupted'}/>:m.text}
              {!!m.recommendations?.length&&!!m.optionSetId&&<GenieRecommendations items={m.recommendations} busy={busy||cardBusy} onAdd={(optionIndex,itemIndex)=>addCard(m.optionSetId!,optionIndex,itemIndex)} onRefresh={()=>void send(m.sourceRequest)}/>}
            </div><time>{m.time}</time>
          </div> : null}
          {m.phase==='working'&&!m.events?.length&&!m.text&&<p role="status" className="typing">Waiting for Genie…</p>}
          {m.problem&&<p role="alert" className="notice-error">{m.problem}{m.phase==='interrupted'&&<> <Link className="underline" to="/cart">Review cart</Link></>}</p>}
        </div>)}
        {preview&&<div className="genie-preview">
          <div className="order-top"><h2 className="font-bold">Review {preview.receipt.restaurantName}</h2><strong>{preview.receipt.etaMinutes} min</strong></div>
          <ul className="mt-2 text-sm">{preview.receipt.items.map(item=><li className="order-item" key={item.dishId}><DishPhoto name={item.name}/><span>{item.quantity} × {item.name}</span><b>{money(item.lineTotalPaise)}</b></li>)}</ul><p className="mt-2 text-sm">Delivery: {preview.receipt.address.label}, {preview.receipt.address.lines.join(', ')} {preview.receipt.address.city}</p><p className="mt-1 text-sm">Diet: {preview.receipt.constraints.diet??'not specified'} · Allergens: {preview.receipt.constraints.allergens.join(', ')||'none declared'}</p><p className="preview-total"><b>Total {money(preview.receipt.totalPaise)}</b><small>Fees {money(preview.receipt.feesPaise)}</small></p>
          <p className="text-xs">Expires {new Date(preview.expiresAt).toLocaleString()}</p>
          <Button className="mt-3 w-full" disabled={busy} onClick={()=>void confirm()}>{stage==='high'?'Separately approve order above ₹2,000':preview.requiresHighValueConfirmation?'Approve this preview':'Approve and place this order'}</Button>{stage==='normal'&&preview.requiresHighValueConfirmation&&<p className="mt-2 text-xs">A separate high-value approval will be required next.</p>}</div>}
        {messages.some(m=>m.text.startsWith('Order ')&&m.role==='Genie')&&<button className="track-link" onClick={()=>choose('Orders')}>Track your order →</button>}
        {error&&<p role="alert" className="notice-error">{error}</p>}
      </div>
      <div className="composer">
        {!canBrowse ? <Link to="/login" className="primary-action" onClick={()=>useCraving.getState().setDraft(text)}>Sign in to chat</Link> : <>
          <form onSubmit={e=>{e.preventDefault();void send();}}>
            <input ref={field} aria-label="Message Genie" autoComplete="off" value={text} onChange={e=>setText(e.target.value)} maxLength={2000} placeholder="Start typing…"/>
            <button type="submit" disabled={!realMode||busy||!text.trim()} aria-label={realMode?'Send':'Send message unavailable in demo'}><SendHorizontal size={21}/></button>
          </form>
          <small>{realMode?'Messages go to your AI provider. Review orders before approving.':'Drafts only · AI chat and dietary checks are offline.'}</small>
        </>}
      </div>
    </section>
    <aside className="genie-side">
      <div className="cart-switch">
        <button aria-pressed={!tracking} onClick={()=>choose('Cart')}>Cart {quantity>0?'('+quantity+')':''}</button>
        <button aria-pressed={tracking} onClick={()=>choose('Orders')}>Orders</button>
      </div>
      {tracking?<ConnectedOrders compact/>:canBrowse?<CartPanel embedded compact locked={busy}/>:<Link className="primary-action" to="/login">Sign in to see cart</Link>}
    </aside>
  </div>;

  if(full)return workspace;
  return <dialog ref={dialog} className={'genie-window '+dock} aria-label="Twiggy Genie" onCancel={()=>setDock(null)}
    onClick={e=>{if(e.target===dialog.current)setDock(null);}}>{workspace}</dialog>;
}

