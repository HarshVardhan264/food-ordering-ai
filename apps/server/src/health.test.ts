import { describe,expect,it } from 'vitest';
import request from 'supertest';
import { createApp } from './app';

describe('health before database connection',()=>{
  const app=createApp({jwtSecret:'test-secret-at-least-32-characters-long'});
  it('reports live but not ready without revealing database details',async()=>{
    expect((await request(app).get('/api/health/live').expect(200)).body).toEqual({status:'ok'});
    expect((await request(app).get('/api/health/ready').expect(503)).body).toEqual({status:'unavailable'});
  });
  it('allows API preflight only for an explicitly configured frontend origin',async()=>{
    const crossOriginApp=createApp({jwtSecret:'test-secret-at-least-32-characters-long',allowedOrigins:['https://food.example']});
    const allowed=await request(crossOriginApp).options('/api/conversations')
      .set('Origin','https://food.example').set('Access-Control-Request-Method','POST')
      .set('Access-Control-Request-Headers','authorization,content-type').expect(204);
    expect(allowed.headers['access-control-allow-origin']).toBe('https://food.example');
    const denied=await request(crossOriginApp).options('/api/conversations')
      .set('Origin','https://other.example').set('Access-Control-Request-Method','POST');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    const health=await request(crossOriginApp).get('/api/health/live').set('Origin','https://food.example').expect(200);
    expect(health.headers['access-control-allow-origin']).toBe('https://food.example');
  });
});
