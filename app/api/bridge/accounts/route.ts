import {NextRequest,NextResponse} from "next/server";
import {allCredentialRecords,credentialDatabase} from "../../../../lib/credential-vault";
import {allowedChatsForAccount,authorizedBridge} from "../../../../lib/group-bridge";
import {tenantDb} from "../../../../lib/tenant-workspace";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 if(!authorizedBridge(req))return NextResponse.json({error:"인증 실패"},{status:401,headers:{"Cache-Control":"no-store"}});
 try{
  const db=await credentialDatabase();
  await tenantDb();
  // Legacy operator remains in 'primary'. Active license workspaces are
  // additional isolated records. Expired/revoked accounts never reach worker.
  const result=await db.query(`SELECT s.content
    FROM moment_workspace_state s WHERE s.id='primary'
    UNION ALL
    SELECT s.content FROM moment_workspace_state s
    JOIN moment_licenses l ON s.id='license:'||l.id::text
    WHERE l.status='active' AND l.expires_at>now()`);
  const workspaces=result.rows.map(r=>r.content as Record<string,unknown>);
  const accounts=workspaces.flatMap(content=>Array.isArray(content?.accounts)?
    content.accounts as {id?:unknown;enabled?:unknown}[]:[]);
  const assignments=workspaces.flatMap(content=>Array.isArray(content?.assignments)?
    content.assignments as {accountId?:unknown;groupId?:unknown;mode?:unknown}[]:[]);
  const enabled=new Set(accounts.filter(a=>typeof a.id==="string"&&a.enabled!==false).map(a=>a.id as string));
  const disabled=new Set(accounts.filter(a=>a.enabled===false&&typeof a.id==="string").map(a=>a.id as string));
  const all=await allCredentialRecords();
  const data=[] as (typeof all[number]&{chatIds:string[]})[];
  for(const rec of all){
   // Unsaved new accounts may connect in discovery-only mode (no chat permissions).
   // Explicitly disabled saved accounts remain disconnected.
   if(disabled.has(rec.accountId))continue;
   // Licensed identities are never permitted to connect without an active
   // licensed workspace assignment, including before discovery-only mode.
   if(/^lic_[a-f0-9]{32}_/.test(rec.accountId)&&!enabled.has(rec.accountId))continue;
   const allowed=await allowedChatsForAccount(rec.accountId);
   const chats=Array.from(new Set(assignments.filter(a=>a.accountId===rec.accountId&&a.mode!=="observer"&&typeof a.groupId==="string"&&allowed.has(a.groupId)).map(a=>a.groupId as string)));
   // Connecting before the first group assignment enables group discovery.
   data.push({...rec,chatIds:chats});
  }
  return NextResponse.json({accounts:data},{headers:{"Cache-Control":"no-store"}});
 }catch{return NextResponse.json({error:"계정 인증 설정을 조회하지 못했습니다."},{status:503,headers:{"Cache-Control":"no-store"}});}
}
