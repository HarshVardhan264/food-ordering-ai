import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
const dishes=JSON.parse(readFileSync(new URL('../src/data/dishes.json',import.meta.url),'utf8')) as {id:string;veg_type:string;allergens:string[]}[];

async function account(page:Page,city:string,email:string){
  await page.goto('/signup');
  await page.getByLabel('Name').fill('Discovery Test');
  await page.getByLabel('Phone').fill(city==='Delhi'?'+919998887701':'+919998887702');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('test-password-1');
  await page.locator('form.auth-fields select').selectOption(city);
  await page.getByRole('button',{name:'Create account'}).click();
  await expect(page).toHaveURL(/onboarding/);
  await page.getByRole('combobox',{name:'Diet'}).selectOption('veg');
  await page.getByLabel('Default budget (₹)').fill('5000');
  await page.getByRole('combobox',{name:'Allergy status'}).selectOption('known');
  if(city==='Delhi')await page.getByLabel('peanut',{exact:true}).check();
  await page.getByRole('button',{name:'Save preferences'}).click();
  await expect(page.getByText('Preferences saved.')).toBeVisible();
}
async function navigate(page:Page,path:string){
  await page.evaluate(p=>{history.pushState(null,'',p);window.dispatchEvent(new PopStateEvent('popstate'));},path);
}

test('Delhi connected discovery, category, filter clearing, and Genie failure and recovery',async({page})=>{
  await account(page,'Delhi','delhi-discovery@example.test');
  let fail=true;
  await page.route('**/api/restaurants?city=Delhi',async route=>{
    if(fail){await new Promise(resolve=>setTimeout(resolve,350));await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'CATALOGUE_UNAVAILABLE',message:'Unavailable'}})});}
    else await route.continue();
  });
  await navigate(page,'/');
  await expect(page.getByText('Loading restaurants…')).toBeAttached();
  await expect(page.getByText('Unable to load the catalogue.')).toBeVisible({timeout:20000});
  fail=false;await page.getByRole('button',{name:'Try again'}).click();
  await expect(page.getByRole('heading',{name:'Explore Delhi'})).toBeVisible();
  await expect(page.locator('.place-grid .place').first()).toBeVisible();
  const food=page.getByRole('region',{name:'Browse by food'});
  const category=food.getByRole('button',{name:'Rice',exact:true});await expect(category).toBeVisible({timeout:20000});
  await category.focus();await page.keyboard.press('Enter');
  const choice=food.locator('.food-result').first();await expect(choice).toBeVisible();
  const dishName=await choice.locator('strong').innerText();const href=await choice.getAttribute('href');
  const id=(await choice.innerText()).match(/D\d{4}/)?.[0];
  const original=dishes.find(d=>d.id===id);
  expect(original?.veg_type).toBe('veg');expect(original?.allergens).not.toContain('peanut');
  await choice.click();await expect(page).toHaveURL(url=>url.pathname+url.search===href);
  await expect(page.locator('.menu-line-selected')).toHaveAttribute('id','dish-'+id);
  await expect(page.getByRole('heading',{name:dishName,exact:true}).first()).toBeVisible();
  await navigate(page,'/');
  await page.getByRole('searchbox',{name:'Search restaurants'}).fill('definitely no restaurant matches');
  await expect(page.getByText(/No matching restaurants in Delhi/)).toBeVisible();
  await page.getByLabel('Change city',{exact:true}).selectOption('Mumbai');
  await expect(page.getByRole('heading',{name:'Explore Mumbai'})).toBeVisible();
  await page.locator('header').getByRole('button',{name:'Menu',exact:true}).click();
  await page.getByLabel('City',{exact:true}).selectOption('Delhi');
  await page.getByRole('searchbox',{name:'Search restaurants'}).fill('definitely no restaurant matches');
  await page.getByRole('button',{name:'Clear filters'}).click();
  await expect(page.getByRole('searchbox',{name:'Search restaurants'})).toHaveValue('');
  await expect(page.locator('.place-grid .place').first()).toBeVisible();

  await page.route('**/api/restaurants?city=Hyderabad',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({restaurants:[],nextCursor:null})}));
  await page.locator('header').getByRole('button',{name:'Menu',exact:true}).click();
  await page.getByLabel('City',{exact:true}).selectOption('Hyderabad');
  await navigate(page,'/genie');
  await expect(page.getByText(/No matching restaurants in Hyderabad/)).toBeVisible();
  await expect(page.getByText(/No restaurants are open/)).toHaveCount(0);
  await page.getByLabel('Change Genie city').selectOption('Delhi');
  await expect(page.getByLabel('Choose a restaurant')).toBeVisible();
  await expect(page.locator('.genie-dish').first()).toBeVisible();

  await page.route('**/api/restaurants?city=Chennai',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'CATALOGUE_UNAVAILABLE',message:'Unavailable'}})}));
  await page.locator('header').getByRole('button',{name:'Menu',exact:true}).click();
  await page.getByLabel('City',{exact:true}).selectOption('Chennai');
  await expect(page.getByText('Could not load restaurants.')).toBeVisible({timeout:20000});
  await page.unroute('**/api/restaurants?city=Chennai');
  await page.getByRole('button',{name:'Retry loading restaurants'}).click();
  await expect(page.getByLabel('Choose a restaurant')).toBeVisible();
});

test('Mumbai connected discovery and Genie menu at mobile size',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await account(page,'Mumbai','mumbai-discovery@example.test');
  await navigate(page,'/');
  await expect(page.getByRole('heading',{name:'Explore Mumbai'})).toBeVisible();
  await expect(page.locator('.place-grid .place').first()).toBeVisible();
  await expect(page.getByRole('region',{name:'Browse by food'}).locator('.food-categories button').first()).toBeVisible({timeout:20000});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await navigate(page,'/genie');
  await page.locator('.genie-tabs').getByRole('button',{name:'Menu',exact:true}).click();
  await expect(page.getByLabel('Choose a restaurant')).toBeVisible();
  await expect(page.locator('.genie-dish').first()).toBeVisible();
});
