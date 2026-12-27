import { expect, test } from '@playwright/test';

test('an affirmative searches for the requested dish without changing the existing cart',async({page})=>{
  await page.goto('/signup');await page.getByLabel('Name').fill('Search Test');await page.getByLabel('Phone').fill('+919998887819');await page.getByLabel('Email').fill('pending-search@example.test');await page.getByLabel('Password').fill('test-password-1');
  await page.locator('form.auth-fields select').selectOption('Delhi');await page.getByRole('button',{name:'Create account'}).click();await expect(page).toHaveURL(/onboarding/);
  await page.getByRole('combobox',{name:'Diet'}).selectOption('veg');await page.getByRole('combobox',{name:'Allergy status'}).selectOption('known');await page.getByLabel('gluten',{exact:true}).check();await page.getByLabel('Default budget (₹)').fill('399.91');
  await page.getByRole('button',{name:'Save preferences'}).click();await expect(page.getByText('Preferences saved.')).toBeVisible();
  await page.getByLabel('Address',{exact:true}).fill('Synthetic address');await page.getByLabel('Latitude').fill('28.62248');await page.getByLabel('Longitude').fill('77.21457');await page.getByRole('button',{name:'Save address'}).click();await expect(page.getByText('Delivery address saved.')).toBeVisible();
  await page.evaluate(()=>{history.pushState(null,'','/genie');window.dispatchEvent(new PopStateEvent('popstate'));});
  const input=page.getByLabel('Message Genie'),send=page.getByRole('button',{name:'Send',exact:true}),cart=page.getByRole('region',{name:'Cart'});
  await input.fill('Spicy under ₹300');await send.click();
  const cards=page.getByLabel('Genie recommendations').first();const add=cards.getByRole('button',{name:'Add Chilli Paneer (D0053) to cart'}).first();await expect(add).toBeVisible({timeout:30000});await add.click();
  await expect(cart).toContainText('Chilli Paneer');await expect(cart.getByRole('heading',{name:'My cart (1)'})).toBeVisible();
  await input.fill('add jeera rice too my cart');await send.click();
  await expect(page.getByText(/Would you like to search for a different restaurant that offers jeera rice/)).toBeVisible();
  await input.fill('yeah sure');await send.click();
  const results=page.getByLabel('Genie recommendations').last();await expect(results).not.toHaveCount(0);await expect(results).toContainText('Jeera Rice',{timeout:30000});
  await expect(page.getByText(/existing cart remains unchanged/i).last()).toBeVisible();
  await expect(cart.getByRole('heading',{name:'My cart (1)'})).toBeVisible();await expect(cart).toContainText('Chilli Paneer');
  await expect(page.getByRole('button',{name:'Approve and place this order'})).toHaveCount(0);
  await results.getByRole('button',{name:/^Add Jeera Rice/}).first().click();
  await expect(results.getByRole('alert').first()).toContainText(/another restaurant/i);
  await expect(cart.getByRole('heading',{name:'My cart (1)'})).toBeVisible();await expect(cart).toContainText('Chilli Paneer');
});
