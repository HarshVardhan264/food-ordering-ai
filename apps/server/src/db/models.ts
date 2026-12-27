import mongoose from 'mongoose';
const { Schema, model, models }=mongoose;

const addressSchema=new Schema({
  label:{type:String,required:true}, city:{type:String,required:true}, lines:{type:[String],default:[]},
  lat:{type:Number,required:true,min:-90,max:90}, lon:{type:Number,required:true,min:-180,max:180}, synthetic:{type:Boolean,default:false},
}, {_id:false});
const userSchema=new Schema({
  kind:{type:String,enum:['normal','eval'],required:true}, name:{type:String},
  emailNormalized:{type:String}, phoneNormalized:{type:String}, passwordHash:{type:String,select:false},
  city:{type:String,required:true}, diet:{type:String,enum:['veg','jain','eggetarian','nonveg'],default:null},
  allergyStatus:{type:String,enum:['unknown','known'],required:true,default:'unknown'}, allergens:{type:[String],default:[]},
  budgetPaise:{type:Number,default:null,min:0}, evalBudgetRupees:{type:Number,default:null}, profileVersion:{type:Number,required:true,default:0}, checkoutFence:{type:Number,required:true,default:0},
  address:{type:addressSchema,default:null},
},{timestamps:true,versionKey:false});
userSchema.index({emailNormalized:1},{unique:true,partialFilterExpression:{emailNormalized:{$type:'string'}}});
userSchema.index({phoneNormalized:1},{unique:true,partialFilterExpression:{phoneNormalized:{$type:'string'}}});
const savedAddressSchema=new Schema({
  ownerId:{type:Schema.Types.ObjectId,required:true,index:true},label:{type:String,required:true},city:{type:String,required:true},lines:{type:[String],default:[]},
  lat:{type:Number,required:true,min:-90,max:90},lon:{type:Number,required:true,min:-180,max:180},isDefault:{type:Boolean,required:true,default:false},synthetic:{type:Boolean,required:true,default:false},version:{type:Number,required:true,default:0},
},{timestamps:true,versionKey:false});
savedAddressSchema.index({ownerId:1,isDefault:1},{unique:true,partialFilterExpression:{isDefault:true}});

const restaurantSchema=new Schema({
  id:{type:String,required:true,unique:true}, name:{type:String,required:true}, city:{type:String,required:true,index:true},
  cuisine:{type:String,required:true}, description:{type:String,required:true}, lat:{type:Number,required:true}, lng:{type:Number,required:true},
  rating:{type:Number,required:true}, open_hours:{type:String,required:true}, is_open:{type:Boolean,required:true}, price_band:{type:Number,required:true},
},{versionKey:false});
restaurantSchema.index({city:1,is_open:1,cuisine:1,rating:-1});
const dishSchema=new Schema({
  id:{type:String,required:true,unique:true}, restaurant_id:{type:String,required:true,index:true}, name:{type:String,required:true},
  veg_type:{type:String,enum:['veg','egg','nonveg'],required:true}, jain_friendly:{type:Boolean,required:true}, spice_level:{type:Number,required:true},
  allergens:{type:[String],required:true}, price:{type:Number,required:true}, prep_minutes:{type:Number,required:true}, rating:{type:Number,required:true},
},{versionKey:false});
dishSchema.index({restaurant_id:1,veg_type:1,price:1});
const cartItemSchema=new Schema({dishId:{type:String,required:true},quantity:{type:Number,required:true,min:1,max:99}},{_id:false});
const budgetOverrideSchema=new Schema({ownerId:{type:String,required:true},cartVersion:{type:Number,required:true},maxTotalPaise:{type:Number,required:true},authorizedAt:{type:Number,required:true},expiresAt:{type:Number,required:true},revoked:{type:Boolean,required:true,default:false}},{_id:false});
const cartSchema=new Schema({
  ownerId:{type:Schema.Types.ObjectId,required:true,unique:true}, version:{type:Number,required:true,default:0},
  restaurantId:{type:String,default:null}, items:{type:[cartItemSchema],default:[]},
  hardMaxPaise:{type:Number,default:null}, hardMaxEtaMinutes:{type:Number,default:null},
  orderDiet:{type:String,enum:['veg','jain','eggetarian','nonveg'],default:null},orderAllergens:{type:[String],default:[]},
  override:{type:budgetOverrideSchema,default:null},
},{timestamps:true,versionKey:false});
const confirmationSchema=new Schema({
  ownerId:{type:Schema.Types.ObjectId,required:true,index:true},tokenDigest:{type:String,required:true,unique:true},cartVersion:{type:Number,required:true},
  profileVersion:{type:Number,required:true},receipt:{type:Schema.Types.Mixed,required:true},expiresAt:{type:Date,required:true},
  state:{type:String,enum:['pending','consumed','invalid'],required:true,default:'pending'},
  firstPartyApprovedAt:{type:Date,default:null},highValueApprovedAt:{type:Date,default:null},externalHighValueAcknowledgedAt:{type:Date,default:null},
},{timestamps:true,versionKey:false});
confirmationSchema.index({expiresAt:1},{expireAfterSeconds:86400});
const orderSchema=new Schema({
  ownerId:{type:Schema.Types.ObjectId,required:true,index:true},confirmationId:{type:Schema.Types.ObjectId,required:true,unique:true},
  receipt:{type:Schema.Types.Mixed,required:true,immutable:true},status:{type:String,enum:['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED'],required:true},
  version:{type:Number,required:true,default:0},nextTransitionAt:{type:Date,default:null},
},{timestamps:true,versionKey:false});
orderSchema.index({status:1,nextTransitionAt:1});
const orderEventSchema=new Schema({ownerId:{type:Schema.Types.ObjectId,required:true},orderId:{type:Schema.Types.ObjectId,required:true},sequence:{type:Number,required:true},from:{type:String,default:null},to:{type:String,required:true},at:{type:Date,required:true}},{versionKey:false});
orderEventSchema.index({orderId:1,sequence:1},{unique:true});
const feedbackSchema=new Schema({ownerId:{type:Schema.Types.ObjectId,required:true},orderId:{type:Schema.Types.ObjectId,required:true,unique:true},rating:{type:Number,required:true,min:1,max:5},comment:{type:String,maxlength:2000}},{timestamps:true,versionKey:false});
const conversationSchema=new Schema({
  ownerId:{type:Schema.Types.ObjectId,required:true,index:true},pendingDigest:{type:String,default:null,select:false},pendingStage:{type:String,enum:['none','normal','high'],default:'none'},
  pendingHigh:{type:Boolean,default:false},runId:{type:String,default:null,select:false},runUntil:{type:Date,default:null},stateVersion:{type:Number,required:true,default:0},
  recommendationSet:{type:Schema.Types.Mixed,default:null,select:false},
},{timestamps:true,versionKey:false});
const messageSchema=new Schema({ownerId:{type:Schema.Types.ObjectId,required:true},conversationId:{type:Schema.Types.ObjectId,required:true,index:true},role:{type:String,enum:['user','assistant'],required:true},content:{type:String,required:true,maxlength:8000},sequence:{type:Number,required:true}},{timestamps:true,versionKey:false});
messageSchema.index({conversationId:1,sequence:1},{unique:true});
const sessionSchema=new Schema({_id:{type:String,required:true},ownerId:{type:Schema.Types.ObjectId,required:true,index:true},expiresAt:{type:Date,required:true},revokedAt:{type:Date,default:null}},{timestamps:true,versionKey:false});
sessionSchema.index({expiresAt:1},{expireAfterSeconds:86400});

export const User = models.User || model('User',userSchema);
export const AddressModel = models.Address || model('Address',savedAddressSchema);
export const RestaurantModel = models.Restaurant || model('Restaurant',restaurantSchema);
export const DishModel = models.Dish || model('Dish',dishSchema);
export const CartModel = models.Cart || model('Cart',cartSchema);
export const ConfirmationModel = models.Confirmation || model('Confirmation',confirmationSchema);
export const OrderModel = models.Order || model('Order',orderSchema);
export const OrderEventModel = models.OrderEvent || model('OrderEvent',orderEventSchema);
export const FeedbackModel = models.Feedback || model('Feedback',feedbackSchema);
export const ConversationModel = models.Conversation || model('Conversation',conversationSchema);
export const MessageModel = models.Message || model('Message',messageSchema);
export const SessionModel = models.Session || model('Session',sessionSchema);
export { mongoose };
