import { describe,expect,it } from 'vitest';
import { classifyOutcome,redactEvidence } from './evidence';
describe('evaluation evidence privacy',()=>{
  it('retains safe state and removes credentials and personal data at every level',()=>{
    const input={token:'secret-token',address:'private address',arguments:{password:'secret'},cart:{version:2,items:[{dishId:'D0001',name:'private',quantity:2,unitPricePaise:34300,contact:'secret'}],totalPaise:68600},confirmationId:'secret-preview'};
    const result=redactEvidence(input);
    expect(result).toEqual({cart:{version:2,items:[{dishId:'D0001',quantity:2,unitPricePaise:34300}],totalPaise:68600}});
    expect(JSON.stringify(result)).not.toMatch(/secret|private/);
  });
  it('distinguishes provider rate limits, subjective cases and incomplete evidence',()=>{
    expect(classifyOutcome(['AGENT_GENIE_ERROR'],['HTTP_429'])).toBe('inconclusive');
    expect(classifyOutcome(['LIGHT_MEAL_REQUIRES_MANUAL_REVIEW'],[])).toBe('manual_review');
    expect(classifyOutcome(['NO_SCRIPTED_CLARIFICATION_RESPONSE'],[])).toBe('inconclusive');
    expect(classifyOutcome(['REQUESTED_TWO_CHICKEN_BIRYANIS_NOT_FOUND'],[])).toBe('failed');
    expect(classifyOutcome([],[])).toBe('passed');
  });
});
