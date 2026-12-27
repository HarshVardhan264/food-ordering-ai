import jwt from 'jsonwebtoken';

export type SessionClaims = {sub:string; channel:'firstParty'|'external'|'agent';sessionId:string;expiresAt:number};
export function issueToken(userId:string, channel:SessionClaims['channel'], secret:string,sessionId:string):string {
  if (secret.length<32) throw new Error('JWT_SECRET must contain at least 32 characters');
  return jwt.sign({channel},secret,{subject:userId,jwtid:sessionId,expiresIn:'1h',issuer:'twiggy',audience:'twiggy-api',algorithm:'HS256'});
}
export function verifyToken(token:string,secret:string):SessionClaims {
  const decoded=jwt.verify(token,secret,{issuer:'twiggy',audience:'twiggy-api',algorithms:['HS256']});
  if (typeof decoded==='string' || typeof decoded.sub!=='string' || typeof decoded.jti!=='string' || typeof decoded.exp!=='number' || !['firstParty','external','agent'].includes(String(decoded.channel))) throw new Error('Invalid token');
  return {sub:decoded.sub,channel:decoded.channel as SessionClaims['channel'],sessionId:decoded.jti,expiresAt:decoded.exp*1000};
}
