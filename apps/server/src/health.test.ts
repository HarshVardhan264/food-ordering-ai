import { describe,expect,it } from 'vitest';
import request from 'supertest';
import { createApp } from './app';

describe('health before database connection',()=>{
  const app=createApp({jwtSecret:'test-secret-at-least-32-characters-long'});
  it('reports live but not ready without revealing database details',async()=>{
    expect((await request(app).get('/api/health/live').expect(200)).body).toEqual({status:'ok'});
    expect((await request(app).get('/api/health/ready').expect(503)).body).toEqual({status:'unavailable'});
  });
});
