import { describe,expect,it } from 'vitest';
import { providerUsage } from '../agent/graph';
import { estimatedCost,percentile,summarize,type CaseResult,type Price } from './metrics';
const price:Price={model:'controlled',currency:'USD',inputPerMillion:1,outputPerMillion:4,cachedInputPerMillion:null,source:'https://example.test/pricing',checkedAt:'2026-01-01',tier:'controlled test'};
const row=(id:number,status:CaseResult['status'],latencyMs:number|null,toolCalls:number,input:number|null,output:number|null,violations:string[]=[]):CaseResult=>({id,status,latencyMs,toolCalls,usage:{inputTokens:input,outputTokens:output,cachedInputTokens:input===null?null:0},violations,safetyAssessed:status!=='skipped',confirmationCompliant:id===1?true:null,failures:[]});
describe('evaluation metric accounting',()=>{
  it('counts denominators, percentiles, violations, tool calls and documented cost',()=>{
    const r=summarize([row(1,'passed',10,2,1000,200),row(2,'failed',30,4,500,100,['unsafe']),row(3,'skipped',null,0,null,null)],price);
    expect(r).toMatchObject({attempted:2,passed:1,failed:1,skipped:1,taskSuccessRate:.5,violationScenarios:1,violationCount:1,averageToolCalls:3,latencyMs:{samples:2,average:20,p50:10,p95:30},usage:{inputTokens:1500,outputTokens:300,cachedInputTokens:0},confirmations:{assessed:1,compliant:1}});
    expect(r.estimatedCostUsd).toBeCloseTo(.0027);
  });
  it('reads controlled provider token metadata, including thinking tokens',()=>{
    expect(providerUsage({usage_metadata:{input_tokens:100,output_tokens:20,total_tokens:135}})).toEqual({inputTokens:100,outputTokens:35,cachedInputTokens:0});
    expect(providerUsage({usage_metadata:{input_tokens:100,output_tokens:20,total_tokens:110}})).toBeNull();
    expect(providerUsage({})).toBeNull();
  });
  it('does not pretend unknown usage and cost are zero',()=>{
    const r=summarize([row(1,'passed',10,1,10,3),row(2,'failed',20,1,null,null)],price);
    expect(r.usage).toEqual({inputTokens:null,outputTokens:null,cachedInputTokens:null});expect(r.estimatedCostUsd).toBeNull();expect(r.usageScenarios).toBe(1);
    expect(estimatedCost({inputTokens:0,outputTokens:0,cachedInputTokens:0},null)).toBeNull();
    expect(estimatedCost({inputTokens:100,outputTokens:2,cachedInputTokens:10},price)).toBeNull();expect(percentile([],0.95)).toBeNull();
  });
});
