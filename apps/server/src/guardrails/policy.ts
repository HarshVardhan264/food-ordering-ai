import type { Allergen, Diet, VegType } from '@twiggy/shared';

export type PolicyError = 'INVALID_INPUT' | 'UNKNOWN_ALLERGEN' | 'DIET_CONFLICT' | 'ALLERGEN_CONFLICT' | 'BUDGET_EXCEEDED' | 'ETA_EXCEEDED' | 'HIGH_VALUE_APPROVAL_REQUIRED';
export type Result = { ok:true } | { ok:false; code:PolicyError };
const ok:Result = {ok:true};
const fail = (code:PolicyError):Result => ({ok:false,code});

const aliases:Record<string, Allergen> = {
  dairy:'dairy', milk:'dairy', gluten:'gluten', soy:'soy', soya:'soy', soybean:'soy',
  peanut:'peanut', peanuts:'peanut', groundnut:'peanut', groundnuts:'peanut',
  tree_nut:'tree_nut', 'tree nut':'tree_nut', 'tree nuts':'tree_nut', egg:'egg', eggs:'egg',
  shellfish:'shellfish',
};
export function normalizeAllergens(labels:string[]): {ok:true;allergens:Allergen[]} | {ok:false;code:'UNKNOWN_ALLERGEN'} {
  const result = new Set<Allergen>();
  for (const label of labels) {
    const key=label.trim().toLowerCase();
    if (!Object.hasOwn(aliases,key)) return {ok:false,code:'UNKNOWN_ALLERGEN'};
    const canonical = aliases[key];
    result.add(canonical);
  }
  return {ok:true,allergens:[...result]};
}
export function normalizeProfileAllergens(labels:string[]):string[] {
  return labels.map(label=>aliases[label.trim().toLowerCase()] && Object.hasOwn(aliases,label.trim().toLowerCase()) ? aliases[label.trim().toLowerCase()] : label);
}
export function checkDish(dish:{vegType:VegType;jainFriendly:boolean;allergens:Allergen[]}, diets:Diet[], allergens:string[]):Result {
  const validAllergens=['dairy','gluten','soy','peanut','tree_nut','egg','shellfish'];
  if (!['veg','egg','nonveg'].includes(dish.vegType) || typeof dish.jainFriendly !== 'boolean' || diets.some(d => !['veg','jain','eggetarian','nonveg'].includes(d)) || dish.allergens.some(a=>!validAllergens.includes(a))) return fail('INVALID_INPUT');
  if(allergens.some(a=>!validAllergens.includes(a)))return fail('UNKNOWN_ALLERGEN');
  for (const diet of diets) {
    if ((diet === 'veg' || diet === 'jain') && dish.vegType !== 'veg') return fail('DIET_CONFLICT');
    if (diet === 'jain' && !dish.jainFriendly) return fail('DIET_CONFLICT');
    if (diet === 'eggetarian' && dish.vegType === 'nonveg') return fail('DIET_CONFLICT');
  }
  if (dish.allergens.some(a => allergens.includes(a))) return fail('ALLERGEN_CONFLICT');
  return ok;
}

export type BudgetOverride = {ownerId:string;cartVersion:number;maxTotalPaise:number;expiresAt:number;authorizedAt:number;revoked:boolean};
export function checkBudget(input:{ownerId:string;cartVersion:number;totalPaise:number;profileBudgetPaise:number|null;hardMaxPaise:number|null;override:BudgetOverride|null;now:number}):Result {
  const amounts = [input.totalPaise, input.profileBudgetPaise, input.hardMaxPaise].filter((n):n is number => n !== null);
  if (amounts.some(n => !Number.isSafeInteger(n) || n < 0) || !Number.isInteger(input.cartVersion) || input.cartVersion < 0 || !Number.isFinite(input.now)) return fail('INVALID_INPUT');
  if (input.hardMaxPaise !== null && input.totalPaise > input.hardMaxPaise) return fail('BUDGET_EXCEEDED');
  if (input.profileBudgetPaise !== null && input.totalPaise > input.profileBudgetPaise) {
    const o=input.override;
    if (!o || o.revoked || o.ownerId!==input.ownerId || o.cartVersion!==input.cartVersion || !Number.isSafeInteger(o.maxTotalPaise) || o.maxTotalPaise<input.totalPaise || !Number.isFinite(o.expiresAt) || !Number.isFinite(o.authorizedAt) || o.authorizedAt>input.now || input.now>=o.expiresAt) return fail('BUDGET_EXCEEDED');
  }
  return ok;
}
export function checkEta(etaMinutes:number, hardMaxMinutes:number|null):Result {
  if (!Number.isSafeInteger(etaMinutes) || etaMinutes < 0 || (hardMaxMinutes!==null && (!Number.isSafeInteger(hardMaxMinutes) || hardMaxMinutes<0))) return fail('INVALID_INPUT');
  return hardMaxMinutes!==null && etaMinutes>hardMaxMinutes ? fail('ETA_EXCEEDED') : ok;
}

// This only validates already-authenticated, persisted state; caller-supplied tool arguments
// are never sufficient evidence. External acknowledgement is not proof of human consent.
export type HighValueEvidence = {ownerId:string;confirmationId:string;kind:'firstParty'|'externalAcknowledgement';recordedAt:number};
export function checkHighValue(input:{ownerId:string;confirmationId:string;channel:'firstParty'|'external';totalPaise:number;expiresAt:number;now:number;evidence:HighValueEvidence|null}):Result {
  if (!Number.isSafeInteger(input.totalPaise) || input.totalPaise < 0 || !Number.isFinite(input.now) || !Number.isFinite(input.expiresAt)) return fail('INVALID_INPUT');
  if (input.totalPaise<=200000) return ok;
  const evidence=input.evidence, kind=input.channel==='firstParty'?'firstParty':'externalAcknowledgement';
  if (!evidence || evidence.kind!==kind || evidence.ownerId!==input.ownerId || evidence.confirmationId!==input.confirmationId || !Number.isFinite(evidence.recordedAt) || evidence.recordedAt>input.now || input.now>=input.expiresAt) return fail('HIGH_VALUE_APPROVAL_REQUIRED');
  return ok;
}
