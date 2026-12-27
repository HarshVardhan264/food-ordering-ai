import { describe,expect,it } from 'vitest';
import { parseServerEnv } from './config';
const valid={MONGODB_URI:'mongodb://127.0.0.1:27017/twiggy?replicaSet=rs0',JWT_SECRET:'x'.repeat(32)};
describe('server configuration',()=>{
  it('accepts paired Gemini configuration and never requires it for commerce',()=>{
    expect(parseServerEnv(valid).gemini).toBeUndefined();expect(parseServerEnv({...valid,GEMINI_API_KEY:'secret',GEMINI_MODEL:'example'}).gemini?.model).toBe('example');
    expect(()=>parseServerEnv({...valid,GEMINI_API_KEY:'secret'})).toThrow();
  });
  it('checks production host and HTTPS origin settings',()=>{
    expect(()=>parseServerEnv({...valid,NODE_ENV:'production'})).toThrow();
    expect(()=>parseServerEnv({...valid,NODE_ENV:'production',MCP_ALLOWED_HOSTS:'example.test',MCP_ALLOWED_ORIGINS:'http://example.test'})).toThrow();
    expect(parseServerEnv({...valid,NODE_ENV:'production',MCP_ALLOWED_HOSTS:'example.test',MCP_ALLOWED_ORIGINS:'https://example.test'}).allowedHosts).toContain('127.0.0.1');
  });
  it('rejects malformed config without including values in errors',()=>{
    expect(()=>parseServerEnv({...valid,MONGODB_URI:'private-value'})).toThrow('Invalid database, server or session configuration');
  });
});
