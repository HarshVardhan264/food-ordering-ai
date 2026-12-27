import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { mongoose } from '../../server/src/db/models';
import { seedDataset } from '../../server/src/db/seed';
import { createApp } from '../../server/src/app';
import { attachRealtime } from '../../server/src/realtime/socket';

process.env.MONGOMS_DOWNLOAD_DIR ??= fileURLToPath(new URL('../../../node_modules/.cache/mongodb-memory-server/',import.meta.url));
process.env.VITE_API_MODE='real';process.env.VITE_PROXY_TARGET='http://127.0.0.1:3199';
const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});await mongoose.connect(mongo.getUri());await seedDataset();
const secret='browser-test-secret-at-least-32-characters';
const app=createApp({jwtSecret:secret});
const backend=await new Promise<ReturnType<typeof app.listen>>(resolve=>{const server=app.listen(3199,'127.0.0.1',()=>resolve(server));});
const realtime=attachRealtime(backend,{jwtSecret:secret,allowedOrigins:['http://127.0.0.1:5199']});
const vite=await createServer({configFile:fileURLToPath(new URL('../vite.config.ts',import.meta.url)),server:{host:'127.0.0.1',port:5199,strictPort:true}});await vite.listen();
console.log(`Temporary local demo ready on ${(vite.httpServer!.address() as AddressInfo).port}`);
async function close(){await vite.close();await realtime.close();await mongoose.disconnect();await mongo.stop();}
process.on('SIGTERM',()=>void close().then(()=>process.exit(0)));process.on('SIGINT',()=>void close().then(()=>process.exit(0)));
