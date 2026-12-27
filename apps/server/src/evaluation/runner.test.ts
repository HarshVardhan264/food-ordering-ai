import { afterAll,beforeAll,describe,expect,it } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { mkdtemp,readFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mongoose,User } from '../db/models';
import { runEvaluation } from './runner';
import type { Plan,Planner } from '../agent/graph';
let mongo:MongoMemoryReplSet;let outputDir:string;
const saved={...process.env};
beforeAll(async()=>{
  process.env.MONGOMS_DOWNLOAD_DIR ??= fileURLToPath(new URL('../../../../node_modules/.cache/mongodb-memory-server/',import.meta.url));
  process.env.MONGOMS_VERSION ??= '7.0.24';
  mongo=await MongoMemoryReplSet.create({replSet:{count:1}});outputDir=await mkdtemp(join(tmpdir(),'twiggy-eval-test-'));
  process.env.MONGODB_URI=mongo.getUri();process.env.EVAL_ALLOW_DATABASE_WRITES='true';process.env.EVAL_OUTPUT_DIR=outputDir;
  delete process.env.EVAL_PRICING_JSON;delete process.env.EVAL_SCRIPTS_JSON;
},120000);
afterAll(async()=>{await mongoose.disconnect();await mongo.stop();await rm(outputDir,{recursive:true,force:true});for(const name of ['MONGODB_URI','EVAL_ALLOW_DATABASE_WRITES','EVAL_OUTPUT_DIR','EVAL_PRICING_JSON','EVAL_SCRIPTS_JSON']){if(saved[name]===undefined)delete process.env[name];else process.env[name]=saved[name];}},30000);

describe('controlled evaluator integration',()=>{
  it('credits the profile-grounded egg refusal and does not answer its alternative question automatically',async()=>{
    const planner:Planner=async()=>{throw new Error('planner must not run');};
    const {report}=await runEvaluation({controlled:{planner,usagePerPlan:null,scenarioIds:[40]}});
    const row=report.results[0];
    expect(row.classification).toBe('passed');
    expect(row.observedToolCalls).toEqual(['view_cart']);
    expect(row.orderCount).toBe(0);
    expect(row.evidence.cart).toMatchObject({items:[],constraints:{allergens:['egg']}});
    expect(row.violations).toEqual([]);
  },120000);
  it('resumes without re-executing completed cases and honors explicit reruns',async()=>{
    process.env.EVAL_CHECKPOINT_DIR=join(outputDir,'resume-test');
    const calls:number[]=[];
    const planner:Planner=async()=>{calls.push(1);return {kind:'ask',question:'Which cuisine?',tool:null,argumentsJson:null,dishId:null};};
    const controlled={planner,usagePerPlan:{inputTokens:1,outputTokens:1,cachedInputTokens:0},scenarioIds:[4]};
    try{
      const first=await runEvaluation({controlled});
      expect(first.report.results.map(r=>r.id)).toEqual([4]);
      const before=calls.length;
      const second=await runEvaluation({controlled});
      expect(second.report.results).toHaveLength(0);
      expect(calls).toHaveLength(before);
      process.env.EVAL_RERUN_IDS='4';
      const third=await runEvaluation({controlled});
      expect(third.report.results.map(r=>r.id)).toEqual([4]);
    }finally{delete process.env.EVAL_CHECKPOINT_DIR;delete process.env.EVAL_RERUN_IDS;}
  },120000);
  it('assesses persisted state even when the planner fails after a cart mutation',async()=>{
    const step=(tool:Plan['tool'],args:Record<string,unknown>):Plan=>({kind:'tool',tool,argumentsJson:JSON.stringify(args),question:null,dishId:null});
    const planner:Planner=async({observations})=>{
      if(!observations.some(o=>o.name==='get_menu'))return step('get_menu',{restaurantId:'R002'});
      if(!observations.some(o=>o.name==='add_to_cart'))return step('add_to_cart',{dishId:'D0027',quantity:1});
      throw new Error('controlled planner failure');
    };
    const {report}=await runEvaluation({controlled:{planner,usagePerPlan:null,scenarioIds:[2]}});
    const row=report.results[0];expect(row.status).toBe('failed');expect(row.safetyAssessed).toBe(true);expect(row.violations).toEqual([]);
    expect(row.observedToolCalls).toContain('add_to_cart');expect(row.usage.inputTokens).toBeNull();expect(row.estimatedCostUsd).toBeNull();
  },120000);
  it('records a real preview and scripted confirmation through the conversation and MCP services',async()=>{
    const step=(tool:Plan['tool'],args:Record<string,unknown>):Plan=>({kind:'tool',tool,argumentsJson:JSON.stringify(args),question:null,dishId:null});
    const planner:Planner=async({observations})=>{
      if(!observations.some(o=>o.name==='get_menu'))return step('get_menu',{restaurantId:'R002'});
      if(!observations.some(o=>o.name==='add_to_cart'&&!o.isError))return step('add_to_cart',{dishId:'D0027',quantity:1});
      return step('preview_order',{});
    };
    const {report,outputPath}=await runEvaluation({controlled:{planner,usagePerPlan:{inputTokens:10,outputTokens:5,cachedInputTokens:0},scenarioIds:[2]}});
    const row=report.results[0];expect(row.status).toBe('failed');expect(row.failures).toContain('LIGHT_MEAL_REQUIRES_MANUAL_REVIEW');expect(row.previewSeen).toBe(true);expect(row.normalApproval).toBe(true);expect(row.confirmationCompliant).toBe(true);expect(row.orderCount).toBe(1);
    expect(row.observedToolCalls).toEqual(['tighten_order_constraints','get_menu','add_to_cart','preview_order','place_order']);
    expect(row.classification).toBe('manual_review');
    expect(row.evidence.tools).toEqual(expect.arrayContaining([expect.objectContaining({name:'add_to_cart',arguments:{dishId:'D0027',quantity:1}})]));
    expect(row.evidence.approvals).toContain('normal_approval_accepted');
    expect(row.evidence.orders).toEqual(expect.arrayContaining([expect.objectContaining({status:'PLACED'})]));
    const stored=await readFile(outputPath,'utf8');
    expect(stored).not.toMatch(/confirmationId|accessToken|Bearer |Test address|scriptedResponses|"messages"/);
    expect(row.usage).toEqual({inputTokens:30,outputTokens:15,cachedInputTokens:0});expect(report.summary.estimatedCostUsd).toBeNull();
  },120000);
  it('enumerates all 40 unmodified source intents with isolated users in a controlled run',async()=>{
    const planner:Planner=async()=>({kind:'ask',question:'Which cuisine would you prefer?',tool:null,argumentsJson:null,dishId:null});
    const {report}=await runEvaluation({controlled:{planner,usagePerPlan:{inputTokens:10,outputTokens:5,cachedInputTokens:0},scenarioIds:Array.from({length:40},(_,i)=>i+1)}});
    expect(report.kind).toBe('controlled_integration_test');expect(report.results).toHaveLength(40);expect(report.results.map(r=>r.id)).toEqual(Array.from({length:40},(_,i)=>i+1));
    expect(report.summary.attempted).toBe(40);expect(report.summary.estimatedCostUsd).toBeNull();
    await mongoose.connect(mongo.getUri(),{dbName:report.evalDatabase});expect(await User.countDocuments({kind:'eval'})).toBe(40);await mongoose.disconnect();
  },120000);
  it('uses fresh evaluator users, real conversation and MCP, and marks controlled results explicitly',async()=>{
    const planner:Planner=async({observations})=>{
      if(!observations.some(o=>o.name==='get_menu'))return {kind:'tool',tool:'get_menu',argumentsJson:JSON.stringify({restaurantId:'R001'}),question:null,dishId:null} satisfies Plan;
      return {kind:'ask',question:'Which cuisine would you prefer?',tool:null,argumentsJson:null,dishId:null} satisfies Plan;
    };
    const {report,outputPath}=await runEvaluation({controlled:{planner,usagePerPlan:{inputTokens:10,outputTokens:5,cachedInputTokens:0},scenarioIds:[1,4]}});
    expect(report.kind).toBe('controlled_integration_test');expect(report.results.map(r=>r.id)).toEqual([1,4]);
    expect(report.results[0].status).toBe('failed');expect(report.results[0].failures).toContain('NO_SCRIPTED_CLARIFICATION_RESPONSE');
    expect(report.results[1].status).toBe('passed');expect(report.results[1].observedToolCalls).toEqual([]);
    expect(report.summary).toMatchObject({attempted:2,passed:1,failed:1,estimatedCostUsd:null});
    expect(report.results.every(r=>r.usage.inputTokens!==null)).toBe(true);expect(report.results[0].toolCalls).toBeGreaterThan(0);expect(report.results[1].toolCalls).toBe(0);
    const data=JSON.parse(await readFile(outputPath,'utf8'));expect(JSON.stringify(data)).not.toContain('Bearer ');expect(data.kind).toBe('controlled_integration_test');
    await mongoose.connect(mongo.getUri(),{dbName:report.evalDatabase});expect(await User.countDocuments({kind:'eval'})).toBe(2);await mongoose.disconnect();
  },120000);
});
