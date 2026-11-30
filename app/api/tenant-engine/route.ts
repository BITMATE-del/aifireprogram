import {NextRequest,NextResponse} from "next/server";
import {licensedAccess} from "../../../lib/license-access";
import {tenantAccountId,tenantLocalAccountId,tenantOwnerForChat,tenantWorkspaceKey,tenantDb,ensureTenantWorkspace} from "../../../lib/tenant-workspace";
import {autoDb,getAutoStatus} from "../../../lib/auto-conversation";
import {bridgeDatabase,allowedChats,safeChatId} from "../../../lib/group-bridge";
import {saveCredential,credentialsStatus} from "../../../lib/credential-vault";
import {normalizeConversationSettings,validateConversationSettings,DEFAULT_CONVERSATION_SETTINGS} from "../../../lib/conversation-settings";
import {sameSiteRequest} from "../../../lib/request-origin";
import {validateState} from "../../../lib/workspace-db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const respond=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{"Cache-Control":"no-store"}});
type Acc={id:string;name:string;note:string;enabled:boolean};
type Persona={id:string;name:string;role:string;style:string;risk:number;frequency:string;responseMode:string;interests:string;prompt:string};
type Assign={accountId:string;groupId:string;personaId:string;mode:string};
type TenantState={accounts:Acc[];groups:{id:string;name:string}[];people:Persona[];assignments:Assign[];messages:unknown[];activeGroup:string;conversationPrompt:string};
function localState(raw:TenantState,id:string){
 const localPersona=(personaId:string)=>personaId.startsWith("persona:")?
  "persona:"+(tenantLocalAccountId(id,personaId.slice(8))||""):personaId;
 return {...raw,
  accounts:raw.accounts.map(a=>({...a,id:tenantLocalAccountId(id,a.id)||""})),
  people:raw.people.map(p=>({...p,id:localPersona(p.id)})),
  assignments:raw.assignments.map(a=>({...a,
   accountId:tenantLocalAccountId(id,a.accountId)||"",personaId:localPersona(a.personaId)}))};
}
async function ownsGroup(id:string,chatId:string){return (await tenantOwnerForChat(chatId))===id}
export async function GET(req:NextRequest){
 const license=await licensedAccess(req);if(!license)return respond({error:"라이선스가 만료 또는 중지되었습니다."},403);
 try{
  const db=await ensureTenantWorkspace(license.id);
  const key=tenantWorkspaceKey(license.id);
  const state=await db.query("SELECT content,version FROM moment_workspace_state WHERE id=$1",[key]);
  const original=state.rows[0]?.content as TenantState;
  const accounts=original?.accounts||[];
  const [discovered,secrets,groups]=await Promise.all([
   (await bridgeDatabase()).query(`SELECT account_id,chat_id,title FROM moment_discovered_groups
    WHERE account_id=ANY($1::text[]) ORDER BY title LIMIT 500`,[accounts.map(x=>x.id)]),
   Promise.all(accounts.map(async a=>({accountId:a.id,status:await credentialsStatus(a.id)}))),
   Promise.all((original?.groups||[]).map(async group=>({id:group.id,status:await getAutoStatus(group.id)})))
  ]);
  const requested=safeChatId(req.nextUrl.searchParams.get("chatId"));
  const selectedChat=requested||(original?.groups?.[0]?.id||null);
  if(requested&&!(await ownsGroup(license.id,requested)))return respond({error:"본인 라이선스의 그룹만 조회할 수 있습니다."},403);
  let activity:{messages:unknown[];decisions:unknown[];outbox:unknown[]}={messages:[],decisions:[],outbox:[]};
  if(selectedChat&&await ownsGroup(license.id,selectedChat)){
   const [inbox,decisions,outbox]=await Promise.all([
    db.query("SELECT sender_name,body,observed_at FROM moment_group_inbox WHERE chat_id=$1 ORDER BY id DESC LIMIT 20",[selectedChat]),
    db.query("SELECT turn_step,decision,reason,created_at FROM moment_conversation_decisions WHERE chat_id=$1 ORDER BY id DESC LIMIT 15",[selectedChat]),
    db.query("SELECT account_id,body,status,created_at,completed_at FROM moment_group_outbox WHERE chat_id=$1 ORDER BY id DESC LIMIT 20",[selectedChat])
   ]);
   activity={messages:inbox.rows.reverse(),decisions:decisions.rows,outbox:outbox.rows.map(x=>({...x,account_id:tenantLocalAccountId(license.id,String(x.account_id))||"등록 계정"}))};
  }
  return respond({license:{label:license.label,expiresAt:license.expires_at,maxAccounts:license.max_accounts},
   state:localState(original,license.id),version:Number(state.rows[0]?.version||1),
   discovered:discovered.rows.map((x:{account_id:string;chat_id:string;title:string})=>({
    accountId:tenantLocalAccountId(license.id,x.account_id),chatId:x.chat_id,title:x.title})),
   credentials:secrets.map(x=>({accountId:tenantLocalAccountId(license.id,x.accountId),status:x.status})),
   groupStatuses:groups,activity});
 }catch(e){console.error("tenant read",e instanceof Error?e.name:"unknown");return respond({error:"라이선스 작업공간을 불러오지 못했습니다."},503)}
}
export async function POST(req:NextRequest){
 const license=await licensedAccess(req);if(!license)return respond({error:"라이선스가 만료 또는 중지되었습니다."},403);
 if(!sameSiteRequest(req))return respond({error:"요청 출처를 확인하세요."},403);
 let body:Record<string,unknown>;
 try{const raw=await req.text();if(raw.length>12000)return respond({error:"입력 용량 초과"},413);body=JSON.parse(raw);}
 catch{return respond({error:"요청값을 확인하세요."},400)}
 const action=body.action,local=typeof body.accountId==="string"?body.accountId:"";
 let physical="";
 try{if(local)physical=tenantAccountId(license.id,local)}catch{return respond({error:"계정 ID는 영문·숫자·_·- 2~40자로 입력하세요."},400)}
 const db=await ensureTenantWorkspace(license.id),key=tenantWorkspaceKey(license.id);
 try{
  if(action==="credential"){
   const field=body.field;
   if(!["telegramApiId","telegramApiHash","telegramSession","openaiApiKey"].includes(String(field)))return respond({error:"인증 항목 오류"},400);
   const check=await db.query("SELECT content FROM moment_workspace_state WHERE id=$1",[key]);
   const state=check.rows[0]?.content as TenantState;
   if(!state?.accounts?.some(a=>a.id===physical))return respond({error:"등록되지 않은 계정"},403);
   const value=body.value;
   if(value!==null&&(typeof value!=="string"||value.length<1||value.length>8000))return respond({error:"입력값 오류"},400);
   if(typeof value==="string"){
    if(field==="telegramApiId"&&!/^\d{4,12}$/.test(value.trim()))return respond({error:"API ID는 숫자 4~12자리"},400);
    if(field==="telegramApiHash"&&!/^[a-fA-F0-9]{32}$/.test(value.trim()))return respond({error:"API HASH는 32자리 16진수"},400);
    if(field==="telegramSession"&&value.trim().length<80)return respond({error:"세션 길이를 확인하세요"},400);
    if(field==="openaiApiKey"&&!/^sk-[\w-]{12,}$/.test(value.trim()))return respond({error:"OpenAI API 키 형식 오류"},400);
   }
   await saveCredential(physical,field as "telegramApiId"|"telegramApiHash"|"telegramSession"|"openaiApiKey",typeof value==="string"?value.trim():null);
   return respond({ok:true,status:await credentialsStatus(physical)});
  }
  if(action==="settings"||action==="start"){
   const chatId=safeChatId(body.chatId);
   if(!chatId||!(await ownsGroup(license.id,chatId)))return respond({error:"본인 라이선스의 그룹만 제어할 수 있습니다."},403);
   const auto=await autoDb();
   if(action==="settings"){
    const checked=validateConversationSettings(body.settings);
    if(!checked.settings)return respond({error:checked.error||"설정값 확인 필요"},400);
    await auto.query(`INSERT INTO moment_auto_groups(chat_id,conversation_settings,enabled,min_interval_seconds)
     VALUES($1,$2::jsonb,false,$3)
     ON CONFLICT(chat_id) DO UPDATE SET conversation_settings=$2::jsonb,min_interval_seconds=$3,updated_at=now()`,
     [chatId,JSON.stringify(checked.settings),checked.settings.groupCooldownSeconds]);
   }else{
    if(typeof body.enabled!=="boolean")return respond({error:"작동 설정 오류"},400);
    const state=await db.query("SELECT content FROM moment_workspace_state WHERE id=$1",[key]);
    const data=state.rows[0]?.content as TenantState;
    if(body.enabled&&!data.assignments?.some(a=>a.groupId===chatId&&data.accounts?.some(u=>u.id===a.accountId&&u.enabled)))
     return respond({error:"그룹에 활성 텔레그램 계정을 먼저 배정하세요."},409);
    const recent=await auto.query("SELECT COALESCE(MAX(id),0)::bigint AS latest FROM moment_group_inbox WHERE chat_id=$1",[chatId]);
    const existing=await auto.query("SELECT disclosure_confirmed FROM moment_auto_groups WHERE chat_id=$1",[chatId]);
    const disclosureConfirmed=Boolean(existing.rows[0]?.disclosure_confirmed)||body.disclosureConfirmed===true;
    if(body.enabled&&!disclosureConfirmed)return respond({error:"AI 참여 사실을 그룹 공지·계정 프로필에 고지한 뒤 확인해 주세요."},409);
    await auto.query(`INSERT INTO moment_auto_groups(chat_id,enabled,disclosure_confirmed,last_inbox_id,updated_at)
     VALUES($1,$2,$4,$3,now()) ON CONFLICT(chat_id) DO UPDATE SET enabled=$2,
     disclosure_confirmed=moment_auto_groups.disclosure_confirmed OR $4::boolean,
     last_inbox_id=CASE WHEN moment_auto_groups.enabled THEN moment_auto_groups.last_inbox_id ELSE $3 END,updated_at=now()`,
     [chatId,body.enabled,recent.rows[0].latest,disclosureConfirmed]);
    if(!body.enabled){
     await auto.query("UPDATE moment_group_outbox SET status='cancelled',completed_at=now() WHERE chat_id=$1 AND source_type='auto' AND status='pending'",[chatId]);
     await auto.query("UPDATE moment_conversation_sessions SET status='cancelled',updated_at=now() WHERE chat_id=$1 AND status IN ('observing','deciding','waiting','reevaluating')",[chatId]);
    }
   }
   return respond({ok:true,status:await getAutoStatus(chatId)});
  }
  const client=await db.connect();
  try{
   await client.query("BEGIN");
   const record=await client.query("SELECT content FROM moment_workspace_state WHERE id=$1 FOR UPDATE",[key]);
   const state=record.rows[0]?.content as TenantState;
   if(!validateState(state)){await client.query("ROLLBACK");return respond({error:"작업공간 설정 오류"},503)}
   if(action==="account"){
    if(!physical)return respond({error:"계정 ID를 입력하세요."},400);
    if(state.accounts.some(a=>a.id===physical))return respond({error:"이미 존재하는 계정입니다."},409);
    if(state.accounts.length>=license.max_accounts)return respond({error:"라이선스의 계정 등록 한도를 초과했습니다."},403);
    const name=typeof body.name==="string"?body.name.trim().slice(0,70):"";
    state.accounts.push({id:physical,name:name||local,note:"",enabled:true});
    state.people.push({id:"persona:"+physical,name:name||local,role:"일반 참여",style:"친근하지만 과장 없이 짧은 존댓말",risk:40,frequency:"balanced",responseMode:"balanced",interests:"",prompt:""});
   }else if(action==="persona"){
    if(!state.accounts.some(a=>a.id===physical))return respond({error:"등록되지 않은 계정"},403);
    const p=state.people.find(x=>x.id==="persona:"+physical);
    if(!p)return respond({error:"페르소나 연결 실패"},409);
    for(const name of ["name","role","style","interests","prompt"] as const){
     if(typeof body[name]==="string")p[name]=String(body[name]).trim().slice(0,name==="prompt"?4000:name==="style"?1200:200);
    }
    if(["quiet","balanced","active"].includes(String(body.frequency)))p.frequency=String(body.frequency);
   }else if(action==="group"){
    const chatId=safeChatId(body.chatId);
    if(!physical||!state.accounts.some(a=>a.id===physical))return respond({error:"등록된 계정을 선택하세요."},400);
    if(!chatId)return respond({error:"그룹 ID가 올바르지 않습니다."},400);
    if(allowedChats().has(chatId))return respond({error:"총관리자 전용 그룹은 라이선스에 배정할 수 없습니다."},409);
    const found=await client.query("SELECT title FROM moment_discovered_groups WHERE account_id=$1 AND chat_id=$2",[physical,chatId]);
    if(!found.rowCount)return respond({error:"해당 텔레그램 계정에서 발견된 그룹만 선택할 수 있습니다."},403);
    const root=await client.query("SELECT 1 FROM moment_group_approvals WHERE chat_id=$1 AND account_id NOT LIKE 'lic_%' LIMIT 1",[chatId]);
    if(root.rowCount)return respond({error:"기존 관리자 그룹으로 등록된 방입니다."},409);
    const primary=await client.query("SELECT content FROM moment_workspace_state WHERE id='primary'");
    const rootState=primary.rows[0]?.content as {groups?:{id?:string}[]}|undefined;
    if(rootState?.groups?.some(g=>g.id===chatId))return respond({error:"이미 총관리자 작업공간에 등록된 그룹입니다."},409);
    await tenantDb();
    await client.query("INSERT INTO moment_tenant_groups(chat_id,license_id) VALUES($1,$2::uuid) ON CONFLICT DO NOTHING",[chatId,license.id]);
    const owner=await client.query("SELECT license_id::text AS id FROM moment_tenant_groups WHERE chat_id=$1",[chatId]);
    if(owner.rows[0]?.id!==license.id)return respond({error:"이미 다른 라이선스에서 사용하는 그룹입니다."},409);
    const title=String(found.rows[0].title||"텔레그램 그룹").slice(0,120);
    if(!state.groups.some(g=>g.id===chatId))state.groups.push({id:chatId,name:title});
    if(!state.assignments.some(a=>a.groupId===chatId&&a.accountId===physical))
     state.assignments.push({accountId:physical,groupId:chatId,personaId:"persona:"+physical,mode:"member"});
    state.activeGroup=chatId;
    await client.query("INSERT INTO moment_group_approvals(account_id,chat_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[physical,chatId]);
   }else if(action==="master"){
    if(typeof body.prompt!=="string"||body.prompt.length>18000)return respond({error:"마스터 프롬프트 길이 오류"},400);
    state.conversationPrompt=body.prompt;
   }else return respond({error:"지원하지 않는 작업"},400);
   if(!validateState(state))return respond({error:"저장 데이터가 한도를 초과했습니다."},400);
   await client.query("UPDATE moment_workspace_state SET content=$2::jsonb,version=version+1,updated_at=now() WHERE id=$1",
    [key,JSON.stringify(state)]);
   await client.query("COMMIT");
   return respond({ok:true});
  }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e}finally{await client.query("ROLLBACK").catch(()=>{});client.release()}
 }catch(e){console.error("tenant write",e instanceof Error?e.name:"unknown");return respond({error:"라이선스 작업 저장에 실패했습니다."},503)}
}
