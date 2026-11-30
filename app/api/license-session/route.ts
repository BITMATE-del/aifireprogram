import {NextRequest,NextResponse} from "next/server";
import {sameSiteRequest} from "../../../lib/request-origin";
import {findLicenseByCode,getLicenseById,isLicenseActive,licensesDb} from "../../../lib/license-store";
import {createLicenseSession,parseLicenseSession} from "../../../lib/license-session";
import {loginAllowed,loginFailed,loginSucceeded} from "../../../lib/login-throttle";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{"Cache-Control":"no-store"}});
export async function GET(req:NextRequest){
 const parsed=await parseLicenseSession(req.cookies.get("ace_license_session")?.value);
 if(!parsed)return reply({authenticated:false},401);
 try{
  const license=await getLicenseById(parsed.licenseId);
  if(!isLicenseActive(license))return reply({authenticated:false,reason:"EXPIRED_OR_REVOKED"},403);
  return reply({authenticated:true,license:{id:license!.id,label:license!.label,
   status:license!.status,expiresAt:license!.expires_at,maxAccounts:license!.max_accounts}});
 }catch{return reply({error:"사용권 상태 확인 실패"},503)}
}
export async function POST(req:NextRequest){
 if(!sameSiteRequest(req))return reply({error:"요청 출처 확인 실패"},403);
 const ip=(req.headers.get("x-real-ip")||req.headers.get("x-forwarded-for")?.split(",")[0]||"unknown").trim().slice(0,80);
 const rate=loginAllowed("license:"+ip);
 if(!rate.allowed)return reply({error:"로그인 요청이 많습니다. 잠시 뒤 다시 시도하세요."},429);
 try{
  const raw=await req.text();if(raw.length>500)return reply({error:"요청 길이 초과"},413);
  const input=JSON.parse(raw);
  const code=typeof input.code==="string"?input.code.trim():"";
  const license=await findLicenseByCode(code);
  if(!isLicenseActive(license)){loginFailed("license:"+ip);return reply({error:"사용권이 유효하지 않거나 만료되었습니다."},401)}
  loginSucceeded("license:"+ip);
  const db=await licensesDb();
  await db.query("UPDATE moment_licenses SET last_used_at=now() WHERE id=$1::uuid",[license!.id]);
  const response=reply({ok:true,license:{label:license!.label,expiresAt:license!.expires_at}});
  response.cookies.set("ace_license_session",await createLicenseSession(license!.id,license!.expires_at),{
   httpOnly:true,sameSite:"strict",secure:process.env.NODE_ENV==="production",path:"/",maxAge:12*3600
  });
  return response;
 }catch{return reply({error:"라이선스 로그인에 실패했습니다."},503)}
}
export async function DELETE(req:NextRequest){
 if(!sameSiteRequest(req))return reply({error:"요청 출처 확인 실패"},403);
 const response=reply({ok:true});
 response.cookies.set("ace_license_session","",{httpOnly:true,sameSite:"strict",secure:process.env.NODE_ENV==="production",path:"/",maxAge:0});
 return response;
}
