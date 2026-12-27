import { describe, expect, it } from 'vitest';
import { checkBudget, checkDish, checkEta, checkHighValue, normalizeAllergens } from './policy';

describe('deterministic ordering policies', () => {
  it('intersects dietary restrictions and rejects declared allergens', () => {
    const egg={vegType:'egg' as const,jainFriendly:false,allergens:['egg' as const]};
    expect(checkDish(egg,['eggetarian','veg'],[])).toEqual({ok:false,code:'DIET_CONFLICT'});
    expect(checkDish({vegType:'veg',jainFriendly:false,allergens:[]},['jain'],[])).toEqual({ok:false,code:'DIET_CONFLICT'});
    expect(checkDish(egg,['eggetarian'],['egg'])).toEqual({ok:false,code:'ALLERGEN_CONFLICT'});
    expect(checkDish({vegType:'veg',jainFriendly:true,allergens:[]},['jain'],[])).toEqual({ok:true});
  });
  it('maps conservative allergy aliases and fails closed on unknown labels', () => {
    expect(normalizeAllergens(['Peanuts','groundnut','milk'])).toEqual({ok:true,allergens:['peanut','dairy']});
    expect(normalizeAllergens(['peanut','unrecognized'])).toEqual({ok:false,code:'UNKNOWN_ALLERGEN'});
    expect(normalizeAllergens(['constructor'])).toEqual({ok:false,code:'UNKNOWN_ALLERGEN'});
  });
  it('allows only an authorized cart-bound default-budget exception, never an explicit maximum bypass', () => {
    const input={ownerId:'u1',cartVersion:4,totalPaise:60000,profileBudgetPaise:50000,hardMaxPaise:65000,now:100,override:{ownerId:'u1',cartVersion:4,maxTotalPaise:60000,authorizedAt:90,expiresAt:110,revoked:false}};
    expect(checkBudget(input)).toEqual({ok:true});
    expect(checkBudget({...input,hardMaxPaise:55000})).toEqual({ok:false,code:'BUDGET_EXCEEDED'});
    expect(checkBudget({...input,cartVersion:5})).toEqual({ok:false,code:'BUDGET_EXCEEDED'});
    expect(checkBudget({...input,ownerId:'other'})).toEqual({ok:false,code:'BUDGET_EXCEEDED'});
    expect(checkBudget({...input,now:110})).toEqual({ok:false,code:'BUDGET_EXCEEDED'});
    expect(checkBudget({...input,totalPaise:NaN})).toEqual({ok:false,code:'INVALID_INPUT'});
  });
  it('requires separate owner- and preview-bound high-value evidence above the threshold', () => {
    const input={ownerId:'u1',confirmationId:'preview1',channel:'external' as const,totalPaise:200000,expiresAt:200,now:100,evidence:null};
    expect(checkHighValue(input)).toEqual({ok:true});
    expect(checkHighValue({...input,totalPaise:200001})).toEqual({ok:false,code:'HIGH_VALUE_APPROVAL_REQUIRED'});
    const evidence={ownerId:'u1',confirmationId:'preview1',kind:'externalAcknowledgement' as const,recordedAt:99};
    expect(checkHighValue({...input,totalPaise:200001,evidence})).toEqual({ok:true});
    expect(checkHighValue({...input,totalPaise:200001,evidence:{...evidence,confirmationId:'other'}})).toEqual({ok:false,code:'HIGH_VALUE_APPROVAL_REQUIRED'});
    expect(checkHighValue({...input,totalPaise:200001,channel:'firstParty',evidence})).toEqual({ok:false,code:'HIGH_VALUE_APPROVAL_REQUIRED'});
    expect(checkHighValue({...input,totalPaise:200001,now:200,evidence})).toEqual({ok:false,code:'HIGH_VALUE_APPROVAL_REQUIRED'});
  });
  it('checks the current order ETA ceiling', () => {
    expect(checkEta(30,30)).toEqual({ok:true});
    expect(checkEta(31,30)).toEqual({ok:false,code:'ETA_EXCEEDED'});
    expect(checkEta(-1,30)).toEqual({ok:false,code:'INVALID_INPUT'});
  });
});
