import { beforeEach, describe, expect, it } from 'vitest';
import { catalogue } from './catalogue';
import { cartSchema, menuResultSchema, searchResultSchema } from '@twiggy/shared';

describe('Phase 2 local catalogue adapter', () => {
  beforeEach(async () => { await catalogue.clear(); });

  it('preserves the existing cart when adding from another restaurant', async () => {
    const restaurants = (await catalogue.restaurants('Bengaluru')).restaurants.filter(r => r.isOpen);
    const [firstMenu, secondMenu] = await Promise.all(restaurants.slice(0, 2).map(r => catalogue.menu(r.restaurantId)));
    const first=firstMenu.items, second=secondMenu.items;
    await catalogue.add({dishId:first[0].dishId,quantity:1});
    const before = await catalogue.cart();
    await expect(catalogue.add({dishId:second[0].dishId,quantity:1})).rejects.toThrow('another restaurant');
    expect(await catalogue.cart()).toEqual(before);
    expect(before.items[0].dishId).toBe(first[0].dishId);
  });

  it('rejects unavailable restaurants and invalid quantities', async () => {
    const restaurants = (await catalogue.restaurants('Bengaluru')).restaurants;
    const closed = restaurants.find(r => !r.isOpen);
    expect(closed).toBeDefined();
    const [dish] = (await catalogue.menu(closed!.restaurantId)).items;
    await expect(catalogue.add({dishId:dish.dishId,quantity:1})).rejects.toThrow('closed');
    const open = restaurants.find(r => r.isOpen)!;
    const [available] = (await catalogue.menu(open.restaurantId)).items;
    await catalogue.add({dishId:available.dishId,quantity:1});
    await expect(catalogue.setQuantity({dishId:available.dishId,quantity:100})).rejects.toThrow('quantity');
    await expect(catalogue.setQuantity({dishId:available.dishId,quantity:1.5})).rejects.toThrow('quantity');
    expect((await catalogue.cart()).items[0].quantity).toBe(1);
  });

  it('returns catalogue and cart DTOs matching the approved shared schemas', async () => {
    const result = await catalogue.restaurants('Bengaluru');
    expect(searchResultSchema.safeParse(result).success).toBe(true);
    const menu = await catalogue.menu(result.restaurants[0].restaurantId);
    expect(menuResultSchema.safeParse(menu).success).toBe(true);
    await catalogue.add({dishId:menu.items[0].dishId,quantity:1});
    expect(cartSchema.safeParse(await catalogue.cart()).success).toBe(true);
  });
});
