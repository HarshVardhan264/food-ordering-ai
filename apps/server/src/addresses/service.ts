import type { Types } from 'mongoose';
import { AddressModel, mongoose, User } from '../db/models';
import { CartError } from '../cart/service';

type AddressInput={label:string;city:string;lines:string[];lat:number;lon:number;isDefault?:boolean};
type SavedAddress=AddressInput & {_id:Types.ObjectId;ownerId:Types.ObjectId;isDefault:boolean;version:number};
function view(address:SavedAddress){
  return {
    id:String(address._id),
    label:address.label,
    city:address.city,
    lines:address.lines,
    lat:address.lat,
    lon:address.lon,
    isDefault:address.isDefault
  };
}
function snapshot(address:AddressInput){return {label:address.label,city:address.city,lines:address.lines,lat:address.lat,lon:address.lon,synthetic:false};}
export async function listAddresses(ownerId:string){const rows=await AddressModel.find({ownerId}).sort({isDefault:-1,createdAt:1}).lean<SavedAddress[]>();return rows.map(view);}
export async function createAddress(ownerId:string,input:AddressInput){
  let result:SavedAddress|undefined;
  await mongoose.connection.transaction(async session=>{
    const user=await User.findById(ownerId).session(session);if(!user)throw new CartError('UNAUTHENTICATED',401,'Authentication is required.');
    const makeDefault=input.isDefault??!user.address;
    if(makeDefault) await AddressModel.updateMany({ownerId,isDefault:true},{$set:{isDefault:false},$inc:{version:1}},{session});
    const [created]=await AddressModel.create([{...input,ownerId,isDefault:makeDefault,synthetic:false,version:0}],{session});
    if(makeDefault)await User.updateOne({_id:ownerId},{$set:{city:input.city,address:snapshot(input)},$inc:{profileVersion:1}},{session});
    result=created.toObject() as SavedAddress;
  });
  if(!result)throw new Error('Address creation failed');return view(result);
}
export async function updateAddress(ownerId:string,id:string,input:Partial<AddressInput>){
  if(!mongoose.isValidObjectId(id))throw new CartError('NOT_FOUND',404,'Address not found.');
  let result:SavedAddress|undefined;
  await mongoose.connection.transaction(async session=>{
    const current=await AddressModel.findOne({_id:id,ownerId}).session(session).lean<SavedAddress|null>();
    if(!current)throw new CartError('NOT_FOUND',404,'Address not found.');
    const desiredDefault=input.isDefault??current.isDefault;
    if(desiredDefault&&!current.isDefault)await AddressModel.updateMany({ownerId,isDefault:true},{$set:{isDefault:false},$inc:{version:1}},{session});
    const updated=await AddressModel.findOneAndUpdate({_id:id,ownerId,version:current.version},{$set:input,$inc:{version:1}},{returnDocument:'after',runValidators:true,session}).lean<SavedAddress|null>();
    if(!updated)throw new CartError('ADDRESS_VERSION_CONFLICT',409,'Address changed; refresh and try again.');
    if(desiredDefault)await User.updateOne({_id:ownerId},{$set:{city:updated.city,address:snapshot(updated)},$inc:{profileVersion:1}},{session});
    else if(current.isDefault)await User.updateOne({_id:ownerId},{$set:{address:null},$inc:{profileVersion:1}},{session});
    result=updated;
  });
  if(!result)throw new Error('Address update failed');return view(result);
}
export async function deleteAddress(ownerId:string,id:string){
  if(!mongoose.isValidObjectId(id))throw new CartError('NOT_FOUND',404,'Address not found.');
  await mongoose.connection.transaction(async session=>{
    const address=await AddressModel.findOneAndDelete({_id:id,ownerId},{session}).lean<SavedAddress|null>();
    if(!address)throw new CartError('NOT_FOUND',404,'Address not found.');
    if(address.isDefault)await User.updateOne({_id:ownerId},{$set:{address:null},$inc:{profileVersion:1}},{session});
  });
}
