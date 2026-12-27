import { createApp } from './app';
import { mongoose } from './db/models';
import { seedDataset } from './db/seed';
import { advanceDueOrders, simulatorStepMs } from './orders/service';
import { attachRealtime } from './realtime/socket';
import { makeGeminiPlanner } from './agent/graph';
import { parseServerEnv } from './config';
import { startupDiagnostic, type StartupStage } from './startup-diagnostics';

let startupStage: StartupStage = 'configuration';
async function main() {
  const {uri,secret,port,host,seed,allowedHosts,allowedOrigins,gemini}=parseServerEnv(process.env);
  simulatorStepMs();
  startupStage='database connection';
  await mongoose.connect(uri);
  if(seed) {
    startupStage='dataset seed';
    const counts=await seedDataset();
    console.log(`Catalogue seed: ${counts.restaurants} restaurants, ${counts.dishes} dishes`);
  }
  startupStage='server initialization';
  const agent=gemini?{planner:makeGeminiPlanner(gemini),mcpUrl:()=>new URL(`http://127.0.0.1:${port}/mcp`)}:undefined;
  const server=createApp({jwtSecret:secret,allowedHosts,allowedOrigins,agent}).listen(port,host,()=>console.log(`Twiggy backend listening on ${host}:${port}`));
  const realtime=attachRealtime(server,{jwtSecret:secret,allowedOrigins});
  let scanning=false;
  const timer=setInterval(()=>{if(scanning)return;scanning=true;void advanceDueOrders().catch(()=>console.error('Simulator scan failed.')).finally(()=>{scanning=false;});},1000);
  const stop=()=>{clearInterval(timer);void realtime.close().then(()=>mongoose.disconnect()).then(()=>process.exit(0));};
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
}
main().catch((error:unknown)=>{console.error(startupDiagnostic(startupStage,error));process.exitCode=1;});

