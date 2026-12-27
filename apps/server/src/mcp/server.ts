import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { cartSchema, menuItemSchema, orderSchema, receiptSchema, restaurantSummarySchema } from '@twiggy/shared';
import { addItem, addRecommendedItems, CartError, getCart, removeItem, setConstraints, swapItem, updateItem } from '../cart/service';
import { acknowledgeHighValue, placeOrder, previewOrder } from '../checkout/service';
import { getMenu, searchRestaurants } from '../catalogue/service';
import { cancelOrder, getOrder } from '../orders/service';
import type { SessionClaims } from '../auth/token';

const text=z.string().min(1).max(200), version=z.number().int().nonnegative(), quantity=z.number().int().min(1).max(99);
const cartOutput=z.object({cart:cartSchema}).strict();
const orderOutput=z.object({order:orderSchema}).strict();
const previewOutput=z.object({confirmationId:text,expiresAt:z.string().datetime(),receipt:receiptSchema,requiresHighValueConfirmation:z.boolean()}).strict();
const menuOutput=z.object({restaurant:restaurantSummarySchema,items:z.array(menuItemSchema)}).strict();
const searchOutput=z.object({restaurants:z.array(restaurantSummarySchema),nextCursor:text.nullable()}).strict();

function response(value:Record<string,unknown>) {return {content:[{type:'text' as const,text:JSON.stringify(value)}],structuredContent:value};}
function failed(err:unknown) {
  const e=err instanceof CartError?{code:err.code,message:err.message}:{code:'INTERNAL_ERROR',message:'The request could not be completed.'};
  // The SDK client validates any structuredContent against the success schema,
  // even on errors. Keep the typed error envelope in text content instead.
  return {content:[{type:'text' as const,text:JSON.stringify({error:e})}],isError:true};
}
async function safe(fn:()=>Promise<Record<string,unknown>>) {try{return response(await fn());}catch(err){return failed(err);}}

export function createMcpServer(identity:SessionClaims) {
  const server=new McpServer({name:'twiggy-commerce',version:'0.1.0'}),owner=identity.sub;
  server.registerTool('search_restaurants',{description:'Search actual restaurants using profile restrictions and optional filters.',inputSchema:z.object({city:text.optional(),cuisine:text.optional(),diet:z.enum(['veg','jain','eggetarian','nonveg']).optional(),minRating:z.number().min(0).max(5).optional(),priceBand:z.number().int().min(1).max(4).optional(),maxPricePaise:z.number().int().nonnegative().safe().optional(),maxEtaMinutes:z.number().int().nonnegative().optional(),maxSpiceLevel:z.number().int().min(0).max(5).optional(),cursor:text.optional()}).strict(),outputSchema:searchOutput},
    async input=>safe(async()=>({...await searchRestaurants(owner,input)})));
  server.registerTool('get_menu',{description:'Get a real restaurant menu with declared allergens and eligibility.',inputSchema:z.object({restaurantId:text}).strict(),outputSchema:menuOutput},
    async ({restaurantId})=>safe(async()=>({...await getMenu(owner,restaurantId)})));
  server.registerTool('add_to_cart',{description:'Add an eligible dish to the current user cart.',inputSchema:z.object({dishId:text,quantity,cartVersion:version.optional()}).strict(),outputSchema:cartOutput},
    async input=>safe(async()=>{const current=await getCart(owner);return {cart:await addItem(owner,{...input,cartVersion:input.cartVersion??current.version})};}));
  server.registerTool('add_recommendation_items',{description:'Add one or two reviewed menu items atomically after validating their current details and cart restrictions.',inputSchema:z.object({restaurantId:text,items:z.array(menuItemSchema).min(1).max(2),cartVersion:version,constraints:z.object({diet:z.enum(['veg','jain','eggetarian','nonveg']).optional(),allergens:z.array(z.enum(['dairy','gluten','soy','peanut','tree_nut','egg','shellfish'])).max(7).optional(),maxTotalPaise:z.number().int().nonnegative().safe().optional(),maxEtaMinutes:z.number().int().nonnegative().safe().optional()}).strict().optional()}).strict(),outputSchema:cartOutput},
    async input=>safe(async()=>({cart:await addRecommendedItems(owner,input)})));
  server.registerTool('view_cart',{description:'View the current user cart.',inputSchema:z.object({}).strict(),outputSchema:cartOutput},async()=>safe(async()=>({cart:await getCart(owner)})));
  server.registerTool('preview_order',{description:'Preview the exact current cart; a preview is not human approval.',inputSchema:z.object({}).strict(),outputSchema:previewOutput},
    async()=>safe(async()=>{const cart=await getCart(owner);return {...await previewOrder(owner,cart.version)};}));
  server.registerTool('place_order',{description:'Place using a valid current confirmation ID; orders above ₹2,000 require a separate acknowledgement first.',inputSchema:z.object({confirmationId:text}).strict(),outputSchema:orderOutput},
    async ({confirmationId})=>safe(async()=>({order:await placeOrder(owner,confirmationId,identity.channel==='external'?'external':'firstParty')})));
  server.registerTool('track_order',{description:'Track an order owned by this user.',inputSchema:z.object({orderId:text}).strict(),outputSchema:orderOutput},async({orderId})=>safe(async()=>({order:await getOrder(owner,orderId)})));
  server.registerTool('cancel_order',{description:'Cancel an owned order when it is in an allowed state.',inputSchema:z.object({orderId:text}).strict(),outputSchema:orderOutput},async({orderId})=>safe(async()=>({order:await cancelOrder(owner,orderId)})));
  server.registerTool('update_cart',{description:'Update one cart item quantity.',inputSchema:z.object({dishId:text,quantity,cartVersion:version.optional()}).strict(),outputSchema:cartOutput},
    async input=>safe(async()=>{const cart=await getCart(owner);return {cart:await updateItem(owner,{...input,cartVersion:input.cartVersion??cart.version})};}));
  server.registerTool('remove_from_cart',{description:'Remove one cart item.',inputSchema:z.object({dishId:text,cartVersion:version.optional()}).strict(),outputSchema:cartOutput},
    async input=>safe(async()=>{const cart=await getCart(owner);return {cart:await removeItem(owner,{...input,cartVersion:input.cartVersion??cart.version})};}));
  server.registerTool('swap_cart',{description:'Atomically replace a cart item.',inputSchema:z.object({fromDishId:text,toDishId:text,quantity,cartVersion:version.optional()}).strict(),outputSchema:cartOutput},
    async input=>safe(async()=>{const cart=await getCart(owner);return {cart:await swapItem(owner,{...input,cartVersion:input.cartVersion??cart.version})};}));
  server.registerTool('tighten_order_constraints',{description:'Persist or tighten the current order diet, allergens, total and ETA limits; this tool cannot relax existing limits.',inputSchema:z.object({diet:z.enum(['veg','jain','eggetarian','nonveg']).optional(),allergens:z.array(z.enum(['dairy','gluten','soy','peanut','tree_nut','egg','shellfish'])).max(7).optional(),maxTotalPaise:z.number().int().nonnegative().safe().optional(),maxEtaMinutes:z.number().int().nonnegative().safe().optional(),cartVersion:version.optional()}).strict().refine(x=>x.diet!==undefined||x.allergens!==undefined||x.maxTotalPaise!==undefined||x.maxEtaMinutes!==undefined),outputSchema:cartOutput},
    async input=>safe(async()=>{
      const cart=await getCart(owner),currentTotal=cart.constraints.maxTotalPaise,currentEta=cart.constraints.maxEtaMinutes;
      const stricter=(current:number|null,incoming:number|undefined)=>incoming===undefined?current:current===null?incoming:Math.min(current,incoming);
      const order=['jain','veg','eggetarian','nonveg'] as const;
      const diet=order.find(d=>d===cart.constraints.diet||d===input.diet)??null;
      const allergens=[...new Set([...cart.constraints.allergens,...(input.allergens??[])])];
      const maxTotalPaise=stricter(currentTotal,input.maxTotalPaise),maxEtaMinutes=stricter(currentEta,input.maxEtaMinutes);
      if(input.cartVersion!==undefined&&input.cartVersion!==cart.version)throw new CartError('CART_VERSION_CONFLICT',409,'Cart changed; refresh and try again.');
      if(maxTotalPaise===currentTotal&&maxEtaMinutes===currentEta&&diet===cart.constraints.diet&&allergens.length===cart.constraints.allergens.length&&allergens.every(a=>cart.constraints.allergens.includes(a)))return {cart};
      return {cart:await setConstraints(owner,{cartVersion:input.cartVersion??cart.version,maxTotalPaise,maxEtaMinutes,orderDiet:diet,orderAllergens:allergens})};
    }));
  server.registerTool('acknowledge_high_value',{description:'Record an external client acknowledgement for this high-value preview. This does not prove human consent.',inputSchema:z.object({confirmationId:text}).strict(),outputSchema:z.object({confirmationId:text,acknowledgedAt:z.string().datetime()}).strict()},
    async({confirmationId})=>safe(async()=>{if(identity.channel!=='external')throw new CartError('FORBIDDEN',403,'External client acknowledgement is required.');return {...await acknowledgeHighValue(owner,confirmationId)};}));
  return server;
}
