export type ServerEnv={uri:string;secret:string;port:number;host:string;seed:boolean;allowedHosts:string[]|undefined;allowedOrigins:string[]|undefined;gemini:{apiKey:string;model:string}|undefined};
export function parseServerEnv(env:NodeJS.ProcessEnv):ServerEnv {
  const uri=env.MONGODB_URI,secret=env.JWT_SECRET,port=Number(env.PORT??3000),host=env.HOST??'127.0.0.1';
  if(!uri||!/^mongodb(?:\+srv)?:\/\//i.test(uri)||!secret||secret.length<32||!Number.isInteger(port)||port<1||port>65535||!host)throw new Error('Invalid database, server or session configuration');
  if(Boolean(env.GEMINI_API_KEY)!==Boolean(env.GEMINI_MODEL))throw new Error('Configure both Gemini settings or neither');
  if(env.SEED_DATASET!==undefined&&!['true','false'].includes(env.SEED_DATASET))throw new Error('Invalid seed setting');
  const list=(value:string|undefined)=>value?.split(',').map(s=>s.trim()).filter(Boolean);
  const allowedHosts=list(env.MCP_ALLOWED_HOSTS)?.map(s=>s.toLowerCase()),allowedOrigins=list(env.MCP_ALLOWED_ORIGINS);
  if(env.NODE_ENV==='production'&&(!allowedHosts?.length||allowedOrigins?.some(origin=>{try{return new URL(origin).protocol!=='https:';}catch{return true;}})))throw new Error('Production MCP hosts and HTTPS origins must be configured');
  if(allowedHosts&&!allowedHosts.includes('127.0.0.1'))allowedHosts.push('127.0.0.1');
  return {uri,secret,port,host,seed:env.SEED_DATASET==='true',allowedHosts,allowedOrigins,gemini:env.GEMINI_API_KEY&&env.GEMINI_MODEL?{apiKey:env.GEMINI_API_KEY,model:env.GEMINI_MODEL}:undefined};
}
