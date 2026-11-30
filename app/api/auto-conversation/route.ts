import {NextRequest,NextResponse} from "next/server";
import {autoDb,getAutoStatus} from "../../../lib/auto-conversation";
import {isAllowedGroup,safeChatId} from "../../../lib/group-bridge";
import {sameSiteRequest} from "../../../lib/request-origin";
import {validateConversationSettings} from "../../../lib/conversation-settings";
import {credentialDatabase,DEFAULT_ACCOUNT_ID} from "../../../lib/credential-vault";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{"Cache-Control":"no-store"}});
export async function GET(req:NextRequest){
 const chatId=safeChatId(req.nextUrl.searchParams.get("chatId"));
 if(!chatId||!(await isAllowedGroup(chatId)))return reply({error:"그룹이 허용되지 않았습니다."},403);
 try{
  const [state,db]=await Promise.all([getAutoStatus(chatId),autoDb()]);
  const decisions=await db.query(`SELECT decision_type AS type,decision_reason AS reason,
     selected_accounts AS accounts,status,completed_at,claimed_at
     FROM moment_auto_jobs WHERE chat_id=$1 ORDER BY id DESC LIMIT 12`,[chatId]);
  const [active,latest]=await Promise.all([
   db.query(`SELECT id::text,status,turn_count,next_decision_at,updated_at
     FROM moment_conversation_sessions WHERE chat_id=$1
     AND status IN ('observing','deciding','waiting','reevaluating') ORDER BY id DESC LIMIT 1`,[chatId]),
   db.query(`SELECT decision AS type,reason,selected_account AS account,status_time AS completed_at FROM (
     SELECT decision,reason,selected_account,created_at AS status_time
     FROM moment_conversation_decisions WHERE chat_id=$1 ORDER BY id DESC LIMIT 12
    ) events`,[chatId])
  ]);
  const workspace=await db.query("SELECT content FROM moment_workspace_state WHERE id='primary'");
  const saved=workspace.rows[0]?.content as {
    accounts?:{id:string;enabled?:boolean}[];
    assignments?:{accountId:string;groupId:string;personaId:string;mode:string}[];
    people?:{id:string}[];
  }|undefined;
  const registered=new Set((saved?.accounts||[]).filter(a=>a.enabled!==false).map(a=>a.id));
  const assignments=(saved?.assignments||[]).filter(a=>a.groupId===chatId&&a.mode!=="observer"&&registered.has(a.accountId));
  const personaIds=new Set((saved?.people||[]).map(p=>p.id));
  const online=await db.query("SELECT account_id FROM moment_telegram_heartbeats WHERE chat_id=$1 AND last_seen>now()-interval '90 seconds'",[chatId]);
  const onlineIds=new Set(online.rows.map((r:{account_id:string})=>r.account_id));
  const authorized=assignments.filter(a=>onlineIds.has(a.accountId));
  const withPersona=authorized.filter(a=>personaIds.has(a.personaId));
  let keyAccounts=new Set<string>();
  try{
   const vault=await credentialDatabase();
   const credentials=await vault.query("SELECT account_id FROM moment_account_credentials WHERE openai_api_key_encrypted IS NOT NULL AND (account_id=ANY($1::text[]) OR account_id=$2)",
    [[...new Set(authorized.map(a=>a.accountId))],DEFAULT_ACCOUNT_ID]);
   keyAccounts=new Set(credentials.rows.map((row:{account_id:string})=>row.account_id));
  }catch{}
  const hasAiKey=keyAccounts.has(DEFAULT_ACCOUNT_ID)||Boolean(process.env.OPENAI_API_KEY)||
    authorized.some(a=>keyAccounts.has(a.accountId));
  const inboxState=await db.query(`SELECT COALESCE(MAX(i.id),0)::text AS latest_id,
    (SELECT last_inbox_id::text FROM moment_auto_groups WHERE chat_id=$1) AS processed_id
    FROM moment_group_inbox i WHERE i.chat_id=$1`,[chatId]);
  const latestId=BigInt(inboxState.rows[0]?.latest_id||"0");
  const processedId=BigInt(inboxState.rows[0]?.processed_id||"0");
  const diagnostic={
   assigned:assignments.length,online:authorized.length,withPersona:withPersona.length,
   hasAiKey,unprocessedMessages:latestId>processedId,
   state:!state.enabled?"stopped":!assignments.length?"no_assigned_accounts":
    !authorized.length?"no_online_account":!withPersona.length?"no_personas":
    !hasAiKey?"no_api_key":latestId>processedId?"pending_message":"ready"
  };
  return reply({...state,diagnostic,session:active.rows[0]||null,
   decisions:latest.rows.length?latest.rows.map((x:{type:string;reason:string;account:string|null;completed_at:Date})=>({
    type:x.type,reason:x.reason,accounts:x.account?[x.account]:[],status:x.type,claimed_at:x.completed_at,completed_at:x.completed_at
   })):decisions.rows});
 }
 catch{return reply({error:"운영 상태를 조회하지 못했습니다."},503)}
}
export async function POST(req:NextRequest){
 if(!sameSiteRequest(req))return reply({error:"잘못된 요청 출처입니다."},403);
 let body:{chatId?:unknown;enabled?:unknown;intervalSeconds?:unknown};
 try{const raw=await req.text();if(raw.length>1200)return reply({error:"요청 용량 초과"},413);body=JSON.parse(raw);}
 catch{return reply({error:"입력 정보 오류"},400);}
 const chatId=safeChatId(body.chatId);
 if(!chatId||typeof body.enabled!=="boolean"||!(await isAllowedGroup(chatId)))return reply({error:"그룹 또는 동작 상태가 올바르지 않습니다."},400);
 const enabled=body.enabled;
 const interval=Number(body.intervalSeconds??60);
 if(!Number.isInteger(interval)||interval<30||interval>3600)return reply({error:"최소 반응 간격은 30~3600초 사이로 지정하세요."},400);
 const db=await autoDb();
 const client=await db.connect();
 try{
  await client.query("BEGIN");
  const config=await client.query("SELECT content FROM moment_workspace_state WHERE id='primary'");
  const state=config.rows[0]?.content as {accounts?:{id:string;enabled:boolean}[];assignments?:{accountId:string;groupId:string;mode:string}[]}|undefined;
  const registered=new Set(state?.accounts?.filter(a=>a.enabled!==false).map(a=>a.id)||[]);
  const active=(state?.assignments||[]).filter(a=>a.groupId===chatId&&a.mode!=="observer"&&registered.has(a.accountId));
  if(enabled&&!active.length){await client.query("ROLLBACK");return reply({error:"활동 가능한 AI 계정이 없습니다. 먼저 그룹에 계정을 배정하세요."},409)}
  const last=await client.query("SELECT COALESCE(MAX(id),0)::bigint AS latest FROM moment_group_inbox WHERE chat_id=$1",[chatId]);
  const current=await client.query("SELECT enabled,last_inbox_id FROM moment_auto_groups WHERE chat_id=$1 FOR UPDATE",[chatId]);
  const previouslyEnabled=Boolean(current.rows[0]?.enabled);
  if(enabled){
   // Starting should not replay historical messages. Repeat start is idempotent.
   await client.query(`INSERT INTO moment_auto_groups(chat_id,enabled,min_interval_seconds,last_inbox_id,updated_at,last_error)
    VALUES($1,true,$2,$3,now(),NULL)
    ON CONFLICT(chat_id) DO UPDATE SET enabled=true,
    min_interval_seconds=$2,last_inbox_id=CASE WHEN moment_auto_groups.enabled THEN moment_auto_groups.last_inbox_id ELSE $3 END,
    updated_at=now(),last_error=NULL`,[chatId,interval,String(last.rows[0].latest)]);
  }else{
   await client.query(`INSERT INTO moment_auto_groups(chat_id,enabled,disclosure_confirmed,min_interval_seconds,last_inbox_id)
    VALUES($1,false,false,$2,$3)
    ON CONFLICT(chat_id) DO UPDATE SET enabled=false,updated_at=now()`,[chatId,interval,String(last.rows[0].latest)]);
   await client.query("UPDATE moment_group_outbox SET status='cancelled',completed_at=now(),last_error='운영자가 자동 대화를 정지했습니다.' WHERE chat_id=$1 AND source_type='auto' AND status='pending'",[chatId]);
   await client.query("UPDATE moment_auto_jobs SET status='cancelled',completed_at=now() WHERE chat_id=$1 AND status='processing'",[chatId]);
   await client.query("UPDATE moment_conversation_sessions SET status='cancelled',updated_at=now() WHERE chat_id=$1 AND status IN ('observing','deciding','waiting','reevaluating')",[chatId]);
  }
  await client.query("COMMIT");
  return reply({ok:true,alreadyRunning:enabled&&previouslyEnabled,...await getAutoStatus(chatId)});
 }catch{
  await client.query("ROLLBACK").catch(()=>{});
  return reply({error:"자동 운영 설정 저장 실패"},503);
 }finally{client.release()}
}

export async function PUT(req:NextRequest){
 if(!sameSiteRequest(req))return reply({error:"잘못된 요청 출처입니다."},403);
 let body:{chatId?:unknown;settings?:unknown};
 try{const raw=await req.text();if(raw.length>4000)return reply({error:"요청 용량 초과"},413);body=JSON.parse(raw);}
 catch{return reply({error:"설정값을 읽을 수 없습니다."},400);}
 const chatId=safeChatId(body.chatId);
 if(!chatId||!(await isAllowedGroup(chatId)))return reply({error:"허용된 그룹만 설정할 수 있습니다."},403);
 const validated=validateConversationSettings(body.settings);
 if(!validated.settings)return reply({error:validated.error||"설정값이 올바르지 않습니다."},400);
 try{
  const db=await autoDb();
  await db.query(`INSERT INTO moment_auto_groups(chat_id,enabled,conversation_settings,min_interval_seconds)
   VALUES($1,false,$2::jsonb,$3)
   ON CONFLICT(chat_id) DO UPDATE SET conversation_settings=EXCLUDED.conversation_settings,
    min_interval_seconds=EXCLUDED.min_interval_seconds,updated_at=now()`,
   [chatId,JSON.stringify(validated.settings),validated.settings.groupCooldownSeconds]);
  return reply({ok:true,...await getAutoStatus(chatId)});
 }catch{return reply({error:"프로그램 세부설정을 저장하지 못했습니다."},503);}
}
