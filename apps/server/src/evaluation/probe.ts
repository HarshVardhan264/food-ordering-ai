import { mkdir,writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

async function main(){
  const key=process.env.GEMINI_API_KEY,model=process.env.GEMINI_MODEL;
  if(!key||!model||!/^[a-zA-Z0-9._-]{1,80}$/.test(model))throw new Error('Missing or invalid model configuration.');
  const start=Date.now();
  const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{
    method:'POST',headers:{'x-goog-api-key':key,'content-type':'application/json'},
    body:JSON.stringify({contents:[{role:'user',parts:[{text:'Reply OK.'}]}],generationConfig:{maxOutputTokens:16}}),
    signal:AbortSignal.timeout(30000)
  });
  const data=await response.json() as {usageMetadata?:{promptTokenCount?:number;candidatesTokenCount?:number;totalTokenCount?:number};candidates?:unknown[]};
  const retry=response.headers.get('retry-after');
  const retryAfterSeconds=retry&&/^\d{1,6}$/.test(retry)?Number(retry):null;
  const u=data.usageMetadata;
  const count=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0?n:null;
  const report={kind:'minimal_live_probe',createdAt:new Date().toISOString(),model,status:response.status,ok:response.ok&&!!data.candidates?.length,latencyMs:Date.now()-start,retryAfterSeconds,usage:u?{inputTokens:count(u.promptTokenCount),outputTokens:count(u.candidatesTokenCount),totalTokens:count(u.totalTokenCount)}:null};
  const directory=process.env.EVAL_OUTPUT_DIR||fileURLToPath(new URL('../../../../eval-results/',import.meta.url));
  await mkdir(directory,{recursive:true});
  const output=`${directory}/probe-${Date.now()}.json`;
  await writeFile(output,JSON.stringify(report,null,2),{flag:'wx'});
  process.stdout.write(JSON.stringify({...report,output})+'\n');
  if(!report.ok)process.exitCode=1;
}
main().catch(()=>{process.stderr.write('Gemini probe could not complete. No credentials were logged.\n');process.exitCode=1;});

