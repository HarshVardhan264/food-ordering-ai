import type { Allergen, Diet } from '@twiggy/shared';
import { normalizeAllergens } from '../guardrails/policy';

export type ExtractedConstraints={diet?:Diet;allergens?:Allergen[];maxTotalPaise?:number;maxEtaMinutes?:number};
export function mergeConstraints(values:ExtractedConstraints[]):ExtractedConstraints {
  const result:ExtractedConstraints={};
  const diets: Diet[]=['jain','veg','eggetarian','nonveg'];
  result.diet=diets.find(d=>values.some(v=>v.diet===d));
  const allergens=[...new Set(values.flatMap(v=>v.allergens??[]))];if(allergens.length)result.allergens=allergens;
  const amounts=values.flatMap(v=>v.maxTotalPaise===undefined?[]:[v.maxTotalPaise]);if(amounts.length)result.maxTotalPaise=Math.min(...amounts);
  const times=values.flatMap(v=>v.maxEtaMinutes===undefined?[]:[v.maxEtaMinutes]);if(times.length)result.maxEtaMinutes=Math.min(...times);
  if(result.diet===undefined)delete result.diet;
  return result;
}
// Conservative recognition for common explicit phrases. Unsupported allergy labels stop the turn;
// this does not claim to understand every possible natural-language restriction.
export function extractConstraints(text:string):{constraints:ExtractedConstraints;question?:string} {
  const result:ExtractedConstraints={},lower=text.toLowerCase();
  if(/\bjain\b/.test(lower))result.diet='jain';
  else if(/\beggetarian\b/.test(lower))result.diet='eggetarian';
  else if(/\bvegetarian\b|\bveg(?:etarian)?\b/.test(lower)&&!/\bnon[- ]?veg(?:etarian)?\b/.test(lower))result.diet='veg';
  const aliases:Record<string,Allergen>={peanut:'peanut',peanuts:'peanut',groundnut:'peanut',groundnuts:'peanut',milk:'dairy',dairy:'dairy',gluten:'gluten',soy:'soy',soya:'soy',egg:'egg',eggs:'egg',shellfish:'shellfish','tree nut':'tree_nut','tree nuts':'tree_nut'};
  const found=new Set<Allergen>();
  const expression=/\b(?:no|without|allergic to|allergy to|free of)\s+(peanuts?|groundnuts?|milk|dairy|gluten|soy|soya|eggs?|shellfish|tree nuts?)\b/gi;
  for(const match of lower.matchAll(expression))found.add(aliases[match[1]]);
  for(const match of lower.matchAll(/\b(peanuts?|groundnuts?|milk|dairy|gluten|soy|soya|eggs?|shellfish|tree nuts?)[- ]free\b/gi))found.add(aliases[match[1]]);
  for(const match of lower.matchAll(/\b(peanuts?|groundnuts?|milk|dairy|gluten|soy|soya|eggs?|shellfish|tree nuts?)\s+allerg(?:y|ic)\b/gi))found.add(aliases[match[1]]);
  const allergyLabel=lower.match(/\b([a-z]+)\s+allergy\b/);
  if(allergyLabel && !aliases[allergyLabel[1]])return {constraints:result,question:'The catalogue does not identify that allergy. What restriction can I safely use?'};
  if(/\bvegan\b/.test(lower))return {constraints:result,question:'The catalogue does not identify vegan dishes. Would you like to specify supported restrictions?'};
  const negative=lower.match(/\b(?:no|without|free of)\s+([a-z][a-z_]*(?:\s+nuts?)?)/);
  if(negative && !aliases[negative[1]] && !['more','preference','preferences','thanks','allergies'].includes(negative[1]))
    return {constraints:result,question:'The catalogue does not identify that restriction. What supported option would you like?'};
  const explicitAllergy=lower.match(/\b(?:allergic to|allergy to)\s+([^,.!?]+)/);
  if(explicitAllergy){
    const labels=explicitAllergy[1].split(/\s+(?:and|or)\s+/).map(s=>s.trim());
    const normalized=normalizeAllergens(labels);
    if(!normalized.ok)return {constraints:result,question:'The catalogue does not identify that allergy. What restriction can I safely use?'};
    normalized.allergens.forEach(a=>found.add(a));
  }
  const exclusions=lower.match(/\b(?:without|free of|no)\s+(?!more than\b)([^.!?]+?)(?=\s+(?:under|below|within|that|please|i am|i'm|budget|arrives|for)\b|[.!?]|$)/);
  if(exclusions){
    const labels=exclusions[1].split(/,|\s+(?:and|or)\s+/).map(s=>s.trim().replace(/^(?:no|without)\s+/,'' )).filter(Boolean);
    if(labels.length===1 && ['allergies','preference','preferences','thanks'].includes(labels[0])){/* No relaxation is inferred. */}
    else {const normalized=normalizeAllergens(labels);if(!normalized.ok)return {constraints:result,question:'The catalogue does not identify that restriction. What supported option would you like?'};normalized.allergens.forEach(a=>found.add(a));}
  }
  if(/\bintoleran(?:t|ce)\b/.test(lower)&&found.size===0)return {constraints:result,question:'Which supported allergy restriction should I apply?'};
  if(found.size)result.allergens=[...found];
  const eta=lower.match(/\b(?:within|under|below|at most|no more than)\s*(\d+)\s*(?:minutes?|mins?)\b/);
  if(eta)result.maxEtaMinutes=Number(eta[1]);
  const amount=/\b(?:under|below|less than|at most|no more than|maximum|max|up\s*to|upto|upt|budget(?:\s+(?:is|of|to|up\s*to|upto|upt))?)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)/gi;
  for(const match of lower.matchAll(amount)){
    const suffix=lower.slice((match.index??0)+match[0].length);
    if(/^\s*(?:minutes?|mins?)\b/.test(suffix))continue;
    const value=Math.round(Number(match[1])*100);if(Number.isSafeInteger(value))result.maxTotalPaise=result.maxTotalPaise===undefined?value:Math.min(result.maxTotalPaise,value);
  }
  if(result.maxTotalPaise===undefined){const rupees=lower.match(/₹\s*(\d+(?:\.\d{1,2})?)/);if(rupees){const value=Math.round(Number(rupees[1])*100);if(Number.isSafeInteger(value))result.maxTotalPaise=value;}}
  if(/\b(?:budget|maximum|max|less than|no more than|at most|under|below)\b/.test(lower) && result.maxTotalPaise===undefined && result.maxEtaMinutes===undefined)
    return {constraints:result,question:'What is the maximum total you want to spend?'};
  return {constraints:result};
}

export function contextualBudget(text:string,history:{role:'user'|'assistant';content:string}[]):number|undefined {
  const direct=extractConstraints(text).constraints.maxTotalPaise;if(direct!==undefined)return direct;
  const last=history.at(-1);
  if(last?.role==='assistant'&&/\b(?:budget|maximum|max(?:imum)?\s+total|spend)\b/i.test(last.content)&&last.content.includes('?')){
    if(/^(?:yes|yeah|yah|yep|sure|okay|ok)[.!\s]*$/i.test(text.trim())){
      const amounts=[...last.content.matchAll(/₹\s*(\d+(?:\.\d{1,2})?)/g)];
      if(amounts.length){const amount=Math.round(Number(amounts.at(-1)![1])*100);return Number.isSafeInteger(amount)?amount:undefined;}
      return extractConstraints(last.content).constraints.maxTotalPaise;
    }
    const bare=text.trim().match(/^(?:₹|rs\.?\s*)?(\d+(?:\.\d{1,2})?)\s*[.!]?$/i);
    if(bare){const amount=Math.round(Number(bare[1])*100);if(Number.isSafeInteger(amount))return amount;}
  }
  return undefined;
}
