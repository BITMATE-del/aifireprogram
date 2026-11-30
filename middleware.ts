import {NextRequest,NextResponse} from "next/server";
import {validSession} from "./lib/auth";
import {parseLicenseSession} from "./lib/license-session";

export async function middleware(req:NextRequest){
 const path=req.nextUrl.pathname;
 if(path==="/api/bridge"||path.startsWith("/api/bridge/"))
  return NextResponse.next(); // Server routes verify shared worker secret separately.
 const rootSecret=process.env.AUTH_SECRET;
 const isRoot=Boolean(process.env.ADMIN_PASSWORD&&rootSecret&&
  await validSession(req.cookies.get("ace_session")?.value,rootSecret!));
 const tenant=await parseLicenseSession(req.cookies.get("ace_license_session")?.value);
 const tenantOpen=path==="/license"||path==="/api/license-session";
 const rootLogin=path==="/login"||path==="/api/auth/login";
 if(tenantOpen){
  if(path==="/license"&&tenant)return NextResponse.redirect(new URL("/tenant",req.url));
  return NextResponse.next();
 }
 if(rootLogin){
  if(path==="/login"&&isRoot)return NextResponse.redirect(new URL("/",req.url));
  if(path==="/login"&&tenant)return NextResponse.redirect(new URL("/tenant",req.url));
  return NextResponse.next();
 }
 if(path==="/api/auth/logout")return NextResponse.next();
 if(path==="/tenant"||path.startsWith("/api/tenant-engine")||path.startsWith("/api/telegram-login")){
  if(!tenant&&!(isRoot&&path.startsWith("/api/telegram-login")))return path.startsWith("/api/")?NextResponse.json({error:"라이선스 로그인이 필요합니다."},{status:401}):
   NextResponse.redirect(new URL("/license",req.url));
  return NextResponse.next();
 }
 if(path==="/licenses"||path.startsWith("/api/licenses")){
  if(!isRoot)return path.startsWith("/api/")?NextResponse.json({error:"라이선스 발급 권한은 총관리자에게만 있습니다."},{status:403}):
   NextResponse.redirect(new URL("/login",req.url));
  return NextResponse.next();
 }
 if(path==="/"&&tenant&&!isRoot)return NextResponse.redirect(new URL("/tenant",req.url));
 if(!isRoot){
  if(path.startsWith("/api/"))return NextResponse.json({error:"총관리자용 API입니다. 라이선스 사용자 작업은 독립 작업공간에서만 허용됩니다."},{status:403});
  return NextResponse.redirect(new URL(tenant?"/tenant":"/login",req.url));
 }
 return NextResponse.next();
}
export const config={matcher:["/((?!_next/static|_next/image|favicon.ico).*)"]};
