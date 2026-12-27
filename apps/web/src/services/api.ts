import { addressResponseSchema, authResponseSchema, cartResponseSchema, checkoutPreviewSchema, conversationConfirmSchema, conversationIdSchema, menuItemSchema, menuResultSchema, orderResponseSchema, ordersResponseSchema, profileResponseSchema, searchResultSchema, type MenuItem, type Profile } from '@twiggy/shared';
import { apiOrigin } from './config';

// Tokens are passed by the caller,
// never written to URLs or storage by this module.
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly updated?:MenuItem) { super(message); this.name = 'ApiError'; }
}
async function request(path:string, token:string|null, init:RequestInit = {}):Promise<unknown> {
  const response = await fetch(apiOrigin + path, { ...init, headers: { 'Content-Type':'application/json', ...(token?{Authorization:`Bearer ${token}`}:{ }), ...init.headers } });
  const payload:unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const details = payload && typeof payload === 'object' && 'error' in payload ? (payload as {error?:{code?:string;message?:string;updated?:unknown}}).error : undefined;
    const updated=menuItemSchema.safeParse(details?.updated);
    throw new ApiError(response.status, details?.code ?? 'REQUEST_FAILED', details?.message ?? 'The request could not be completed.',updated.success?updated.data:undefined);
  }
  return payload;
}
export const api = {
  async logout(token:string) {await request('/api/auth/logout',token,{method:'POST'});},
  async login(input:{email:string;password:string}) {return authResponseSchema.parse(await request('/api/auth/login',null,{method:'POST',body:JSON.stringify(input)}));},
  async signup(input:{name:string;email:string;phone:string;password:string;city:string}) {return authResponseSchema.parse(await request('/api/auth/signup',null,{method:'POST',body:JSON.stringify(input)}));},
  async profile(token:string) {return profileResponseSchema.parse(await request('/api/profile',token)).profile;},
  async updateProfile(token:string,input:Partial<Profile>) {return profileResponseSchema.parse(await request('/api/profile',token,{method:'PATCH',body:JSON.stringify(input)})).profile;},
  async addAddress(token:string,input:{label:string;city:string;lines:string[];lat:number;lon:number;isDefault:boolean}) {return addressResponseSchema.parse(await request('/api/addresses',token,{method:'POST',body:JSON.stringify(input)})).address;},
  async searchRestaurants(token:string, city:string) {
    return searchResultSchema.parse(await request(`/api/restaurants?${new URLSearchParams({city})}`, token));
  },
  async getMenu(token:string, restaurantId:string) {
    return menuResultSchema.parse(await request(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`, token));
  },
  async getCart(token:string) { return cartResponseSchema.parse(await request('/api/cart', token)).cart; },
  async addToCart(token:string, input:{dishId:string;quantity:number;cartVersion:number}) {
    return cartResponseSchema.parse(await request('/api/cart/items',token,{method:'POST',body:JSON.stringify(input)})).cart;
  },
  async updateCartItem(token:string,dishId:string,input:{quantity:number;cartVersion:number}) {return cartResponseSchema.parse(await request(`/api/cart/items/${encodeURIComponent(dishId)}`,token,{method:'PATCH',body:JSON.stringify(input)})).cart;},
  async removeCartItem(token:string,dishId:string,cartVersion:number) {return cartResponseSchema.parse(await request(`/api/cart/items/${encodeURIComponent(dishId)}`,token,{method:'DELETE',body:JSON.stringify({cartVersion})})).cart;},
  async clearCart(token:string,cartVersion:number) {return cartResponseSchema.parse(await request('/api/cart/clear',token,{method:'POST',body:JSON.stringify({cartVersion})})).cart;},
  async preview(token:string, cartVersion:number) {
    return checkoutPreviewSchema.parse(await request('/api/checkout/preview',token,{method:'POST',body:JSON.stringify({cartVersion})}));
  },
  async approve(token:string,id:string,high:boolean) {return request(`/api/checkout/${encodeURIComponent(id)}/${high?'high-value-approve':'approve'}`,token,{method:'POST'});},
  async place(token:string,id:string) {return orderResponseSchema.parse(await request('/api/orders',token,{method:'POST',body:JSON.stringify({confirmationId:id})})).order;},
  async orders(token:string) {return ordersResponseSchema.parse(await request('/api/orders',token));},
  async order(token:string,id:string) {return orderResponseSchema.parse(await request(`/api/orders/${encodeURIComponent(id)}`,token)).order;},
  async cancel(token:string,id:string) {return orderResponseSchema.parse(await request(`/api/orders/${encodeURIComponent(id)}/cancel`,token,{method:'POST'})).order;},
  async createConversation(token:string) {return conversationIdSchema.parse(await request('/api/conversations',token,{method:'POST'}));},
  async addRecommendation(token:string,id:string,input:{optionSetId:string;optionIndex:number;itemIndex:number}) {return cartResponseSchema.parse(await request(`/api/conversations/${encodeURIComponent(id)}/recommendation-items`,token,{method:'POST',body:JSON.stringify(input)})).cart;},
  async confirmConversation(token:string,id:string,input:{confirmationId:string;stage:'normal'|'high'}) {return conversationConfirmSchema.parse(await request(`/api/conversations/${encodeURIComponent(id)}/confirm`,token,{method:'POST',body:JSON.stringify(input)}));},
};

export async function streamConversation(token:string,id:string,text:string,onEvent:(event:string,data:unknown)=>void,city?:string):Promise<void> {
  const response=await fetch(`${apiOrigin}/api/conversations/${encodeURIComponent(id)}/messages`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({text,...(city?{city}:{})})});
  if(!response.ok || !response.body)throw new ApiError(response.status,'GENIE_UNAVAILABLE','Genie is unavailable. Check the server configuration and try again.');
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let buffer='';
  try {
    while(true) {
      const {value,done}=await reader.read();
      buffer+=decoder.decode(value,{stream:!done});
      let boundary:RegExpExecArray|null;
      while((boundary=/\r?\n\r?\n/.exec(buffer))) {
        const lines=buffer.slice(0,boundary.index).split(/\r?\n/);
        buffer=buffer.slice(boundary.index+boundary[0].length);
        const event=lines.find(line=>line.startsWith('event:'))?.slice(6).trim();
        const data=lines.filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');
        if(!event||!data)continue;
        onEvent(event,JSON.parse(data));
        if(event==='done'||event==='error')return;
      }
      if(done)throw new Error('Conversation stream ended before completion.');
    }
  } finally { await reader.cancel().catch(()=>{}); reader.releaseLock(); }
}
