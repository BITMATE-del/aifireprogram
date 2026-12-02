import {NextRequest,NextResponse} from "next/server";
import {authorizedBridge,isAllowedGroup,safeAccountId,safeChatId} from "../../../../lib/group-bridge";
import {autoDb} from "../../../../lib/auto-conversation";
import {POST as generate} from "../../discussion/route";
import {eligibleConversationCandidates,selectConversationCandidates} from "../../../../lib/conversation-policy";
import {parseMasterPrompt} from "../../../../lib/master-persona";
import {workspaceKeyForChat} from "../../../../lib/tenant-workspace";
import {normalizeConversationSettings,nextConversationDelaySeconds,DEFAULT_CONVERSATION_SETTINGS} from "../../../../lib/conversation-settings";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const respond=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{"Cache-Control":"no-store"}});
type Account={id:string;enabled?:boolean};
type Assignment={accountId:string;groupId:string;personaId:string;mode:"member"|"expert"|"observer"};
type Persona={id:string;name:string;role:string;style:string;risk:number;frequency?:"quiet"|"balanced"|"active";responseMode?:"reactive"|"balanced"|"independent";interests?:string;prompt?:string};
type Speaker=Persona&{id:string;accountId:string;participationRole:"member"|"expert"|"observer"};
type Inbox={id:string;message_id:string;body:string;observed_at:string};
type Conversation={id:string;root_inbox_id:string;last_human_inbox_id:string;turn_count:number;last_outbox_id:string|null;status:string;next_decision_at:string};
type Generated={mode?:string;decision?:string;decisionReason?:string;quality?:{score?:number;pass?:boolean;flags?:string[];contextConnected?:boolean;personaDistinct?:boolean}|null;flowPhase?:string;flowTarget?:string;followupRelation?:string|null;memorySummary?:string;error?:string;turns?:{speakerId:string;text:string;intent?:string}[]};

async function audit(db:Awaited<ReturnType<typeof autoDb>>,chatId:string,sessionId:string,step:number,decision:string,reason:string,account?:string){
 await db.query(`INSERT INTO moment_conversation_decisions(chat_id,session_id,turn_step,decision,reason,selected_account)
  VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(session_id,turn_step) DO NOTHING`,
 [chatId,sessionId,step,decision,reason.slice(0,250),account||null]);
}
async function markPoll(client:{query:(statement:string,values?:unknown[])=>Promise<unknown>},chatId:string,status:string){
 const important=new Set(["no_online_account","no_personas","expired_inbox","no_eligible_candidates","ai_silent",
  "max_turns","same_account_as_last_speaker","queued_first_reply","queued_followup","cancelled_new_human","generation_error",
  "no_other_speaker"]);
 await client.query(`UPDATE moment_auto_groups SET last_poll_status=$2,last_poll_at=now(),
 last_decision_status=CASE WHEN $3::boolean THEN $2 ELSE last_decision_status END,
 last_decision_at=CASE WHEN $3::boolean THEN now() ELSE last_decision_at END WHERE chat_id=$1`,
 [chatId,status,important.has(status)]);
}
export async function GET(req:NextRequest){
 if(!authorizedBridge(req))return respond({error:"인증 실패"},401);
 const accountId=safeAccountId(req.nextUrl.searchParams.get("accountId"));
 const chatId=safeChatId(req.nextUrl.searchParams.get("chatId"));
 if(!accountId||!chatId||!(await isAllowedGroup(chatId)))return respond({error:"계정 또는 그룹 권한 오류"},403);
 const workspaceId=await workspaceKeyForChat(chatId);
 if(req.nextUrl.searchParams.get("diagnostic")==="1"){
  try{
   const db=await autoDb();
   const status=await db.query("SELECT enabled,last_poll_status,last_decision_status,last_error,last_poll_at,last_decision_at,last_inbox_id,conversation_settings FROM moment_auto_groups WHERE chat_id=$1",[chatId]);
   const state=await db.query("SELECT content FROM moment_workspace_state WHERE id=$1",[workspaceId]);
   const snapshot=state.rows[0]?.content as {accounts?:Account[];assignments?:Assignment[];people?:Persona[]}|undefined;
   const accounts=new Set((snapshot?.accounts||[]).filter(x=>x.enabled!==false).map(x=>x.id));
   const assignments=(snapshot?.assignments||[]).filter(x=>x.groupId===chatId&&x.mode!=="observer"&&accounts.has(x.accountId));
   const heartbeats=await db.query("SELECT account_id FROM moment_telegram_heartbeats WHERE chat_id=$1 AND last_seen>now()-interval '90 seconds'",[chatId]);
   const online=new Set(heartbeats.rows.map((x:{account_id:string})=>x.account_id));
   const personas=new Set((snapshot?.people||[]).map(x=>x.id));
   const eligible=assignments.filter(x=>online.has(x.accountId));
   const latest=await db.query("SELECT COALESCE(MAX(id),0)::text AS last_id FROM moment_group_inbox WHERE chat_id=$1",[chatId]);
   const last=status.rows[0]||{};
   const decision=await db.query("SELECT decision,reason,turn_step,created_at FROM moment_conversation_decisions WHERE chat_id=$1 ORDER BY id DESC LIMIT 1",[chatId]).catch(()=>({rows:[]}));

   return respond({active:!!last.enabled,
    lastPollStatus:last.last_poll_status||null,lastDecisionStatus:last.last_decision_status||null,
    lastError:last.last_error||null,lastPollAt:last.last_poll_at||null,lastDecisionAt:last.last_decision_at||null,
    latestDecision:decision.rows[0]||null,
    assigned:assignments.length,online:eligible.length,
    withPersona:eligible.filter(x=>personas.has(x.personaId)).length,
    conversationSettings:normalizeConversationSettings(last.conversation_settings),
    latestInboxId:latest.rows[0]?.last_id||"0",
    lastProcessedInboxId:String(last.last_inbox_id||0)});
  }catch(error){
   console.error("director diagnostic",error instanceof Error?error.name:"unknown");
   return respond({error:"자동 대화 진단 조회 실패"},503);
  }
 }

 const db=await autoDb(),client=await db.connect();
 let session:Conversation|null=null;
 let candidate:Inbox|null=null;
 let speakers:Speaker[]=[];
 let step=0;
 let lastAi:{account_id:string;body:string;id:string}|null=null;
 let task:"initial"|"followup"="initial";
 let settings=DEFAULT_CONVERSATION_SETTINGS;
 try{
  await client.query("BEGIN");
  const config=await client.query("SELECT enabled,min_interval_seconds,last_inbox_id,last_generated_at,conversation_settings FROM moment_auto_groups WHERE chat_id=$1 FOR UPDATE",[chatId]);
  settings=normalizeConversationSettings(config.rows[0]?.conversation_settings);
  if(!config.rows[0]?.enabled){await client.query("COMMIT");return respond({active:false});}
  const stateResult=await client.query("SELECT content FROM moment_workspace_state WHERE id=$1",[workspaceId]);
  const state=stateResult.rows[0]?.content as {accounts?:Account[];assignments?:Assignment[];people?:Persona[];conversationPrompt?:string}|undefined;
  const master=typeof state?.conversationPrompt==="string"&&state.conversationPrompt.includes("[계정:")?parseMasterPrompt(state.conversationPrompt):null;
  const masterPeople=new Map((master?.errors.length===0?master.profiles:[]).map(x=>[x.accountId,x]));
  const registered=new Set((state?.accounts||[]).filter(x=>x.enabled!==false).map(x=>x.id));
  const heartbeats=await client.query("SELECT account_id FROM moment_telegram_heartbeats WHERE chat_id=$1 AND last_seen>now()-interval '90 seconds'",[chatId]);
  const online=new Set(heartbeats.rows.map((x:{account_id:string})=>x.account_id));
  const eligible=(state?.assignments||[]).filter(x=>x.groupId===chatId&&x.mode!=="observer"&&registered.has(x.accountId)&&online.has(x.accountId));
  eligible.sort((a,b)=>a.accountId.localeCompare(b.accountId));
  if(!eligible.length||eligible[0].accountId!==accountId){
   if(!eligible.length)await markPoll(client,chatId,"no_online_account");
   await client.query("COMMIT");return respond({active:true,idle:eligible.length?"coordinator":"no_online_account"});
  }
  speakers=eligible.flatMap(a=>{
   const p=state?.people?.find(x=>x.id===a.personaId);
   const profile=masterPeople.get(a.accountId);
   if(master&&master.errors.length===0&&!profile)return [];
   if(!p&&!profile)return [];
   const fallback:Persona=p||{id:"master-"+a.accountId,name:profile?.name||a.accountId,role:"일반 참여",style:"존댓말",risk:50};
   return [{...fallback,name:p?.name||profile?.name||fallback.name,
     prompt:[p?.prompt?.trim(),profile?.description?.trim()].filter((part,i,all)=>!!part&&(i===0||part!==all[0])).join("\n\n[기존 마스터 계정 참고 설명]\n")||fallback.prompt,
     id:a.accountId+"::"+chatId,accountId:a.accountId,participationRole:a.mode}];
  });
  if(!speakers.length){await markPoll(client,chatId,"no_personas");await client.query("COMMIT");return respond({active:true,idle:"no_personas"});}
  const current=await client.query("SELECT * FROM moment_conversation_sessions WHERE chat_id=$1 AND status IN ('observing','deciding','waiting','reevaluating') FOR UPDATE",[chatId]);
  const latest=await client.query("SELECT id::text,message_id::text,body,observed_at FROM moment_group_inbox WHERE chat_id=$1 ORDER BY id DESC LIMIT 1",[chatId]);
  const newest=latest.rows[0] as Inbox|undefined;
  if(current.rowCount){
   session={...current.rows[0],id:String(current.rows[0].id),root_inbox_id:String(current.rows[0].root_inbox_id),last_human_inbox_id:String(current.rows[0].last_human_inbox_id),last_outbox_id:current.rows[0].last_outbox_id?String(current.rows[0].last_outbox_id):null} as Conversation;
   if(newest&&BigInt(newest.id)>BigInt(session.last_human_inbox_id)){
    await client.query("UPDATE moment_conversation_sessions SET status='cancelled',updated_at=now() WHERE id=$1",[session.id]);
    await client.query("UPDATE moment_group_outbox SET status='cancelled',completed_at=now(),last_error='사람의 새 대화로 기존 계획 취소' WHERE conversation_session_id=$1 AND status='pending'",[session.id]);
    session=null;
   }else if(session.status==="deciding"){
    if(Date.now()-new Date(current.rows[0].updated_at).getTime()>90000){
     await client.query("UPDATE moment_conversation_sessions SET status='ended',updated_at=now() WHERE id=$1",[session.id]);
    }
    await markPoll(client,chatId,"already_deciding");await client.query("COMMIT");return respond({active:true,idle:"already_deciding"});
   }else if(session.status==="waiting"){
    if(!session.last_outbox_id){
     await client.query("UPDATE moment_conversation_sessions SET status='ended',updated_at=now() WHERE id=$1",[session.id]);
     await markPoll(client,chatId,"no_last_turn");await client.query("COMMIT");return respond({active:true,idle:"no_last_turn"});
    }
    const last=await client.query("SELECT id::text,account_id,body,status FROM moment_group_outbox WHERE id=$1",[session.last_outbox_id]);
    if(last.rows[0]?.status==="pending"||last.rows[0]?.status==="sending"){
     await markPoll(client,chatId,"waiting_send");await client.query("COMMIT");return respond({active:true,idle:"waiting_send"});
    }
    if(last.rows[0]?.status!=="sent"||Number(session.turn_count)>=settings.maxReplies||!settings.allowFollowups){
     await client.query("UPDATE moment_conversation_sessions SET status='ended',updated_at=now() WHERE id=$1",[session.id]);
     await markPoll(client,chatId,"session_end");await client.query("COMMIT");return respond({active:true,idle:"session_end"});
    }
    if(new Date(session.next_decision_at).getTime()>Date.now()){
     await markPoll(client,chatId,"waiting_context");await client.query("COMMIT");return respond({active:true,idle:"waiting_context"});
    }
    if(speakers.length<2){
     await client.query("UPDATE moment_conversation_sessions SET status='ended',updated_at=now() WHERE id=$1",[session.id]);
     await markPoll(client,chatId,"no_other_speaker");await client.query("COMMIT");return respond({active:true,idle:"no_other_speaker"});
    }
    lastAi={id:last.rows[0].id,account_id:last.rows[0].account_id,body:last.rows[0].body};
    task="followup";
   }else{
    await markPoll(client,chatId,"session_observing");await client.query("COMMIT");return respond({active:true,idle:"session_observing"});
   }
  }
  if(!session){
   // Select unread messages using the persisted cursor itself rather than
   // relying on a separately fetched latest row. This prevents the worker
   // from reporting 'no_new_message' while unread inbox IDs still exist.
   const pending=await client.query(`SELECT id::text,message_id::text,body,observed_at
     FROM moment_group_inbox WHERE chat_id=$1 AND id>$2::bigint
     ORDER BY id DESC LIMIT 1`,[chatId,String(config.rows[0].last_inbox_id||0)]);
   const fresh=pending.rows[0] as Inbox|undefined;
   if(!fresh){
    await markPoll(client,chatId,"no_new_message");await client.query("COMMIT");
    return respond({active:true,idle:"no_new_message"});
   }
   const age=Date.now()-new Date(fresh.observed_at).getTime();
   if(age<settings.observeSeconds*1000){await markPoll(client,chatId,"observing");await client.query("COMMIT");return respond({active:true,idle:"observing"});}
   if(age>settings.expirySeconds*1000){
    await client.query("UPDATE moment_auto_groups SET last_inbox_id=$2 WHERE chat_id=$1",[chatId,fresh.id]);
    await markPoll(client,chatId,"expired_inbox");await client.query("COMMIT");return respond({active:true,idle:"expired_inbox"});
   }
   if(config.rows[0].last_generated_at&&Date.now()-new Date(config.rows[0].last_generated_at).getTime()<settings.groupCooldownSeconds*1000){
    await markPoll(client,chatId,"group_cooldown");await client.query("COMMIT");return respond({active:true,idle:"group_cooldown"});
   }
   const created=await client.query(`INSERT INTO moment_conversation_sessions(chat_id,root_inbox_id,last_human_inbox_id,status)
     VALUES($1,$2,$2,'deciding') ON CONFLICT(chat_id,root_inbox_id) DO NOTHING RETURNING id::text`,[chatId,fresh.id]);
   if(!created.rowCount){await markPoll(client,chatId,"previously_evaluated");await client.query("COMMIT");return respond({active:true,idle:"previously_evaluated"});}
   session={id:created.rows[0].id,root_inbox_id:fresh.id,last_human_inbox_id:fresh.id,turn_count:0,last_outbox_id:null,status:"deciding",next_decision_at:new Date().toISOString()};
   await client.query("UPDATE moment_auto_groups SET last_inbox_id=$2,last_generated_at=now(),last_error=NULL WHERE chat_id=$1",[chatId,fresh.id]);
  }
  candidate=(await client.query("SELECT id::text,message_id::text,body,observed_at FROM moment_group_inbox WHERE id=$1 AND chat_id=$2",[session.root_inbox_id,chatId])).rows[0] as Inbox|undefined||null;
  if(!candidate){await client.query("UPDATE moment_conversation_sessions SET status='ended' WHERE id=$1",[session.id]);await markPoll(client,chatId,"missing_original");await client.query("COMMIT");return respond({active:true,idle:"missing_original"});}
  step=Number(session.turn_count)+1;
  await client.query("UPDATE moment_conversation_sessions SET status='deciding',updated_at=now() WHERE id=$1",[session.id]);
  await markPoll(client,chatId,"deciding");
  await client.query("COMMIT");
 }catch(e){
  await client.query("ROLLBACK").catch(()=>{});
  console.error("session claim",e instanceof Error?e.name:"unknown");
  return respond({error:"대화 세션 확보 오류"},503);
 }finally{client.release();}
 if(!session||!candidate)return respond({active:true,idle:"no_candidate"});
 try{
  const recent=await db.query(`SELECT account_id,MAX(created_at) AS last_at FROM moment_group_outbox WHERE chat_id=$1
    AND source_type='auto' AND status IN ('pending','sending','sent') AND created_at>now()-interval '15 minutes'
    GROUP BY account_id`,[chatId]);
  const lastSpoke=new Map(recent.rows.map((x:{account_id:string;last_at:Date})=>[x.account_id,new Date(x.last_at).getTime()]));
  const lastSentResult=await db.query(`SELECT account_id FROM moment_group_outbox
    WHERE chat_id=$1 AND source_type='auto' AND status IN ('pending','sending','sent')
    ORDER BY id DESC LIMIT 1`,[chatId]);
  const lastAccount=lastAi?.account_id||lastSentResult.rows[0]?.account_id||null;
  const alreadyInConversation=await db.query(`SELECT DISTINCT account_id FROM moment_group_outbox
    WHERE conversation_session_id=$1 AND source_type='auto' AND status IN ('pending','sending','sent')`,[session.id]);
  const spoken=new Set(alreadyInConversation.rows.map((x:{account_id:string})=>x.account_id));
  // Permit bounded A-B-A-B up to four turns when the conversation merits it.
  // Same-account consecutive sends and configured limits remain enforced.
  const allowBoundedReturn=task==="followup"&&step>=3&&step<=4;
  const candidates=eligibleConversationCandidates(speakers,lastSpoke,lastAccount,Date.now(),step)
   .filter(p=>allowBoundedReturn||!spoken.has(p.accountId));
  if(!candidates.length){
   // Wait for a fresh eligible voice after the last acknowledged AI turn.
   // This is a bounded retry, not a forced conversation.
   if(task==="followup"){
    const retry=await db.query(`UPDATE moment_conversation_sessions
      SET status='waiting',next_decision_at=now()+interval '15 seconds',updated_at=now()
      WHERE id=$1 AND status='deciding' AND created_at>now()-interval '8 minutes'
      RETURNING id`,[session.id]);
    if(retry.rowCount){
     await markPoll(db,chatId,"waiting_eligible_speaker");
     return respond({active:true,idle:"waiting_eligible_speaker",conversationStep:step});
    }
   }
   await audit(db,chatId,session.id,step,"END","후속 참여자가 없거나 참여 대기 시간이 만료됐습니다");
   await markPoll(db,chatId,"no_eligible_candidates");
   await db.query("UPDATE moment_conversation_sessions SET status='ended',updated_at=now() WHERE id=$1 AND status='deciding'",[session.id]);
   return respond({active:true,decision:"END"});
  }
  const seed=Number(BigInt(candidate.id)%BigInt(2147483647))+step;
  const focusSpeakers=selectConversationCandidates(candidates,task==="followup"?(lastAi?.body||candidate.body):candidate.body,lastSpoke,seed,16);
  const [memory,prior]=await Promise.all([
   db.query("SELECT summary FROM moment_group_memory WHERE chat_id=$1 AND updated_at>now()-interval '14 days'",[chatId]),
   db.query(`SELECT account_id,body FROM moment_group_outbox WHERE chat_id=$1 AND status='sent'
    AND created_at>now()-interval '7 days' AND account_id=ANY($2::text[])
    ORDER BY completed_at DESC LIMIT 20`,[chatId,focusSpeakers.map(x=>x.accountId)])
  ]);
  const input={director:true,conversationStep:step,followUp:task==="followup",
   lastAiTurn:lastAi?{speakerAccountId:lastAi.account_id,text:lastAi.body}:null,
   groupId:chatId,topic:candidate.body,humanMessage:candidate.body,
   inboxMessageId:candidate.id,credentialAccountId:accountId,personas:focusSpeakers,
   groupMemory:memory.rows[0]?.summary||"",
   conversationSettings:settings,
   accountPriorMessages:prior.rows.slice(0,14).map((x:{account_id:string;body:string})=>({accountId:x.account_id,text:String(x.body).slice(0,200)}))
  };
  const response=await generate(new NextRequest("https://internal.moment.invalid/api/discussion",{
   method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)
  }));
  const value=await response.json() as Generated;
  if(!response.ok||value.mode!=="ai")throw Error(typeof value.error==="string"?value.error.slice(0,180):"AI 응답 오류");
  const first=Array.isArray(value.turns)?value.turns.find(x=>focusSpeakers.some(p=>p.id===x.speakerId)&&typeof x.text==="string"&&x.text.trim()):undefined;
  const selected=first?focusSpeakers.find(p=>p.id===first.speakerId):undefined;
  const relationLabels:Record<string,string>={
    SOURCE_REPLY:"전문가 원문 반응",PEER_ACK:"직전 의견 호응",
    PEER_QUESTION:"직전 의견 되묻기",PEER_ANSWER:"직전 질문 답변",PEER_DIFFERENT_VIEW:"직전 의견 다른 관점"
  };
  const label=task==="followup"?relationLabels[String(value.followupRelation||"")]||"후속 의견":"";
  const flowTag=/^(OPEN|DEVELOP|REVISIT|SHIFT|CLOSE)$/.test(String(value.flowPhase))?"["+value.flowPhase+"] ":"";
  const quality=value.quality&&Number.isFinite(value.quality.score)?"[대화품질 "+Math.max(0,Math.min(100,Math.round(Number(value.quality.score))))+"점] ":"";
  const reason=flowTag+quality+(label?"["+label+"] ":"")+(value.decisionReason||"추가 발언 불필요");
  const auditedReason=reason.slice(0,200);
  const c=await db.connect();
  try{
   await c.query("BEGIN");
   const row=await c.query("SELECT status,turn_count,last_human_inbox_id FROM moment_conversation_sessions WHERE id=$1 FOR UPDATE",[session.id]);
   const running=await c.query("SELECT enabled FROM moment_auto_groups WHERE chat_id=$1 FOR UPDATE",[chatId]);
   const newest=await c.query("SELECT COALESCE(MAX(id),0)::bigint AS latest FROM moment_group_inbox WHERE chat_id=$1",[chatId]);
   if(!row.rows[0]||row.rows[0].status!=="deciding"||!running.rows[0]?.enabled||
      BigInt(String(newest.rows[0].latest))>BigInt(String(row.rows[0].last_human_inbox_id))){
    await c.query("UPDATE moment_conversation_sessions SET status='cancelled',updated_at=now() WHERE id=$1",[session.id]);
    await markPoll(c,chatId,"cancelled_new_human");await c.query("COMMIT");return respond({active:false,decision:"CANCEL"});
   }
   if(!selected||!first||step>settings.maxReplies){
    await c.query("UPDATE moment_conversation_sessions SET status='ended',updated_at=now() WHERE id=$1",[session.id]);
    await c.query(`INSERT INTO moment_conversation_decisions(chat_id,session_id,turn_step,decision,reason)
      VALUES($1,$2,$3,'END',$4) ON CONFLICT(session_id,turn_step) DO NOTHING`,[chatId,session.id,step,auditedReason]);
    await markPoll(c,chatId,first?"max_turns":"ai_silent");await c.query("COMMIT");return respond({active:true,decision:"END",reason});
   }
   // Enforce a group-wide no-consecutive-identity rule in the same
   // transaction as turn scheduling, even across different sessions.
   const previous=await c.query(`SELECT account_id FROM moment_group_outbox
     WHERE chat_id=$1 AND source_type='auto' AND status IN ('pending','sending','sent')
     ORDER BY id DESC LIMIT 1`,[chatId]);
   if(previous.rows[0]?.account_id===selected.accountId){
    await c.query("UPDATE moment_conversation_sessions SET status='ended',updated_at=now() WHERE id=$1",[session.id]);
    await c.query(`INSERT INTO moment_conversation_decisions(chat_id,session_id,turn_step,decision,reason)
      VALUES($1,$2,$3,'END','직전 발언 계정의 연속 메시지 차단') ON CONFLICT(session_id,turn_step) DO NOTHING`,[chatId,session.id,step]);
    await markPoll(c,chatId,"same_account_as_last_speaker");await c.query("COMMIT");
    return respond({active:true,decision:"SILENT",reason:"same_account_as_last_speaker"});
   }
   const key="conversation:"+session.id+":turn:"+step;
   const queued=await c.query(`INSERT INTO moment_group_outbox
     (account_id,chat_id,reply_to_message_id,body,idempotency_key,source_type,conversation_session_id,target_outbox_id,turn_intent,turn_step)
     VALUES($1,$2,$3,$4,$5,'auto',$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING id::text`,
    [selected.accountId,chatId,candidate.message_id,String(first.text).trim().slice(0,700),key,
     session.id,lastAi?.id||null,first.intent||"ANSWER",step]);
   if(!queued.rowCount)throw Error("conversation turn already scheduled");
   await c.query(`UPDATE moment_conversation_sessions SET status='waiting',turn_count=$2,last_outbox_id=$3,
     next_decision_at=now()+($4::integer * interval '1 second'),updated_at=now() WHERE id=$1`,
     [session.id,step,queued.rows[0].id,nextConversationDelaySeconds(settings,Number(queued.rows[0].id))]);
   await c.query(`INSERT INTO moment_conversation_decisions(chat_id,session_id,turn_step,decision,reason,selected_account)
     VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(session_id,turn_step) DO NOTHING`,
     [chatId,session.id,step,step===1?"SPEAK":"EXCHANGE",auditedReason,selected.accountId]);
   const summary=typeof value.memorySummary==="string"?value.memorySummary.trim().slice(0,500):"";
   if(summary.length>10)await c.query(`INSERT INTO moment_group_memory(chat_id,summary)
     VALUES($1,$2) ON CONFLICT(chat_id) DO UPDATE SET summary=$2,updated_at=now()`,[chatId,summary]);
   await markPoll(c,chatId,step===1?"queued_first_reply":"queued_followup");await c.query("COMMIT");
   return respond({active:true,decision:step===1?"SPEAK":"EXCHANGE",queued:1});
  }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e}
  finally{c.release();}
 }catch(e){
  const reason=e instanceof Error?e.message.slice(0,170):"처리 오류";
  console.error("conversation decision",e instanceof Error?e.name:"unknown");
  await db.query("UPDATE moment_conversation_sessions SET status='ended',updated_at=now() WHERE id=$1 AND status='deciding'",[session.id]).catch(()=>{});
  await db.query("UPDATE moment_auto_groups SET last_error=$2,last_poll_status='generation_error',last_poll_at=now(),last_decision_status='generation_error',last_decision_at=now() WHERE chat_id=$1",[chatId,reason]).catch(()=>{});
  return respond({active:true,error:"대화 판단 실패",reason},503);
 }
}
