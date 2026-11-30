import {NextRequest,NextResponse} from "next/server";
import {validSession} from "./auth";
import {parseLicenseSession} from "./license-session";
import {getLicenseById,isLicenseActive} from "./license-store";

export async function rootAuthorized(req:NextRequest):Promise<boolean>{
 const s=process.env.AUTH_SECRET;
 return !!s&&await validSession(req.cookies.get("ace_session")?.value,s);
}
export async function licensedAccess(req:NextRequest){
 const parsed=await parseLicenseSession(req.cookies.get("ace_license_session")?.value);
 if(!parsed)return null;
 const license=await getLicenseById(parsed.licenseId);
 return isLicenseActive(license)?license:null;
}
export const FORBIDDEN_LICENSED_ACCESS=()=>NextResponse.json(
 {error:"다른 이용자의 작업공간이나 총관리자 기능에 접근할 수 없습니다."},{status:403,headers:{"Cache-Control":"no-store"}}
);
