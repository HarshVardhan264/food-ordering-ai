import { z } from 'zod';
import type { Cart, CheckoutPreview, MenuItem, MenuResult, Order, Receipt, Recommendation, RestaurantSummary, SearchResult } from './index';

const text = z.string().min(1);
const paise = z.number().int().nonnegative().safe();
const minutes = z.number().int().nonnegative();
const diet = z.enum(['veg', 'jain', 'eggetarian', 'nonveg']);
const allergen = z.enum(['dairy', 'gluten', 'soy', 'peanut', 'tree_nut', 'egg', 'shellfish']);
export const restaurantSummarySchema: z.ZodType<RestaurantSummary> = z.object({
  restaurantId:text, name:text, city:text, cuisine:text, rating:z.number().min(0).max(5),
  isOpen:z.boolean(), priceBand:z.number().int().min(1).max(4), estimatedEtaMinutes:minutes.nullable(),
}).strict();
export const menuItemSchema: z.ZodType<MenuItem> = z.object({
  dishId:text, restaurantId:text, name:text, vegType:z.enum(['veg','egg','nonveg']), jainFriendly:z.boolean(),
  spiceLevel:z.number().int().min(0).max(5), allergens:z.array(allergen), pricePaise:paise, prepMinutes:minutes,
  rating:z.number().min(0).max(5), eligible:z.boolean(), reasons:z.array(text),
}).strict();
const cartItemsSchema = z.array(z.object({dishId:text,name:text,quantity:z.number().int().min(1).max(99),unitPricePaise:paise,lineTotalPaise:paise,declaredAllergens:z.array(allergen)}).strict());
const constraintsSchema = z.object({diet:diet.nullable(),allergens:z.array(text),allergyStatus:z.enum(['unknown','known']),maxTotalPaise:paise.nullable(),maxEtaMinutes:minutes.nullable(),profileBudgetPaise:paise.nullable()}).strict();
export const cartSchema: z.ZodType<Cart> = z.object({
  version:z.number().int().nonnegative(), restaurantId:text.nullable(),
  items:cartItemsSchema,
  address:z.object({label:text,city:text,lines:z.array(text),lat:z.number().min(-90).max(90),lon:z.number().min(-180).max(180)}).strict().nullable(),
  constraints:constraintsSchema,
  subtotalPaise:paise, feesPaise:paise, totalPaise:paise, etaMinutes:minutes.nullable(),
}).strict();
export const searchResultSchema: z.ZodType<SearchResult> = z.object({restaurants:z.array(restaurantSummarySchema),nextCursor:text.nullable()}).strict();
export const menuResultSchema: z.ZodType<MenuResult> = z.object({restaurant:restaurantSummarySchema,items:z.array(menuItemSchema)}).strict();
export const recommendationSchema: z.ZodType<Recommendation> = z.object({kind:z.enum(['dish','meal']),restaurant:restaurantSummarySchema,items:z.array(menuItemSchema).min(1).max(2),totalPaise:paise,cartConflict:z.boolean(),estimatedEtaMinutes:minutes.nullable().optional(),etaContext:z.enum(['cart','selection','address_missing','city_mismatch']).optional()}).strict();
export const cartResponseSchema = z.object({cart:cartSchema}).strict();
export const receiptSchema: z.ZodType<Receipt> = z.object({restaurantId:text,restaurantName:text,items:cartItemsSchema,
    address:z.object({label:text,city:text,lines:z.array(text),lat:z.number().min(-90).max(90),lon:z.number().min(-180).max(180)}).strict(),
    constraints:constraintsSchema,subtotalPaise:paise,feesPaise:paise,totalPaise:paise,etaMinutes:minutes}).strict();
export const checkoutPreviewSchema: z.ZodType<CheckoutPreview> = z.object({
  confirmationId:text, expiresAt:z.string().datetime(), receipt:receiptSchema,
  requiresHighValueConfirmation:z.boolean(),
}).strict();
export const orderSchema: z.ZodType<Order> = z.object({orderId:text,status:z.enum(['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED']),receipt:receiptSchema,createdAt:z.string().datetime(),updatedAt:z.string().datetime()}).strict();
export const authResponseSchema=z.object({user:z.object({id:text,name:text,email:text,phone:text,city:text}).strict(),accessToken:text}).strict();
export const profileResponseSchema=z.object({profile:z.object({diet:diet.nullable(),allergyStatus:z.enum(['unknown','known']),allergens:z.array(text),budgetPaise:paise.nullable()}).strict()}).strict();
export const conversationConfirmSchema=z.object({requiresHighValueApproval:z.boolean(),order:orderSchema.nullable()}).strict();
export const orderResponseSchema=z.object({order:orderSchema}).strict();
export const ordersResponseSchema=z.object({orders:z.array(orderSchema),nextCursor:text.nullable()}).strict();
export const conversationIdSchema=z.object({conversationId:text}).strict();
export const addressResponseSchema=z.object({address:z.object({id:text,label:text,city:text,lines:z.array(text),lat:z.number().min(-90).max(90),lon:z.number().min(-180).max(180),isDefault:z.boolean()}).strict()}).strict();
export const evalTokenRequestSchema = z.object({diet,allergens:z.array(text),city:text,budget:z.number().nonnegative()}).strict();
export const evalTokenResponseSchema = z.object({token:text}).strict();
