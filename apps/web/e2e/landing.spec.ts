import { test, expect } from '@playwright/test';

test('a craving survives signup or login as a private, unsent draft', async ({ page }) => {
  let conversations = 0;
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().includes('/conversations')) conversations++;
  });
  const name = 'Landing Reviewer';
  const email = 'landing-review@example.test';
  const password = 'test-only-password-2026';
  const prompt = 'Something spicy, please';
  await page.goto('/');
  await page.getByLabel('Describe your craving').fill(prompt);
  await page.getByLabel('Describe your craving').press('Enter');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole('link',{name:'Create account'}).click();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Phone').fill('+919998887775');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button',{name:'Create account'}).click();
  await page.getByRole('link',{name:'Continue to Genie'}).click();
  await expect(page.getByLabel('Message Genie')).toHaveValue(prompt);
  await page.locator('header').getByRole('button',{name:'Menu',exact:true}).click();
  await page.locator('header a[href="/account"]').click();
  await page.getByRole('button',{name:'Sign out'}).click();
  await page.locator('header').getByRole('button',{name:'Menu',exact:true}).click();
  await expect(page.locator('header').getByRole('link',{name:'Sign in',exact:true})).toBeVisible();
  await page.locator('header a[aria-label="Twiggy home"]').click();
  await page.getByRole('button',{name:'Veg only'}).click();
  const input = page.getByLabel('Describe your craving');
  await expect(input).toBeFocused();
  const second = await input.inputValue();
  await page.getByRole('button',{name:'Ask Genie'}).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(/\/genie$/);
  await expect(page.getByLabel('Message Genie')).toHaveValue(second);
  await page.locator('header a[aria-label="Twiggy home"]').click();
  await page.getByLabel('Describe your craving').fill('Dosa for two');
  await page.getByRole('button',{name:'Ask Genie'}).click();
  await expect(page.getByLabel('Message Genie')).toHaveValue('Dosa for two');
  await expect(page.getByRole('link',{name:'Cart, 0 items'})).toBeVisible();
  expect(conversations).toBe(0);
});

test('reduced motion and manual examples work on a small screen', async ({ page }) => {
  await page.setViewportSize({width:320,height:640});
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/');
  await expect(page.getByRole('button',{name:'Ask Genie'})).toBeInViewport();
  await expect(page.getByRole('button',{name:'Pause example'})).toHaveCount(0);
  await page.getByRole('button',{name:/Cart preview example/}).click();
  await expect(page.getByText('1 × Noodles · ₹240')).toBeVisible();
  await expect(page.getByRole('link',{name:'Cart, 0 items'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
});
