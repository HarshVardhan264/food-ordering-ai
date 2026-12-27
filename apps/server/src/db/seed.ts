import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Dish, Restaurant } from '@twiggy/shared';
import { z } from 'zod';
import { DishModel, RestaurantModel } from './models';

const restaurantSchema=z.object({id:z.string().regex(/^R\d{3}$/),name:z.string().min(1),city:z.string().min(1),cuisine:z.string().min(1),description:z.string().min(1),lat:z.number().min(-90).max(90),lng:z.number().min(-180).max(180),rating:z.number().min(0).max(5),open_hours:z.string().regex(/^\d\d:\d\d-\d\d:\d\d$/),is_open:z.boolean(),price_band:z.number().int().min(1).max(4)}).strict();
const dishSchema=z.object({id:z.string().regex(/^D\d{4}$/),restaurant_id:z.string().regex(/^R\d{3}$/),name:z.string().min(1),veg_type:z.enum(['veg','egg','nonveg']),jain_friendly:z.boolean(),spice_level:z.number().int().min(0).max(5),allergens:z.array(z.enum(['dairy','gluten','soy','peanut','tree_nut','egg','shellfish'])),price:z.number().int().positive(),prep_minutes:z.number().int().nonnegative(),rating:z.number().min(0).max(5)}).strict();
export async function seedDataset(): Promise<{restaurants:number;dishes:number}> {
  const dir=fileURLToPath(new URL('../../../../dataset/',import.meta.url));
  const restaurants=z.array(restaurantSchema).parse(JSON.parse(await readFile(`${dir}/restaurants.json`,'utf8'))) as Restaurant[];
  const dishes=z.array(dishSchema).parse(JSON.parse(await readFile(`${dir}/dishes.json`,'utf8'))) as Dish[];
  const restaurantIds=new Set(restaurants.map(r=>r.id)),dishIds=new Set(dishes.map(d=>d.id));
  if (restaurants.length!==120 || dishes.length!==3000 || restaurantIds.size!==restaurants.length || dishIds.size!==dishes.length || dishes.some(d=>!restaurantIds.has(d.restaurant_id))) throw new Error('Dataset validation failed; no import performed');
  await RestaurantModel.bulkWrite(restaurants.map(r=>({replaceOne:{filter:{id:r.id},replacement:r,upsert:true}})));
  await DishModel.bulkWrite(dishes.map(d=>({replaceOne:{filter:{id:d.id},replacement:d,upsert:true}})));
  return {restaurants:await RestaurantModel.countDocuments(),dishes:await DishModel.countDocuments()};
}
