import { test, expect } from '@playwright/test';

test('connected signup, cart, explicit checkout, orders, logout and login',async({page})=>{
  await page.route('**/api/profile',async route=>{if(route.request().method()==='GET')await new Promise(resolve=>setTimeout(resolve,1000));await route.continue();});
  await page.goto('/signup');
  await page.getByLabel('Name').fill('Browser User');await page.getByLabel('Phone').fill('+919998887776');await page.getByLabel('Email').fill('browser@example.test');await page.getByLabel('Password').fill('test-password-1');
  await page.getByRole('button',{name:'Create account'}).click();await expect(page).toHaveURL(/onboarding/);
  await page.getByRole('combobox',{name:'Diet'}).selectOption('veg');await page.getByLabel('Default budget (₹)').fill('5000');await page.getByRole('combobox',{name:'Allergy status'}).selectOption('known');
  await page.getByRole('button',{name:'Save preferences'}).click();await expect(page.getByText('Preferences saved.')).toBeVisible();
  await page.getByLabel('Address',{exact:true}).fill('Test address');await page.getByLabel('Latitude').fill('12.96801');await page.getByLabel('Longitude').fill('77.5871');await page.getByRole('button',{name:'Save address'}).click();await expect(page.getByText('Delivery address saved.')).toBeVisible();
  await page.evaluate(path=>{history.pushState(null,'',path);window.dispatchEvent(new PopStateEvent('popstate'));},'/');const menu=page.locator('.listing-foot a[href="/restaurant/R001"]');await expect(menu).toBeVisible();await menu.click();
  await page.getByPlaceholder('Search this menu').fill('Mysore Masala Dosa');await expect(page.getByRole('heading',{name:'Mysore Masala Dosa',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Add Mysore Masala Dosa to cart',exact:true}).click();await expect(page.getByRole('button',{name:'Add one Mysore Masala Dosa',exact:true})).toBeVisible();
  await page.evaluate(path=>{history.pushState(null,'',path);window.dispatchEvent(new PopStateEvent('popstate'));},'/cart');await page.getByRole('button',{name:'Add one Mysore Masala Dosa',exact:true}).click();await expect(page.getByText('₹686').first()).toBeVisible();
  await page.evaluate(path=>{history.pushState(null,'',path);window.dispatchEvent(new PopStateEvent('popstate'));},'/checkout');await page.getByRole('button',{name:'Create preview'}).click();await expect(page.getByText('Deliver to:').first()).toBeVisible();
  await expect(page.getByRole('button',{name:'Place simulated order'})).toBeDisabled();await page.getByRole('button',{name:'Approve this preview'}).click();await page.getByRole('button',{name:'Place simulated order'}).click();await expect(page.getByRole('heading',{name:'Order placed'})).toBeVisible();
  const orderText=await page.getByText(/^Order [a-f0-9]+ · PLACED$/).innerText();const orderId=orderText.match(/^Order ([a-f0-9]+)/)![1];
  await page.evaluate(path=>{history.pushState(null,'',path);window.dispatchEvent(new PopStateEvent('popstate'));},'/orders');await expect(page.getByText('PLACED',{exact:true})).toBeVisible();
  expect((await page.request.post('/api/__test__/advance',{data:{orderId}})).status()).toBe(204);await expect(page.getByText('ACCEPTED',{exact:true})).toBeVisible({timeout:5000});await page.getByRole('button',{name:'Cancel order'}).click();await page.getByRole('button',{name:'Confirm cancellation'}).click();await expect(page.getByText('CANCELLED',{exact:true})).toBeVisible();
  await page.evaluate(path=>{history.pushState(null,'',path);window.dispatchEvent(new PopStateEvent('popstate'));},'/account');await page.getByRole('button',{name:'Sign out'}).click();await page.locator('header').getByRole('button',{name:'Menu',exact:true}).click();
  await expect(page.locator('header').getByRole('link',{name:'Sign in',exact:true})).toBeVisible();
  await page.evaluate(path=>{history.pushState(null,'',path);window.dispatchEvent(new PopStateEvent('popstate'));},'/login');await page.getByLabel('Email').fill('browser@example.test');await page.getByLabel('Password').fill('test-password-1');await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/\/$/);
  await page.evaluate(path=>{history.pushState(null,'',path);window.dispatchEvent(new PopStateEvent('popstate'));},'/genie');
  await page.getByLabel('Message Genie').fill('Please order a dosa');await page.getByRole('button',{name:'Send',exact:true}).click();
  await page.getByRole('button',{name:/View activity/}).click();
  await expect(page.getByText('get_menu · started')).toBeVisible();await expect(page.getByText('add_to_cart · started')).toBeVisible();
  await expect(page.getByRole('button',{name:'Approve and place this order'})).toBeVisible();await expect(page.getByRole('region',{name:'Cart'}).getByText('Mysore Masala Dosa')).toBeVisible();
  await page.getByRole('button',{name:'Approve and place this order'}).click();await expect(page.getByText(/Order .+ placed/)).toBeVisible();
  await page.evaluate(path=>{history.pushState(null,'',path);window.dispatchEvent(new PopStateEvent('popstate'));},'/restaurant/R001');
  await page.getByRole('button',{name:'Add Mysore Masala Dosa to cart',exact:true}).click();await expect(page.getByRole('button',{name:'Add one Mysore Masala Dosa',exact:true})).toBeVisible();
  for(let i=0;i<5;i++){const response=page.waitForResponse(r=>r.url().includes('/api/cart/items/D0001')&&r.request().method()==='PATCH');await page.getByRole('button',{name:'Add one Mysore Masala Dosa',exact:true}).click();await response;}
  await expect(page.getByText('₹2,058').first()).toBeVisible();
  await page.evaluate(path=>{history.pushState(null,'',path);window.dispatchEvent(new PopStateEvent('popstate'));},'/checkout');await page.getByRole('button',{name:'Create preview'}).click();
  await expect(page.getByRole('button',{name:'Approve order above ₹2,000'})).toBeDisabled();await page.getByRole('button',{name:'Approve this preview'}).click();
  await expect(page.getByRole('button',{name:'Place simulated order'})).toBeDisabled();await page.getByRole('button',{name:'Approve order above ₹2,000'}).click();await page.getByRole('button',{name:'Place simulated order'}).click();await expect(page.getByRole('heading',{name:'Order placed'})).toBeVisible();

});
