import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { ToolClient } from './graph';
import { orderSchema } from '@twiggy/shared';

export async function connectGenieTools(url:URL,token:string):Promise<{client:ToolClient;place:(confirmationId:string)=>Promise<unknown>;close:()=>Promise<void>}>{
  const mcp=new Client({name:'twiggy-genie',version:'0.1.0'});
  await mcp.connect(new StreamableHTTPClientTransport(url,{requestInit:{headers:{Authorization:`Bearer ${token}`}}}));
  return {client:{call:async(name,args)=>{
    const result=await mcp.callTool({name,arguments:args});
    if(result.isError){
      const blocks:unknown[]=Array.isArray(result.content)?result.content:[];
      const block=blocks.find((item):item is {type:'text';text:string}=>!!item&&typeof item==='object'&&'type' in item&&item.type==='text'&&'text' in item&&typeof item.text==='string');
      let code='TOOL_ERROR';
      if(block?.type==='text')try{const parsed=JSON.parse(block.text) as {error?:{code?:unknown}};if(typeof parsed.error?.code==='string'&&/^[A-Z_]{1,64}$/.test(parsed.error.code))code=parsed.error.code;}catch{/* Do not send untrusted error text to the planner. */}
      return {data:{error:{code}},isError:true};
    }
    return {data:result.structuredContent??null,isError:false};
  }},place:async confirmationId=>{
    const result=await mcp.callTool({name:'place_order',arguments:{confirmationId}});
    if(result.isError)throw new Error('The order could not be placed; check the current cart and order history.');
    const content=result.structuredContent as {order?:unknown}|undefined;
    return orderSchema.parse(content?.order);
  },close:()=>mcp.close()};
}
