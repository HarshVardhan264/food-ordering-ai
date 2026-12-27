import { mkdir,readFile,rename,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export type CheckpointRecord={id:number;providerErrors:string[];failures:string[]};
type Checkpoint={fingerprint:string;model:string;createdAt:string;record:CheckpointRecord;metadata?:unknown};
async function atomicWrite(path:string, data:unknown) {
  const tmp=path+'.'+randomUUID()+'.tmp';
  await writeFile(tmp,JSON.stringify(data,(key,value)=>key==='messages'||key==='scriptedResponses'?undefined:value,2),{flag:'wx'});
  await rename(tmp,path);
}
export async function checkpointCompleted(dir:string,id:number,fingerprint:string):Promise<boolean>{
  try {
    const data=JSON.parse(await readFile(join(dir,`completed-${id}.json`),'utf8')) as Checkpoint;
    if(data.fingerprint!==fingerprint)throw new Error('Checkpoint configuration differs; choose a new checkpoint directory.');
    return true;
  } catch(error) {
    if((error as NodeJS.ErrnoException).code==='ENOENT')return false;
    throw error;
  }
}
export function isBlocked(record:CheckpointRecord):boolean {
  return record.providerErrors.length>0||record.failures.some(f=>/^(?:SCENARIO_EXECUTION_ERROR|STATE_ASSESSMENT_UNAVAILABLE|STREAM_HTTP_|HTTP_5|AGENT_GENIE_ERROR)/.test(f));
}
export async function saveCheckpoint(dir:string,model:string,fingerprint:string,record:CheckpointRecord,metadata?:unknown) {
  await mkdir(dir,{recursive:true});
  const payload:Checkpoint={fingerprint,model,createdAt:new Date().toISOString(),record,metadata};
  await atomicWrite(join(dir,`attempt-${record.id}-${Date.now()}-${randomUUID()}.json`),payload);
  if(!isBlocked(record))await atomicWrite(join(dir,`completed-${record.id}.json`),payload);
}

