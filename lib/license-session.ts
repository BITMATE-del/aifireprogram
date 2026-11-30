const encoder=new TextEncoder();
const prefix="license-v1";
function secret(){
 const s=process.env.AUTH_SECRET;
 if(!s||s.length<32)throw Error("AUTH_SECRET_NOT_CONFIGURED");
 return s;
}
function hex(bytes:Uint8Array){return Array.from(bytes).map(x=>x.toString(16).padStart(2,"0")).join("");}
async function mac(value:string){
 const key=await crypto.subtle.importKey("raw",encoder.encode(secret()),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return hex(new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode(value))));
}
function safeEqual(a:string,b:string){if(a.length!==b.length)return false;let v=0;for(let i=0;i<a.length;i++)v|=a.charCodeAt(i)^b.charCodeAt(i);return v===0;}
export async function createLicenseSession(licenseId:string,licenseExpiresAt:Date):Promise<string>{
 const expiry=Math.min(Date.now()+12*3600000,new Date(licenseExpiresAt).getTime());
 const payload=[prefix,licenseId,String(expiry)].join(".");
 return payload+"."+await mac(payload);
}
export async function parseLicenseSession(token:string|undefined):Promise<{licenseId:string;expires:number}|null>{
 if(!token||token.length>250)return null;
 const parts=token.split(".");
 if(parts.length!==4||parts[0]!==prefix||!/^[a-f0-9-]{36}$/i.test(parts[1])||
  !/^\d{13}$/.test(parts[2])||!/^[a-f0-9]{64}$/.test(parts[3]))return null;
 const expiry=Number(parts[2]);
 if(expiry<=Date.now()||expiry>Date.now()+12*3600000)return null;
 const payload=parts.slice(0,3).join(".");
 const expected=await mac(payload);
 return safeEqual(expected,parts[3])?{licenseId:parts[1],expires:expiry}:null;
}
