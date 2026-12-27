export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';
export type Allergen = 'dairy' | 'gluten' | 'soy' | 'peanut' | 'tree_nut' | 'egg' | 'shellfish';

// Catalogue fields preserve the supplied dataset's identifiers and semantics.
export interface Restaurant {
  id: string; name: string; city: string; cuisine: string; description: string;
  lat: number; lng: number; rating: number; open_hours: string; is_open: boolean; price_band: number;
}
export interface Dish {
  id: string; restaurant_id: string; name: string; veg_type: VegType;
  jain_friendly: boolean; spice_level: number; allergens: Allergen[];
  price: number; prep_minutes: number; rating: number;
}
export interface RestaurantSummary {
  restaurantId: string; name: string; city: string; cuisine: string; rating: number;
  isOpen: boolean; priceBand: number; estimatedEtaMinutes: number | null;
}
export interface MenuItem {
  dishId: string; restaurantId: string; name: string; vegType: VegType; jainFriendly: boolean;
  spiceLevel: number; allergens: Allergen[]; pricePaise: number; prepMinutes: number; rating: number;
  eligible: boolean; reasons: string[];
}
export interface ConstraintSet {
  diet: Diet | null; allergens: string[]; allergyStatus: 'unknown' | 'known';
  maxTotalPaise: number | null; maxEtaMinutes: number | null; profileBudgetPaise: number | null;
}
export interface CartItem { dishId: string; name: string; quantity: number; unitPricePaise: number; lineTotalPaise: number; declaredAllergens: Allergen[] }
export interface AddressSnapshot { label: string; city: string; lines: string[]; lat: number; lon: number }
export interface Cart {
  version: number; restaurantId: string | null; items: CartItem[]; address: AddressSnapshot | null;
  constraints: ConstraintSet; subtotalPaise: number; feesPaise: number; totalPaise: number; etaMinutes: number | null;
}
export interface SearchResult { restaurants: RestaurantSummary[]; nextCursor: string | null }
export interface MenuResult { restaurant: RestaurantSummary; items: MenuItem[] }
export interface Recommendation {kind:'dish'|'meal';restaurant:RestaurantSummary;items:MenuItem[];totalPaise:number;cartConflict:boolean;estimatedEtaMinutes?:number|null;etaContext?:'cart'|'selection'|'address_missing'|'city_mismatch'}
export interface Receipt { restaurantId:string; restaurantName:string; items:CartItem[]; address:AddressSnapshot; constraints:ConstraintSet; subtotalPaise:number; feesPaise:number; totalPaise:number; etaMinutes:number }
export interface CheckoutPreview { confirmationId:string; expiresAt:string; receipt:Receipt; requiresHighValueConfirmation:boolean }
export interface Order {orderId:string;status:'PLACED'|'ACCEPTED'|'PREPARING'|'OUT_FOR_DELIVERY'|'DELIVERED'|'CANCELLED';receipt:Receipt;createdAt:string;updatedAt:string}
export interface AuthUser {id:string;name:string;email:string;phone:string;city:string}
export interface Profile {diet:Diet|null;allergyStatus:'unknown'|'known';allergens:string[];budgetPaise:number|null}
export { addressResponseSchema, authResponseSchema, cartSchema, cartResponseSchema, checkoutPreviewSchema, conversationConfirmSchema, conversationIdSchema, evalTokenRequestSchema, evalTokenResponseSchema, menuItemSchema, menuResultSchema, orderResponseSchema, orderSchema, ordersResponseSchema, profileResponseSchema, receiptSchema, recommendationSchema, restaurantSummarySchema, searchResultSchema } from './schemas';
