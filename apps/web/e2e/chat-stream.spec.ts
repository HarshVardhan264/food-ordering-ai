import { test, expect } from '@playwright/test';

test('partial replies, activity and interrupted cart requests remain inspectable',async({page})=>{
  // Only the message stream is controlled. Auth, conversation creation and cart reads use the connected server.
  await page.goto('/signup');
  await page.getByLabel('Name').fill('Stream Test');await page.getByLabel('Phone').fill('+919998887831');
  await page.getByLabel('Email').fill('stream-ui@example.test');await page.getByLabel('Password').fill('test-password-1');
  await page.getByRole('button',{name:'Create account'}).click();await expect(page).toHaveURL(/onboarding/);
  await page.evaluate(()=>{history.pushState(null,'','/genie');window.dispatchEvent(new PopStateEvent('popstate'));});
  await page.evaluate(()=>{
    const original=window.fetch;
    Object.assign(window,{postCount:0});
    window.fetch=(...args)=>{
      if(!String(args[0]).endsWith('/messages'))return original(...args);
      Object.assign(window,{postCount:Reflect.get(window,'postCount')+1});
      const stream=new ReadableStream<Uint8Array>({start(controller){
        Object.assign(window,{feed:(event:string,data:unknown)=>controller.enqueue(new TextEncoder().encode('event: '+event+'\r\ndata: '+JSON.stringify(data)+'\r\n\r\n')),stopStream:()=>controller.close()});
      }});
      return Promise.resolve(new Response(stream,{headers:{'Content-Type':'text/event-stream'}}));
    };
  });
  const feed=(event:string,data:unknown)=>page.evaluate(([name,value])=>Reflect.get(window,'feed')(name,value),[event,data]);
  const send=async(text:string,count:number)=>{
    await page.getByLabel('Message Genie').fill(text);await page.getByRole('button',{name:'Send',exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>Reflect.get(window,'postCount'))).toBe(count);
  };
  await send('Show me dinner',1);
  await feed('tool_start',{tool:'search_restaurants',status:'started'});
  await feed('tool_result',{tool:'search_restaurants',status:'completed'});
  await feed('tool_start',{tool:'get_menu',status:'started'});
  await feed('tool_result',{tool:'get_menu',status:'error'});
  await feed('delta',{text:'**Dinner*'});
  await expect(page.locator('.reply-text').last()).toHaveText('Dinner');
  const activity=page.getByRole('button',{name:/Checking menus/});
  await expect(activity).toHaveAttribute('aria-expanded','true');
  await feed('delta',{text:'*\n\n1. Dal ₹120\n2. Rice'});
  await expect(page.locator('.reply-text li')).toHaveCount(2);
  await expect(activity).toHaveAttribute('aria-expanded','true');
  await feed('done',{});
  const view=page.getByRole('button',{name:/View activity.*1 error/});
  await expect(view).toHaveAttribute('aria-expanded','false');await view.click();
  await expect(page.getByText('get_menu · error',{exact:true})).toBeVisible();
  await page.setViewportSize({width:360,height:740});
  await send('Add that dish',2);
  await feed('tool_start',{tool:'add_to_cart',status:'started'});
  await feed('delta',{text:'Checking your cart'});
  await page.evaluate(()=>Reflect.get(window,'stopStream')());
  await expect(page.getByRole('alert')).toContainText('Connection interrupted');
  await expect(page.getByText('Checking your cart',{exact:true})).toBeVisible();
  await expect(page.getByText('add_to_cart · started',{exact:true})).toBeVisible();
  await expect(page.locator('.genie-preview')).toHaveCount(0);
  expect(await page.evaluate(()=>Reflect.get(window,'postCount'))).toBe(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(360);
  await send('Check my cart',3);
  await feed('error',{message:'Catalogue service unavailable.'});
  await expect(page.getByText('Catalogue service unavailable.')).toBeVisible();
  await expect(page.getByText('Connection interrupted.',{exact:false})).toBeVisible();
});
