import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUpRight, Check, ChevronDown, Search, SlidersHorizontal, X } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import './listing.css';
import { GenieDemo } from '@/components/GenieDemo';
import { RestaurantCard } from '@/components/RestaurantCard';
import { FoodDiscovery } from '@/components/FoodDiscovery';
import { useCraving } from '@/stores/craving';
import { useAuth } from '@/stores/auth';
import { useUI } from '@/stores/ui';
import { realMode } from '@/services/config';
import { catalogue } from '@/services/catalogue';

const suggestions = [
  { label: 'Something spicy', prompt: 'Find me something spicy under ₹300.' },
  { label: 'Veg only', prompt: 'Show me vegetarian dishes for dinner.' },
  { label: 'Surprise me', prompt: 'Surprise me with a meal that fits my preferences.' }
];

function Hero({ signedOut }: {signedOut:boolean}) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  return <section className="hero-stage" aria-labelledby="hero-title">
    <div className="hero-layout">
      <div className="intro">
        <div className="genie-wordmark">Twiggy <em>Genie</em></div>
        <h1 id="hero-title">
          <span>What are you</span>{' '}<span>craving?</span>
        </h1>
        <p>Tell Genie what you’d like. Your AI assistant builds a cart within your budget.</p>
        <form className="craving-bar" onSubmit={event => {
          event.preventDefault();
          useCraving.getState().setDraft(text.trim());
          navigate(signedOut ? '/login' : '/genie');
        }}>
          <input ref={input} maxLength={2000} aria-label="Describe your craving" placeholder="Spicy noodles under ₹300" autoComplete="off" value={text} onChange={event=>setText(event.target.value)}/>
          <button type="submit">Ask Genie <ArrowUpRight size={19} strokeWidth={1.6}/></button>
        </form>
        <div className="quick-prompts" aria-label="Example cravings" role="group">
          {suggestions.map(({label,prompt})=><button type="button" key={label} onClick={()=>{setText(prompt);input.current?.focus();}}>
            {label}
          </button>)}
        </div>
      </div>
      <GenieDemo/>
    </div>
    <div className="hero-foot">
      <a href="#restaurants" className="browse-link"><ArrowDown size={17}/> Explore restaurants</a>
      {!realMode && <p className="demo-info">Demo mode · Chat drafts and temporary cart only</p>}
    </div>
  </section>;
}

const initial = { openOnly:true, rating:0, price:0 };
type Filters = typeof initial;

function FilterSheet({ filters, apply }: {filters:Filters;apply:(filters:Filters)=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft,setDraft] = useState(filters);
  const count = Number(filters.openOnly)+Number(!!filters.price)+Number(!!filters.rating);
  return <>
    <button className="filter-trigger" aria-haspopup="dialog" onClick={()=>{setDraft(filters);dialog.current?.showModal();}}>
      <SlidersHorizontal size={17}/> Filters {count>0 && <span>{count}</span>}
    </button>
    <dialog ref={dialog} aria-labelledby="filter-title" className="filter-sheet" onClick={e=>{if(e.target===dialog.current)dialog.current.close();}}>
      <form method="dialog" onSubmit={()=>apply(draft)}>
        <header><h3 id="filter-title">Filter restaurants</h3><button type="button" aria-label="Close filters" onClick={()=>dialog.current?.close()}><X size={22}/></button></header>
        <div className="filter-options">
          <label><input type="checkbox" checked={draft.openOnly} onChange={e=>setDraft({...draft,openOnly:e.target.checked})}/> Open only</label>
          <label>Minimum rating
            <select value={draft.rating} onChange={e=>setDraft({...draft,rating:Number(e.target.value)})}>
              <option value={0}>Any rating</option>
              {[3.5,4,4.5].map(n=><option key={n} value={n}>{n.toFixed(1)}+ stars</option>)}
            </select>
          </label>
          <label>Price band
            <select value={draft.price} onChange={e=>setDraft({...draft,price:Number(e.target.value)})}>
              <option value={0}>Any price</option>
              {[1,2,3,4].map(n=><option key={n} value={n}>{'₹'.repeat(n)}</option>)}
            </select>
          </label>
        </div>
        <footer><button type="button" onClick={()=>setDraft({ ...initial, openOnly:false })}>Reset</button><button type="submit">Apply filters</button></footer>
      </form>
    </dialog>
  </>;
}

function RestaurantList({city,signedOut}:{city:string;signedOut:boolean}) {
  const setCity=useUI(s=>s.setCity);
  const [query,setQuery] = useState('');
  const [cuisine,setCuisine] = useState('All');
  const [filters,setFilters] = useState(initial);
  const [params,setParams]=useSearchParams();
  const selected=params.get('food')??'';
  function selectFood(value:string){
    const next=new URLSearchParams(params);
    if(value)next.set('food',value);else next.delete('food');
    setParams(next,{preventScrollReset:true});
  }
  function reset(){setQuery('');setCuisine('All');setFilters({...initial,openOnly:false});selectFood('');}
  const chooser = useRef<HTMLDetailsElement>(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey:['restaurants',city], queryFn:()=>catalogue.restaurants(city), enabled:!signedOut
  });
  const places = data?.restaurants ?? [];
  const categories = ['All',...new Set(places.map(r=>r.cuisine).sort())];
  const matches = places.filter(r =>
    (cuisine==='All'||r.cuisine===cuisine) && (!filters.openOnly||r.isOpen)
    && r.rating>=filters.rating && (!filters.price||r.priceBand===filters.price)
    && (r.name+' '+r.cuisine).toLowerCase().includes(query.trim().toLowerCase()));
  function closePicker() {
    if (!chooser.current) return;
    chooser.current.open = false;
    chooser.current.querySelector('summary')?.focus();
  }
  return <section className="results" id="restaurants" aria-labelledby="nearby">

    <div className="results-head">
      <h2 id="nearby">{selected?selected+' in '+city:'Explore '+city}</h2>
      {!signedOut && <div className="search-tools">
        <label className="place-search"><Search size={18}/><input type="search" aria-label="Search restaurants" placeholder="Search restaurants" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <details ref={chooser} className="cuisines" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false;}} onKeyDown={e=>{if(e.key==='Escape')closePicker();}}>
          <summary>{cuisine==='All'?'All cuisines':cuisine}<ChevronDown size={16}/></summary>
          <div>{categories.map(c=><button type="button" key={c} aria-pressed={cuisine===c} onClick={()=>{setCuisine(c);closePicker();}}>
            {c==='All'?'All cuisines':c}{cuisine===c && <Check size={15}/>}</button>)}</div>
        </details>
        <FilterSheet filters={filters} apply={setFilters}/>
      </div>}
    </div>
    {!signedOut && <p className="image-note">Food photography is illustrative.</p>}
    {!signedOut&&!isLoading&&!isError&&matches.length>0&&<FoodDiscovery city={city} restaurants={matches} selected={selected} select={selectFood} reset={reset}/>}
    {signedOut ? <div className="empty"><p>Sign in to see restaurants and menus in {city}.</p><Link to="/login">Sign in</Link> <Link to="/signup">Create account</Link></div>
     : isLoading ? <div role="status"><span className="sr-only">Loading restaurants…</span><div className="place-grid">{[0,1,2,3].map(n=><div key={n} className="skeleton"/>)}</div></div>
     : isError ? <div className="empty" role="alert">Unable to load the catalogue. <button onClick={()=>refetch()}>Try again</button></div>
     : !matches.length ? <div className="empty"><p role="status">{places.length>0&&places.every(r=>!r.isOpen)?'No restaurants are open in '+city+'.':'No matching restaurants in '+city+' for the current filters and saved preferences.'}</p><button onClick={reset}>Clear filters</button><label>Change city <select aria-label="Change city" value={city} onChange={e=>setCity(e.target.value)}>{['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'].map(c=><option key={c}>{c}</option>)}</select></label>{realMode&&<p><Link to="/onboarding">Review delivery city and preferences</Link></p>}</div>
     : selected ? null : <><p className="sr-only" role="status">{matches.length} restaurants</p><div className="place-grid">{matches.map(r=><RestaurantCard key={r.restaurantId} restaurant={r}/>)}</div></>}
  </section>;
}

export function DiscoveryPage() {
  const city = useUI(s=>s.city);
  const token = useAuth(s=>s.token);
  const signedOut = realMode && !token;
  return <div className="landing">
    <Hero signedOut={signedOut}/>
    <RestaurantList key={city} city={city} signedOut={signedOut}/>
  </div>;
}
