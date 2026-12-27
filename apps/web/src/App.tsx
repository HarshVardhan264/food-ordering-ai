import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { ArrowUpRight, ChevronDown, ClipboardList, Compass, MapPin, Menu, X, UserRound } from 'lucide-react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { GenieFace, GenieGreeting, DishPhoto } from '@/components/DishPhoto';
import { Mark } from '@/components/GenieDemo';
import { useCraving } from '@/stores/craving';
import { catalogue } from '@/services/catalogue';
import { useUI } from '@/stores/ui';
import { useAuth } from '@/stores/auth';
import { apiOrigin, realMode } from '@/services/config';
import { CartPage, CheckoutPage, DiscoveryPage, GeniePage, MenuPage, OrdersPage, TrackingPreviewPage, AccountPage, AuthPage, OnboardingPage, NotFoundPage } from '@/pages';

const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const nav = [{ to: '/', label: 'Explore', Icon: Compass, end: true }, { to: '/genie', label: 'Genie', Icon: GenieFace }, { to: '/orders', label: 'Orders', Icon: ClipboardList }];

export function App() {
  const { pathname, hash, state, key } = useLocation();
  const [menuOpen,setMenuOpen]=useState(false);
  const menu=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!menuOpen)return;
    const outside=(event:PointerEvent)=>{
      if(!menu.current?.contains(event.target as Node))setMenuOpen(false);
    };
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){setMenuOpen(false);trigger.current?.focus();}
    };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',escape);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('keydown',escape);
    };
  },[menuOpen]);
  useEffect(() => {
    if (!['/login', '/signup', '/onboarding', '/genie'].includes(pathname)) useCraving.getState().setDraft(null);
  }, [pathname]);
  useEffect(()=>{
    setMenuOpen(false);
    if(hash==='#restaurants'){
      const results=document.getElementById('restaurants');
      results?.scrollIntoView();
      if(state?.focusSearch)results?.querySelector<HTMLInputElement>('input[type="search"]')?.focus({preventScroll:true});
    } else window.scrollTo({top:0});
  },[pathname,hash,key,state]);
  const { city, setCity } = useUI();
  const {token,user,session}=useAuth();const queryClient=useQueryClient();
  useEffect(()=>{
    if(!realMode||!token)return;
    const socket=io(apiOrigin || undefined,{auth:{token}});
    const refreshCart=()=>{void queryClient.invalidateQueries({queryKey:['cart']});};
    const refreshOrders=()=>{void queryClient.invalidateQueries({queryKey:['orders']});};
    socket.on('cart:updated',refreshCart);socket.on('order:placed',refreshOrders);socket.on('order:status_updated',refreshOrders);socket.on('order:cancelled',refreshOrders);
    socket.on('connect',()=>{refreshCart();refreshOrders();});
    return ()=>{socket.close();};
  },[token,queryClient]);
  const { data: cart } = useQuery({ queryKey: ['cart'], queryFn: catalogue.cart, enabled: !realMode || !!token });
  const count = cart?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;
  return <div className="twiggy-app min-h-screen bg-canvas text-ink" data-view={pathname.split('/')[1]||'home'}>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="site-head">
      <div className="site-bar">
        <Link to="/" className="brand" aria-label="Twiggy home">Twiggy<Mark/></Link>
        <Link to="/cart" aria-label={`${realMode?'Cart':'Demo cart'}, ${count} items`} className="cart-link">
          Cart <b key={count}>{count}</b>
        </Link>
        <div ref={menu} className="nav-disclosure" onBlur={e=>{
          if(e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))setMenuOpen(false);
        }}>
          <button ref={trigger} type="button" className="nav-toggle" aria-expanded={menuOpen}
            aria-controls="site-links" onClick={()=>setMenuOpen(!menuOpen)}>
            Menu {menuOpen?<X size={16}/>:<Menu size={16}/>}
          </button>
          <nav id="site-links" aria-label="Main navigation" hidden={!menuOpen}>
            <label className="city">
              <MapPin size={17}/>
              <select aria-label="City" value={city} onChange={e => setCity(e.target.value)}>
                {cities.map(c => <option key={c}>{c}</option>)}
              </select>
              <ChevronDown size={16}/>
            </label>
            {nav.map(({to,label,end,Icon})=>
              <NavLink key={to} end={end} to={to} onClick={()=>setMenuOpen(false)}>
                <Icon size={17}/>{label}
              </NavLink>)}
            <Link to={token?'/account':'/login'} onClick={()=>setMenuOpen(false)}
              className="account-link" aria-label={token?'Account':'Sign in'}>
              <UserRound size={17}/><span>{token&&user?user.name:'Sign in'}</span>
            </Link>
          </nav>
        </div>
      </div>
    </header>
    {!realMode && !['/','/genie','/login','/signup'].includes(pathname) && <p className="demo-strip" role="status">Demo mode · Temporary cart. Sign-in, live chat and ordering are offline.</p>}
    <main id="main" className={pathname==='/'?'home-main':'inside-main'}><Routes><Route path="/" element={<DiscoveryPage />} /><Route path="/restaurant/:id" element={<MenuPage />} /><Route path="/cart" element={<CartPage />} /><Route path="/checkout" element={<CheckoutPage />} /><Route path="/genie" element={null} /><Route path="/orders" element={<OrdersPage />} /><Route path="/tracking-preview" element={<TrackingPreviewPage />} /><Route path="/account" element={<AccountPage />} /><Route path="/onboarding" element={<OnboardingPage />} /><Route path="/login" element={<AuthPage mode="login" />} /><Route path="/signup" element={<AuthPage mode="signup" />} /><Route path="*" element={<NotFoundPage />} /></Routes><GeniePage key={session} host/></main>
    <footer className="site-foot">
      <div className="foot-top">
        <div><Link className="brand" to="/" aria-label="Twiggy home">Twiggy<Mark/></Link><p>From a craving to a cart.</p></div>
        <div><b>Explore</b><Link to="/#restaurants">Restaurants</Link><Link to="/genie">Chat with Genie</Link><Link to="/orders">Your orders</Link></div>
        <div><b>Account</b><Link to="/account">My account</Link>
          {token?<Link to="/onboarding">Preferences</Link>:<><Link to="/login">Log in</Link><Link to="/signup">Register</Link></>}
          <Link to="/cart">View cart</Link>
        </div>
        <Link to="/genie" className="foot-action">
          <span className="foot-tasting" aria-hidden="true"><DishPhoto name="Veg Hakka Noodles"/><DishPhoto name="Paneer Butter Masala"/><DishPhoto name="Pani Puri"/></span>
          <span>What’s for dinner? <ArrowUpRight/></span>
        </Link>
      </div>
      <div className="foot-bottom"><span>Twiggy Genie · Simulation only</span><span>No real deliveries or payments</span></div>
    </footer>
    <nav className="mobile-nav fixed inset-x-0 bottom-0 z-40 flex justify-around px-2 pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Mobile navigation">
      {[...nav, {to:'/account',label:'Account',Icon:UserRound}].map(({to,label,Icon, ...rest})=>
        <NavLink key={to} end={'end' in rest} to={to} className="relative flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium">
          {to==='/genie'&&pathname==='/'&&<GenieGreeting/>}
          <Icon size={19}/>{label}
        </NavLink>)}
    </nav>
  </div>;
}
