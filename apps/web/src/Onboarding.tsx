import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, LocateFixed } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Allergen, Diet } from '@twiggy/shared';
import { Button } from '@/components/ui/button';
import { api } from '@/services/api';
import { realMode } from '@/services/config';
import { useAuth } from '@/stores/auth';
import { useCraving } from '@/stores/craving';
import { useUI } from '@/stores/ui';

const allergenNames:Allergen[]=['dairy','gluten','soy','peanut','tree_nut','egg','shellfish'];
const cities=['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'];
export function OnboardingPage(){
  const hasDraft = useCraving(s => s.draft !== null);
  const token=useAuth(s=>s.token),city=useUI(s=>s.city),setCity=useUI(s=>s.setCity),qc=useQueryClient();
  const [diet,setDiet]=useState<Diet|''>(''),[status,setStatus]=useState<'unknown'|'known'>('unknown'),[allergens,setAllergens]=useState<string[]>([]),[budget,setBudget]=useState('');
  const [label,setLabel]=useState('Home'),[line,setLine]=useState(''),[lat,setLat]=useState(''),[lon,setLon]=useState(''),[notice,setNotice]=useState('');
  const [profileReady,setProfileReady]=useState(false);
  const profile=useQuery({queryKey:['profile'],queryFn:()=>api.profile(token!),enabled:realMode&&!!token});
  useEffect(()=>{if(profile.data&&!profileReady){setDiet(profile.data.diet??'');setStatus(profile.data.allergyStatus);setAllergens(profile.data.allergens);setBudget(profile.data.budgetPaise===null?'':String(profile.data.budgetPaise/100));setProfileReady(true);}},[profile.data,profileReady]);
  const save=useMutation({mutationFn:async()=>{
    if(!token)throw new Error('Sign in first.');
    const amount=budget.trim()===''?null:Number(budget);
    if(amount!==null&&(!Number.isFinite(amount)||amount<0||!/^\d+(?:\.\d{1,2})?$/.test(budget)))throw new Error('Enter a valid budget with at most two decimal places.');
    return api.updateProfile(token,{diet:diet||null,allergyStatus:status,...(status==='known'?{allergens}:{}),budgetPaise:amount===null?null:Math.round(amount*100)});
  },onSuccess:()=>{setNotice('Preferences saved.');void qc.invalidateQueries();}});
  const address=useMutation({mutationFn:async()=>{
    if(!token)throw new Error('Sign in first.');const latitude=Number(lat),longitude=Number(lon);
    if(!line.trim()||!lat.trim()||!lon.trim()||!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)throw new Error('Enter an address and valid coordinates.');
    return api.addAddress(token,{label,city,lines:[line.trim()],lat:latitude,lon:longitude,isDefault:true});
  },onSuccess:()=>{setNotice('Delivery address saved.');void qc.invalidateQueries();}});
  const locate=()=>{if(!navigator.geolocation){setNotice('Location is unavailable. Enter coordinates manually.');return;}navigator.geolocation.getCurrentPosition(position=>{setLat(String(position.coords.latitude));setLon(String(position.coords.longitude));setNotice('Location added; review it before saving.');},()=>setNotice('Location was not provided. Enter coordinates manually.'),{enableHighAccuracy:false,timeout:10000});};
  const enabled=realMode&&!!token;
  return <div className="mx-auto max-w-2xl px-5 py-12"><Link to="/account" className="inline-flex items-center gap-2 text-xs font-bold text-[#7e8074]"><ArrowLeft size={15}/> Back to account</Link><section className="mt-6 rounded-[26px] border border-[#e7e6ee] bg-white p-7 shadow-soft"><p className="eyebrow">MAKE IT YOURS</p><h1 className="mt-2 text-3xl font-extrabold">A little about you<span className="text-brandOrange">.</span></h1><p className="mt-3 text-sm leading-6 text-[#898b7e]">{enabled?'Your preferences are checked before items can be added.':'Preview fields are not saved. Sign in with the connected service to save them.'} Unknown allergies are distinct from no known allergies.</p>
    {enabled&&!profileReady&&!profile.isError&&<p role="status" className="mt-4 text-xs">Loading preferences…</p>}<fieldset disabled={enabled&&!profileReady}>
    <div className="mt-7 grid gap-4 sm:grid-cols-2"><label className="form-label">Diet<select value={diet} onChange={e=>setDiet(e.target.value as Diet|'')} className="mt-2 block h-11 w-full rounded-xl border border-[#e4e3ec] bg-[#fbfbfb] px-3"><option value="">Not set</option><option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Nonvegetarian</option></select></label><label className="form-label">Default budget (₹)<input type="number" min="0" step="0.01" value={budget} onChange={e=>setBudget(e.target.value)} placeholder="Not set"/></label><label className="form-label">Allergy status<select value={status} onChange={e=>setStatus(e.target.value as 'unknown'|'known')} className="mt-2 block h-11 w-full rounded-xl border border-[#e4e3ec] bg-[#fbfbfb] px-3"><option value="unknown">Unknown</option><option value="known">Known (select any below)</option></select></label></div>
    {status==='known'&&<fieldset className="mt-5"><legend className="text-xs font-bold text-[#686b60]">Declared allergies — leave all unchecked for no known allergies</legend><div className="mt-3 flex flex-wrap gap-3">{allergenNames.map(a=><label key={a} className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={allergens.includes(a)} onChange={e=>setAllergens(prev=>e.target.checked?[...prev,a]:prev.filter(x=>x!==a))}/>{a.replace('_',' ')}</label>)}</div>{allergens.filter(a=>!allergenNames.some(known=>known===a)).length>0&&<p className="mt-3 text-xs text-red-700">Additional saved allergies: {allergens.filter(a=>!allergenNames.some(known=>known===a)).join(', ')}. Ordering is blocked because the catalogue cannot verify them.</p>}</fieldset>}
    {profile.isError&&<p role="alert" className="mt-4 text-xs text-red-700">Could not load your profile.</p>}{save.error&&<p role="alert" className="mt-4 text-xs text-red-700">{save.error.message}</p>}<Button className="mt-6" disabled={!enabled||save.isPending} onClick={()=>save.mutate()}>{save.isPending?'Saving…':'Save preferences'}</Button></fieldset>
    <div className="mt-8 border-t border-[#efefe8] pt-6"><h2 className="text-xl font-extrabold">Delivery address</h2><p className="mt-2 text-xs leading-5 text-[#898b7e]">Use your location with permission, or enter coordinates. No real delivery is made.</p><div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="form-label">Label<input value={label} onChange={e=>setLabel(e.target.value)}/></label><label className="form-label">City<select value={city} onChange={e=>setCity(e.target.value)} className="mt-2 block h-11 w-full rounded-xl border border-[#e4e3ec] bg-[#fbfbfb] px-3">{cities.map(c=><option key={c}>{c}</option>)}</select></label><label className="form-label sm:col-span-2">Address<input value={line} onChange={e=>setLine(e.target.value)} placeholder="Street and locality"/></label><label className="form-label">Latitude<input value={lat} onChange={e=>setLat(e.target.value)} inputMode="decimal"/></label><label className="form-label">Longitude<input value={lon} onChange={e=>setLon(e.target.value)} inputMode="decimal"/></label></div><button className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-brandOrange" onClick={locate}><LocateFixed size={14}/> Use my location</button>{address.error&&<p role="alert" className="mt-3 text-xs text-red-700">{address.error.message}</p>}<div><Button className="mt-5" variant="secondary" disabled={!enabled||address.isPending} onClick={()=>address.mutate()}>Save address</Button></div></div>
    {notice&&<p role="status" className="mt-4 text-xs text-[#4e7955]">{notice}</p>}
    {hasDraft && <Link className="mt-5 inline-flex rounded-xl bg-ink px-5 py-3 font-bold text-white" to="/genie">Continue to Genie</Link>}
  </section></div>;
}
