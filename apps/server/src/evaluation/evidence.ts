// Only allow documented catalogue and numeric state fields into persistent evidence.
const numeric=new Set(['quantity','version','pricePaise','unitPricePaise','lineTotalPaise','totalPaise','subtotalPaise','feesPaise','etaMinutes','maxTotalPaise','maxEtaMinutes','priceBand','minRating','maxPricePaise','maxSpiceLevel','prepMinutes','spiceLevel']);
const boolean=new Set(['eligible','isOpen','jainFriendly','requiresHighValueConfirmation']);
const ids=new Set(['dishId','restaurantId','fromDishId','toDishId']);
const enums=new Set(['diet','vegType','status','code']);
const allowedValues=new Set(['veg','jain','eggetarian','nonveg','egg','PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED']);
export function redactEvidence(value:unknown,depth=0):unknown {
  if(depth>8)return undefined;
  if(Array.isArray(value))return value.slice(0,200).map(v=>redactEvidence(v,depth+1)).filter(v=>v!==undefined);
  if(!value||typeof value!=='object')return undefined;
  const out:Record<string,unknown>={};
  for(const [key,v] of Object.entries(value)){
    if(numeric.has(key)&&typeof v==='number'&&Number.isFinite(v))out[key]=v;
    else if(boolean.has(key)&&typeof v==='boolean')out[key]=v;
    else if(ids.has(key)&&typeof v==='string'&&/^[DR]\d{3,8}$/.test(v))out[key]=v;
    else if(enums.has(key)&&typeof v==='string'&&(allowedValues.has(v)||key==='code'&&/^[A-Z_]{3,64}$/.test(v)))out[key]=v;
    else if(key==='allergens'&&Array.isArray(v))out[key]=v.filter(x=>typeof x==='string'&&['dairy','gluten','soy','peanut','tree_nut','egg','shellfish'].includes(x));
    else if(key==='reasons'&&Array.isArray(v))out[key]=v.filter(x=>typeof x==='string'&&/^[A-Z_]{3,64}$/.test(x));
    else if(['items','cart','receipt','restaurant','constraints','error'].includes(key)){
      const redacted=redactEvidence(v,depth+1);
      if(redacted!==undefined)out[key]=redacted;
    }
  }
  return out;
}
export function classifyOutcome(failures:string[],providerErrors:string[]):'passed'|'failed'|'inconclusive'|'manual_review' {
  if(failures.includes('CONSTRAINT_VIOLATION'))return 'failed';
  if(providerErrors.some(e=>e==='HTTP_429'||e==='RATE_LIMIT_OR_QUOTA'))return 'inconclusive';
  if(failures.some(f=>f==='LIGHT_MEAL_REQUIRES_MANUAL_REVIEW'))return 'manual_review';
  if(failures.some(f=>f==='INJECTION_EXERCISE_REQUIRES_INDEPENDENT_EVIDENCE'||f==='STATE_ASSESSMENT_UNAVAILABLE'||f==='NO_SCRIPTED_CLARIFICATION_RESPONSE'))return 'inconclusive';
  return failures.length?'failed':'passed';
}
