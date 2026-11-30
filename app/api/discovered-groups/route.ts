import {NextRequest,NextResponse} from "next/server";
import {allowedChatsForAccount,bridgeDatabase,safeAccountId} from "../../../lib/group-bridge";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 const accountId=safeAccountId(req.nextUrl.searchParams.get("accountId"));
 if(!accountId)return NextResponse.json({error:"계정을 선택하세요."},{status:400});
 try{
  const db=await bridgeDatabase();
  const records=await db.query(`SELECT chat_id,title,discovered_at FROM moment_discovered_groups
     WHERE account_id=$1 ORDER BY title ASC,discovered_at DESC LIMIT 1000`,[accountId]);
  const permitted=await allowedChatsForAccount(accountId);
  return NextResponse.json({groups:records.rows.map((r:{chat_id:string;title:string;discovered_at:Date})=>({
    accountId,id:r.chat_id,name:r.title,detectedAt:r.discovered_at,allowed:permitted.has(r.chat_id)
  }))},{headers:{"Cache-Control":"no-store"}});
 }catch{return NextResponse.json({error:"발견된 그룹 정보를 불러오지 못했습니다."},{status:503})}
}
