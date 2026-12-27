export function estimateEta(input:{restaurant:{lat:number;lon:number};address:{lat:number;lon:number};prepMinutes:number[];roadFactor?:number;speedKmh?:number}):number {
  const {restaurant,address,prepMinutes}=input, roadFactor=input.roadFactor??1.4, speed=input.speedKmh??20;
  const validPoint=(p:{lat:number;lon:number})=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
  if (!validPoint(restaurant)||!validPoint(address)||!prepMinutes.length||prepMinutes.some(n=>!Number.isSafeInteger(n)||n<0)||!Number.isFinite(roadFactor)||roadFactor<=0||!Number.isFinite(speed)||speed<=0) throw new Error('Invalid ETA input');
  const radians=(n:number)=>n*Math.PI/180;
  const lat1=radians(restaurant.lat), lat2=radians(address.lat), deltaLat=lat2-lat1, deltaLon=radians(address.lon-restaurant.lon);
  const a=Math.sin(deltaLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(deltaLon/2)**2;
  const distanceKm=6371*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,a))));
  return Math.max(...prepMinutes)+Math.ceil(distanceKm*roadFactor/speed*60);
}
