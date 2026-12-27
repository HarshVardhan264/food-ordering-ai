import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, streamConversation } from './api';

afterEach(() => vi.unstubAllGlobals());
describe('typed REST client', () => {
  it('passes bearer authentication and a cart version to the approved preview route', async () => {
    const fetchMock=vi.fn().mockResolvedValue({ok:false,status:409,json:async()=>({error:{code:'CART_VERSION_CONFLICT',message:'Cart changed'}})});
    vi.stubGlobal('fetch',fetchMock);
    await expect(api.preview('sample-token',7)).rejects.toMatchObject({status:409,code:'CART_VERSION_CONFLICT'} satisfies Partial<ApiError>);
    const [path,options]=fetchMock.mock.calls[0];
    expect(path).toBe('/api/checkout/preview');
    expect(options.headers.Authorization).toBe('Bearer sample-token');
    expect(JSON.parse(options.body)).toEqual({cartVersion:7});
  });
  it('rejects a malformed success response instead of trusting it', async () => {
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({cart:{totalPaise:'free'}})}));
    await expect(api.getCart('sample-token')).rejects.toThrow();
  });
});

describe('chat event stream',()=>{
  it('decodes split UTF-8 text and CRLF frames before the stream ends',async()=>{
    let controller!:ReadableStreamDefaultController<Uint8Array>;
    const stream=new ReadableStream<Uint8Array>({start(value){controller=value;}});
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(stream)));
    const events=vi.fn();
    const turn=streamConversation('test','id','browse',events);
    const bytes=new TextEncoder().encode('event:delta\r\ndata: {"text":"₹250"}\r\n\r\n');
    for(const byte of bytes)controller.enqueue(Uint8Array.of(byte));
    await vi.waitFor(()=>expect(events).toHaveBeenCalledWith('delta',{text:'₹250'}));
    controller.enqueue(new TextEncoder().encode('event:done\ndata:{}\n\n'));
    await turn;
    expect(events).toHaveBeenLastCalledWith('done',{});
  });
  it('rejects an incomplete final frame without replaying the POST',async()=>{
    const body='event: tool_start\ndata: {"tool":"add_to_cart","status":"started"}\n\nevent: done\ndata: {';
    const fetchMock=vi.fn().mockResolvedValue(new Response(body));
    vi.stubGlobal('fetch',fetchMock);
    const events=vi.fn();
    await expect(streamConversation('test','id','add it',events)).rejects.toThrow(/before completion/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(events).toHaveBeenCalledTimes(1);
  });
});
