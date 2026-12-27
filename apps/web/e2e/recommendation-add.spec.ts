import { expect, test, type Page } from '@playwright/test';

async function setup(page:Page,email:string,phone:string,requestText='i want rice'){
  await page.goto('/signup');await page.getByLabel('Name').fill('Option Test');await page.getByLabel('Phone').fill(phone);await page.getByLabel('Email').fill(email);await page.getByLabel('Password').fill('test-password-1');
  await page.locator('form.auth-fields select').selectOption('Delhi');await page.getByRole('button',{name:'Create account'}).click();await expect(page).toHaveURL(/onboarding/);
  await page.getByRole('combobox',{name:'Diet'}).selectOption('veg');await page.getByRole('combobox',{name:'Allergy status'}).selectOption('known');await page.getByLabel('Default budget (₹)').fill('5000');await page.getByRole('button',{name:'Save preferences'}).click();await expect(page.getByText('Preferences saved.')).toBeVisible();
  await page.getByLabel('Address',{exact:true}).fill('Synthetic test address');await page.getByLabel('Latitude').fill('28.62248');await page.getByLabel('Longitude').fill('77.21457');await page.getByRole('button',{name:'Save address'}).click();await expect(page.getByText('Delivery address saved.')).toBeVisible();
  await page.evaluate(()=>{history.pushState(null,'','/genie');window.dispatchEvent(new PopStateEvent('popstate'));});
  await page.getByLabel('Message Genie').fill(requestText);await page.getByRole('button',{name:'Send',exact:true}).click();
  await expect(page.getByLabel('Genie recommendations').first().locator('.recommendation-card').first()).toBeVisible({timeout:30000});
}

test('card addition resists a double click and reports a restaurant conflict',async({page})=>{
  await setup(page,'card-add@example.test','+919998887811');
  const cards=page.getByLabel('Genie recommendations').first().locator('.recommendation-card');
  await expect(cards.first()).toContainText(/Estimated delivery \d+ min/);
  const first=cards.first().getByRole('button',{name:/^Add .*\(D\d{4}\) to cart$/}).first();
  const aria=(await first.getAttribute('aria-label'))!,dishId=aria.match(/D\d{4}/)![0],dishName=aria.replace(/^Add /,'').replace(/ \(D\d{4}\) to cart$/,'');
  let calls=0;await page.route('**/recommendation-items',async route=>{calls++;await new Promise(resolve=>setTimeout(resolve,500));await route.continue();});
  await first.evaluate((button:HTMLButtonElement)=>{button.click();button.click();});
  await expect(first).toHaveText('Adding…');
  const cart=page.getByRole('region',{name:'Cart'});await expect(cart).toContainText(dishName);await expect(cart.getByRole('heading',{name:'My cart (1)'})).toBeVisible();expect(calls).toBe(1);
  const links=await cards.locator('a').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href')));
  const firstHref=links.find(h=>h?.includes(dishId))!,firstRestaurant=firstHref.match(/\/restaurant\/([^?]+)/)![1];
  const other=cards.filter({has:page.locator(`a[href^="/restaurant/"]:not([href^="/restaurant/${firstRestaurant}?"])`)}).first();
  await expect(other).toBeVisible();await other.getByRole('button',{name:/^Add .*\(D\d{4}\) to cart$/}).first().click();
  await expect(other.getByRole('alert')).toContainText(/another restaurant/i);await expect(cart.getByRole('heading',{name:'My cart (1)'})).toBeVisible();await expect(cart).toContainText(dishName);
});

test('closed and changed dishes show the actual problem and leave the cart empty',async({page})=>{
  await setup(page,'card-changed@example.test','+919998887812');
  const card=page.getByLabel('Genie recommendations').first().locator('.recommendation-card').first();
  const item=card.locator('.recommendation-item').first(),href=(await item.locator('a').getAttribute('href'))!,restaurantId=href.match(/\/restaurant\/([^?]+)/)![1],dishId=new URL(href,'http://localhost').searchParams.get('dish')!;
  const button=card.getByRole('button',{name:new RegExp(`^Add .*\\(${dishId}\\) to cart$`)});
  expect((await page.request.post('/api/__test__/catalogue',{data:{restaurantId,isOpen:false}})).status()).toBe(204);
  await button.click();await expect(card.getByRole('alert')).toContainText(/closed/i);await expect(page.getByRole('region',{name:'Cart'})).toContainText('Your cart is empty');
  expect((await page.request.post('/api/__test__/catalogue',{data:{restaurantId,isOpen:true}})).status()).toBe(204);
  expect((await page.request.post('/api/__test__/catalogue',{data:{dishId,price:1}})).status()).toBe(204);
  await button.click();await expect(card.getByRole('alert')).toContainText(/changed/i);await expect(card.getByRole('alert')).toContainText('₹1');await expect(page.getByRole('region',{name:'Cart'})).toContainText('Your cart is empty');
  await card.getByRole('button',{name:'Refresh suggestions'}).click();
  await expect(page.getByLabel('Genie recommendations')).toHaveCount(2);await expect(page.getByLabel('Genie recommendations').last()).toContainText('₹1');
  await expect(page.getByRole('region',{name:'Cart'})).toContainText('Your cart is empty');
});

test('an allergy added after the card appeared prevents the addition',async({page})=>{
  await setup(page,'card-allergy@example.test','+919998887813','show me Bhel Puri');
  const card=page.getByLabel('Genie recommendations').first().locator('.recommendation-card').first();await expect(card).toContainText('peanut');
  await page.evaluate(()=>{history.pushState(null,'','/onboarding');window.dispatchEvent(new PopStateEvent('popstate'));});
  await page.getByLabel('peanut',{exact:true}).check();await page.getByRole('button',{name:'Save preferences'}).click();await expect(page.getByText('Preferences saved.')).toBeVisible();
  await page.evaluate(()=>{history.pushState(null,'','/genie');window.dispatchEvent(new PopStateEvent('popstate'));});
  await card.getByRole('button',{name:/^Add .*\(D\d{4}\) to cart$/}).first().click();await expect(card.getByRole('alert')).toContainText(/allergy/i);
  await expect(page.getByRole('region',{name:'Cart'})).toContainText('Your cart is empty');
});

test('the budget-is-200 discovery shows affordable Chinese options without adding a dish',async({page})=>{
  await setup(page,'card-budget@example.test','+919998887814','find chinese dish for me, my budget is 200');
  await expect(page.getByText(/Maximum for this order is ₹200/)).toBeVisible();
  const cards=page.getByLabel('Genie recommendations').first().locator('.recommendation-card');
  for(const value of await cards.locator('footer strong').allInnerTexts()){
    const amount=Number(value.match(/₹([\d,.]+)/)?.[1].replace(/,/g,''));expect(amount).toBeLessThanOrEqual(200);
  }
  await expect(page.getByRole('region',{name:'Cart'})).toContainText('Your cart is empty');
  await expect(page.getByText('What is the maximum total you want to spend?')).toHaveCount(0);
});
