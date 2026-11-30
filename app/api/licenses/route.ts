import {NextRequest,NextResponse} from "next/server";
import {rootAuthorized} from "../../../lib/license-access";
import {createLicense,listLicenses,updateLicense} from "../../../lib/license-store";
import {tenantDb} from "../../../lib/tenant-workspace";
import {autoDb} from "../../../lib/auto-conversation";
import {sameSiteRequest} from "../../../lib/request-origin";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const respond=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{"Cache-Control":"no-store"}});
export async function GET(req:NextRequest){
 if(!(await rootAuthorized(req)))return respond({error:"라이선스 발급·관리 권한은 총관리자에게만 있습니다."},403);
 try{return respond({licenses:await listLicenses()})}catch{return respond({error:"라이선스를 조회하지 못했습니다."},503)}
}
export async function POST(req:NextRequest){
 if(!(await rootAuthorized(req)))return respond({error:"총관리자만 라이선스를 발급할 수 있습니다."},403);
 if(!sameSiteRequest(req))return respond({error:"요청 출처 확인 실패"},403);
 try{
  const raw=await req.text();if(raw.length>4000)return respond({error:"요청 용량 초과"},413);
  const data=JSON.parse(raw) as Record<string,unknown>;
  const label=typeof data.label==="string"?data.label.trim():"";
  const days=data.days,maxAccounts=data.maxAccounts;
  const notes=typeof data.notes==="string"?data.notes.trim():"";
  if(!label||label.length>80||!Number.isInteger(days)||Number(days)<1||Number(days)>3650||
    !Number.isInteger(maxAccounts)||Number(maxAccounts)<1||Number(maxAccounts)>100||notes.length>500)
    return respond({error:"이용자 이름, 사용 기간(1~3650일), 계정 수(1~100)를 확인하세요."},400);
  return respond({ok:true,...await createLicense({label,days:Number(days),maxAccounts:Number(maxAccounts),notes})});
 }catch{return respond({error:"라이선스 발급에 실패했습니다."},503)}
}
export async function PATCH(req:NextRequest){
 if(!(await rootAuthorized(req)))return respond({error:"총관리자만 라이선스를 변경할 수 있습니다."},403);
 if(!sameSiteRequest(req))return respond({error:"요청 출처 확인 실패"},403);
 try{
  const raw=await req.text();if(raw.length>2000)return respond({error:"요청 용량 초과"},413);
  const data=JSON.parse(raw) as Record<string,unknown>;
  const id=typeof data.id==="string"?data.id:"";
  const action=data.action;
  const days=data.days;
  if(!/^[a-f\d-]{36}$/i.test(id)||!["pause","activate","revoke","extend"].includes(String(action))||
    (action==="extend"&&(!Number.isInteger(days)||Number(days)<1||Number(days)>3650)))
    return respond({error:"요청 정보를 확인하세요."},400);
  const license=await updateLicense(id,action as "pause"|"activate"|"revoke"|"extend",Number(days)||0);
  if(!license)return respond({error:"라이선스가 없거나 이미 회수되었습니다."},404);
  // A suspended/revoked license must not leave unattended Telegram jobs in
  // the queue, even when the worker remains connected until next refresh.
  if(action==="pause"||action==="revoke"){
   const db=await autoDb();await tenantDb();
   const groups=await db.query("SELECT chat_id FROM moment_tenant_groups WHERE license_id=$1::uuid",[id]);
   for(const row of groups.rows){
    const chatId=String(row.chat_id);
    await db.query("UPDATE moment_auto_groups SET enabled=false,updated_at=now() WHERE chat_id=$1",[chatId]);
    await db.query("UPDATE moment_group_outbox SET status='cancelled',completed_at=now(),last_error='라이선스 정지 또는 회수' WHERE chat_id=$1 AND source_type='auto' AND status='pending'",[chatId]);
    await db.query("UPDATE moment_conversation_sessions SET status='cancelled',updated_at=now() WHERE chat_id=$1 AND status IN ('observing','deciding','waiting','reevaluating')",[chatId]);
   }
  }
  return respond({ok:true,license});
 }catch{return respond({error:"라이선스 변경에 실패했습니다."},503)}
}
