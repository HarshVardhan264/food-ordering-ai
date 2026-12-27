import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { verifyToken } from '../auth/token';
import { SessionModel, User } from '../db/models';
import { subscribe } from './events';

export function attachRealtime(server:HttpServer,options:{jwtSecret:string;allowedOrigins?:string[]}){
  const allowed=options.allowedOrigins??[];
  const io=new Server(server,{cors:{origin:allowed},allowRequest:(req,done)=>{const origin=req.headers.origin;done(null,!origin||allowed.includes(origin));}});
  io.use((socket,next)=>{
    void (async()=>{
      try{
        const token=socket.handshake.auth?.token;if(typeof token!=='string')throw new Error('Missing token');
        const identity=verifyToken(token,options.jwtSecret),session=await SessionModel.findOne({_id:identity.sessionId,ownerId:identity.sub,revokedAt:null,expiresAt:{$gt:new Date()}});
        if(!(await User.exists({_id:identity.sub}))||!session)throw new Error('Unknown session');
        socket.data.ownerId=identity.sub;socket.data.sessionId=identity.sessionId;socket.data.expiresAt=Math.min(identity.expiresAt,session.expiresAt.getTime());next();
      }catch{next(new Error('Unauthenticated'));}
    })();
  });
  io.on('connection',socket=>{void socket.join(`user:${socket.data.ownerId}`);void socket.join(`session:${socket.data.sessionId}`);const timer=setTimeout(()=>socket.disconnect(true),Math.max(0,socket.data.expiresAt-Date.now()));socket.on('disconnect',()=>clearTimeout(timer));});
  const unsubscribe=subscribe(event=>{if(event.name==='session:revoked'){io.in(`session:${event.data.sessionId}`).disconnectSockets(true);return;}io.to(`user:${event.ownerId}`).emit(event.name,event.data);});
  return {io,close:async()=>{unsubscribe();await io.close();}};
}
