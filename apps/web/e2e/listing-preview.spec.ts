import { expect,test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
test('seeded Delhi category listing at desktop and mobile widths',async({page})=>{
 await page.goto('/signup');
 await page.getByLabel('Name').fill('Listing Test');
 await page.getByLabel('Phone').fill('+919998887709');
 await page.getByLabel('Email').fill('listing@example.test');
 await page.getByLabel('Password').fill('test-password-1');
 await page.locator('form.auth-fields select').selectOption('Delhi');
 await page.getByRole('button',{name:'Create account'}).click();
 await page.getByRole('combobox',{name:'Diet'}).selectOption('veg');
 await page.getByLabel('Default budget (₹)').fill('5000');
 await page.getByRole('combobox',{name:'Allergy status'}).selectOption('known');
 await page.getByRole('button',{name:'Save preferences'}).click();
 await expect(page.getByText('Preferences saved.')).toBeVisible();
 await page.evaluate(()=>{history.pushState(null,'','/');window.dispatchEvent(new PopStateEvent('popstate'));});
 const rice=page.getByRole('button',{name:'Rice',exact:true}); await rice.click();
 await expect(page.getByRole('heading',{name:'Rice in Delhi'})).toBeVisible();
 await expect(page.locator('.food-result').first()).toBeVisible();
 const dir=process.env.LISTING_SCREENSHOTS;
 if(dir) mkdirSync(dir,{recursive:true});
 for(const [label,width,height] of [['desktop',1440,1000],['mobile',390,844],['tablet',820,1000]] as const){
  await page.setViewportSize({width,height});
  await page.locator('#restaurants').evaluate(e=>window.scrollTo({top:window.scrollY+e.getBoundingClientRect().top-65,behavior:'instant'}));
  await page.evaluate(()=>document.fonts.ready); await page.waitForTimeout(450);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  if(dir) await page.screenshot({path:resolve(dir,label+'.png'),animations:'disabled'});
  const last=page.locator('.listing-card').last().locator('.listing-foot a');
  await last.evaluate(link=>link.scrollIntoView({block:'center',behavior:'instant'}));
  await expect(last).toBeInViewport({ratio:1});
  await last.click({trial:true});
  if(dir&&label==='mobile'){
    await page.locator('.listing-card').first().evaluate(card=>card.scrollIntoView({block:'center',behavior:'instant'}));
    await page.screenshot({path:resolve(dir,'mobile-card.png'),animations:'disabled'});
  }
 }
 await page.getByRole('button',{name:'Bowls & salads',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Bowls & salads in Delhi'})).toBeVisible();
 const bowls=await page.locator('.food-result strong').allTextContents();
 expect(bowls.length).toBeGreaterThan(0);
 for(const dish of bowls)expect(dish).toMatch(/bowl|salad|khichdi/i);
 await page.getByRole('button',{name:'Curries',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Curries in Delhi'})).toBeVisible();
 const curries=await page.locator('.food-result strong').allTextContents();
 expect(curries.length).toBeGreaterThan(0);
 for(const dish of curries)expect(dish).not.toMatch(/salad|biryani|dosa/i);
 await rice.click();
 await expect(page.getByRole('heading',{name:'Rice in Delhi'})).toBeVisible();
 await page.locator('.cuisines summary').click();
 await page.locator('.cuisines').getByRole('button',{name:'Chinese',exact:true}).click();
 const cuisines=await page.locator('.listing-meta > span:first-child').allTextContents();
 expect(cuisines.length).toBeGreaterThan(0);expect(cuisines.every(c=>c==='Chinese')).toBe(true);
 await page.getByRole('button',{name:/Filters/}).click();
 await page.getByLabel('Minimum rating').selectOption('4');
 await page.getByRole('button',{name:'Apply filters'}).click();
 const ratings=await page.locator('.listing-meta > span:last-child').allTextContents();
 expect(ratings.length).toBeGreaterThan(0);expect(ratings.every(r=>Number(r)>=4)).toBe(true);
 const card=page.locator('.listing-card').first();
 const more=card.locator('summary');if(await more.count())await more.click();
 const links=card.locator('.food-result');
 const destinations=await links.evaluateAll(nodes=>nodes.map(n=>(n as HTMLAnchorElement).getAttribute('href')));
 expect(new Set(destinations).size).toBe(destinations.length);
 const names=await links.locator('strong').allTextContents();
 expect(new Set(names).size).toBeLessThan(names.length);
 for(const link of await links.all()){
   const id=await link.locator('small').innerText();
   expect(await link.getAttribute('href')).toBe('/restaurant/R003?dish='+id);
 }
 const menu=card.getByRole('link',{name:/View menu at/});
 const url=await menu.getAttribute('href');await menu.click();await expect(page).toHaveURL(u=>u.pathname===url);
 await page.goBack();
 await expect(page.getByRole('heading',{name:'Rice in Delhi'})).toBeVisible();
 const target=page.locator('.listing-target').first();
 const destination=await target.getAttribute('href');
 await page.locator('.listing-card').first().click({position:{x:50,y:50}});
 await expect(page).toHaveURL(u=>u.pathname===destination);
});
