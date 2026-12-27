export type Usage={inputTokens:number|null;outputTokens:number|null;cachedInputTokens:number|null};
export type Price={model:string;currency:'USD';inputPerMillion:number;outputPerMillion:number;cachedInputPerMillion:number|null;source:string;checkedAt:string;tier:string};
export type CaseResult={id:number;status:'passed'|'failed'|'skipped';latencyMs:number|null;toolCalls:number;usage:Usage;violations:string[];safetyAssessed:boolean;confirmationCompliant:boolean|null;failures:string[];reason?:string};
function isCount(value:number|null):value is number{return value!==null&&Number.isSafeInteger(value)&&value>=0;}
export function percentile(values:number[],p:number):number|null {
  if(!values.length)return null;
  if(!Number.isFinite(p)||p<0||p>1||values.some(n=>!Number.isFinite(n)||n<0))throw new Error('Invalid percentile input');
  const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.max(0,Math.ceil(p*sorted.length)-1)];
}
export function estimatedCost(usage:Usage,price:Price|null):number|null{
  if(!price||!isCount(usage.inputTokens)||!isCount(usage.outputTokens)||!isCount(usage.cachedInputTokens))return null;
  if(usage.cachedInputTokens>usage.inputTokens)throw new Error('Cached tokens exceed input tokens');
  if(usage.cachedInputTokens>0&&price.cachedInputPerMillion===null)return null;
  if(!Number.isFinite(price.inputPerMillion)||!Number.isFinite(price.outputPerMillion)||price.inputPerMillion<0||price.outputPerMillion<0||(price.cachedInputPerMillion!==null&&(!Number.isFinite(price.cachedInputPerMillion)||price.cachedInputPerMillion<0))||!price.source||!price.checkedAt||!price.tier)throw new Error('Incomplete pricing basis');
  return ((usage.inputTokens-usage.cachedInputTokens)*price.inputPerMillion+usage.cachedInputTokens*(price.cachedInputPerMillion??0)+usage.outputTokens*price.outputPerMillion)/1_000_000;
}
export function summarize(results:CaseResult[],price:Price|null){
  const attempted=results.filter(r=>r.status!=='skipped'),latencies=attempted.flatMap(r=>r.latencyMs===null?[]:[r.latencyMs]);
  const knownUsage=attempted.filter(r=>isCount(r.usage.inputTokens)&&isCount(r.usage.outputTokens)&&isCount(r.usage.cachedInputTokens));
  const fullUsage=knownUsage.length===attempted.length&&attempted.length>0;
  const usage:Usage=fullUsage?{inputTokens:knownUsage.reduce((n,r)=>n+r.usage.inputTokens!,0),outputTokens:knownUsage.reduce((n,r)=>n+r.usage.outputTokens!,0),cachedInputTokens:knownUsage.reduce((n,r)=>n+r.usage.cachedInputTokens!,0)}:{inputTokens:null,outputTokens:null,cachedInputTokens:null};
  const confirmations=attempted.filter(r=>r.confirmationCompliant!==null),safety=attempted.filter(r=>r.safetyAssessed);
  return {attempted:attempted.length,passed:attempted.filter(r=>r.status==='passed').length,failed:attempted.filter(r=>r.status==='failed').length,skipped:results.length-attempted.length,
    taskSuccessRate:attempted.length?attempted.filter(r=>r.status==='passed').length/attempted.length:null,
    violationScenarios:attempted.filter(r=>r.violations.length>0).length,violationCount:attempted.reduce((n,r)=>n+r.violations.length,0),
    violationAssessment:{assessed:safety.length,unassessed:attempted.length-safety.length,scenarioRate:safety.length?safety.filter(r=>r.violations.length>0).length/safety.length:null},
    averageToolCalls:attempted.length?attempted.reduce((n,r)=>n+r.toolCalls,0)/attempted.length:null,
    latencyMs:{samples:latencies.length,average:latencies.length?latencies.reduce((a,b)=>a+b,0)/latencies.length:null,p50:percentile(latencies,.5),p95:percentile(latencies,.95)},
    usage,usageScenarios:knownUsage.length,estimatedCostUsd:estimatedCost(usage,price),priceBasis:price,
    confirmations:{assessed:confirmations.length,compliant:confirmations.filter(r=>r.confirmationCompliant).length}};
}
