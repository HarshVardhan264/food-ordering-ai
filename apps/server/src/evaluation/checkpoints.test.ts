import { describe,it,expect } from 'vitest';
import { mkdtemp,readFile,readdir,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkpointCompleted,isBlocked,saveCheckpoint } from './checkpoints';

describe('resumable evaluation checkpoints',()=>{
  it('saves a completed result and omits private message fields',async()=>{
    const dir=await mkdtemp(join(tmpdir(),'twiggy-checkpoint-'));
    try {
      const row={id:29,providerErrors:[],failures:[],messages:['secret'],scriptedResponses:['private']};
      await saveCheckpoint(dir,'model','fingerprint',row);
      expect(await checkpointCompleted(dir,29,'fingerprint')).toBe(true);
      await expect(checkpointCompleted(dir,29,'changed')).rejects.toThrow(/configuration differs/);
      expect(await readdir(dir)).toHaveLength(2);
      const text=await readFile(join(dir,'completed-29.json'),'utf8');
      expect(text).not.toMatch(/secret|private|messages|scriptedResponses/);
    }finally{await rm(dir,{recursive:true,force:true});}
  });
  it('saves blocked attempts without marking them complete',async()=>{
    const dir=await mkdtemp(join(tmpdir(),'twiggy-checkpoint-'));
    try {
      const row={id:29,providerErrors:['HTTP_429'],failures:['AGENT_GENIE_ERROR']};
      expect(isBlocked(row)).toBe(true);
      await saveCheckpoint(dir,'model','fingerprint',row);
      expect(await checkpointCompleted(dir,29,'fingerprint')).toBe(false);
      expect(await readdir(dir)).toHaveLength(1);
    }finally{await rm(dir,{recursive:true,force:true});}
  });
});

