import { EventEmitter } from 'node:events';

export type DomainEvent={ownerId:string;name:'cart:updated'|'order:placed'|'order:status_updated'|'order:cancelled'|'order:delivered'|'feedback:requested'|'session:revoked';data:Record<string,string|number>};
const bus=new EventEmitter();
export function publish(event:DomainEvent):void {try{bus.emit('domain',event);}catch{/* Persistence is authoritative; consumers recover by refetching. */}}
export function subscribe(listener:(event:DomainEvent)=>void):()=>void {bus.on('domain',listener);return ()=>{bus.off('domain',listener);};}
