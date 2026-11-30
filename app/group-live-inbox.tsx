"use client";
import {useCallback,useEffect,useState} from "react";
import {Activity,CheckCircle2,PauseCircle,PlayCircle,RefreshCw,ShieldCheck,WifiOff} from "lucide-react";
import ConversationSettingsPanel from "./conversation-settings-panel";
import {ConversationSettings} from "../lib/conversation-settings";

type InboxMessage={id:string;chat_id:string;message_id:string;sender_name:string;body:string;observed_at:string};
type Outgoing={id:string;account_id:string;body:string;status:string;last_error:string|null};
type DirectorDecision={type:string|null;reason:string|null;accounts:string[]|null;status:string;completed_at:string|null;claimed_at:string};
type Runtime={diagnostic?:{assigned:number;online:number;withPersona:number;hasAiKey:boolean;unprocessedMessages:boolean;state:string};chatId:string;enabled:boolean;disclosureConfirmed:boolean;intervalSeconds:number;lastError:string|null;lastGeneratedAt:string|null;lastPollStatus:string|null;lastPollAt:string|null;lastDecisionStatus:string|null;lastDecisionAt:string|null;settings:ConversationSettings;decisions?:DirectorDecision[];session?:{status:string;turn_count:number;updated_at:string}|null};
const pollLabels:Record<string,string>={
 no_online_account:"활동 가능한 온라인 AI 계정이 없습니다. 계정 상태·그룹 배정을 확인하세요.",
 no_personas:"대화에 사용할 개별 프롬프트/페르소나가 없습니다. 계정별 설정과 그룹 배정을 확인하세요.",
 already_deciding:"이전 대화 판단을 처리 중입니다.",
 no_last_turn:"이전 발언 연결 정보가 없어 세션을 종료했습니다.",
 waiting_send:"AI 메시지가 실제 전송되기를 기다립니다.",
 session_end:"이번 대화가 종료됐습니다.",
 waiting_context:"다음 AI 발언까지 설정된 텀을 기다립니다.",
 no_other_speaker:"추가로 발언할 다른 계정이 없습니다.",
 session_observing:"현재 진행 중인 대화를 관찰하고 있습니다.",
 no_new_message:"처리할 새 사람 메시지가 없습니다.",
 observing:"메시지를 수신했습니다. 설정된 관찰 시간을 기다립니다.",
 expired_inbox:"메시지 유효 시간이 지나 해당 대화를 건너뛰었습니다.",
 group_cooldown:"새 대화 사이에 설정된 최소 간격을 적용하고 있습니다.",
 previously_evaluated:"이 메시지는 이미 검토한 대화입니다.",
 missing_original:"원본 메시지를 찾지 못했습니다.",
 deciding:"새 메시지를 분석해 발언 여부를 판단하는 중입니다.",
 no_eligible_candidates:"발언 가능한 후보가 없거나 계정별 휴식 시간이 남아 있습니다.",
 ai_silent:"디렉터가 추가 발언이 필요 없다고 판단했습니다.",
 max_turns:"이번 대화의 최대 발언 인원에 도달했습니다.",
 same_account_as_last_speaker:"동일 계정의 연속 발언을 차단했습니다.",
 queued_first_reply:"AI 첫 발언을 전송 대기열에 등록했습니다.",
 queued_followup:"추가 AI 발언을 전송 대기열에 등록했습니다.",
 cancelled_new_human:"새 회원 메시지로 기존 예약 발언을 취소했습니다.",
 generation_error:"AI 판단 중 오류가 발생했습니다. 아래 오류 내용을 확인하세요."
};
const stateLabel=(s:string)=>s==="pending"?"발송 대기":s==="sending"?"발송 중":s==="sent"?"전송 완료":s==="failed"?"전송 확인 필요":s==="cancelled"?"취소됨":s;
export default function GroupLiveInbox({groupId}:{groupId:string}){
 const [messages,setMessages]=useState<InboxMessage[]>([]);
 const [outbox,setOutbox]=useState<Outgoing[]>([]);
 const [workers,setWorkers]=useState<{account_id:string;online:boolean;last_seen:string}[]>([]);
 const [runtime,setRuntime]=useState<Runtime|null>(null);
 const [loading,setLoading]=useState(false),[working,setWorking]=useState(false);
 const [notice,setNotice]=useState("");
 const valid=/^-?\d+$/.test(groupId);
 const refresh=useCallback(async(visual=false)=>{
  if(!/^-?\d+$/.test(groupId)){setMessages([]);setOutbox([]);setWorkers([]);setRuntime(null);return;}
  if(visual)setLoading(true);
  try{
   const [one,two]=await Promise.all([
    fetch("/api/group-inbox?chatId="+encodeURIComponent(groupId),{cache:"no-store"}),
    fetch("/api/auto-conversation?chatId="+encodeURIComponent(groupId),{cache:"no-store"})
   ]);
   const inbox=await one.json(),operation=await two.json();
   if(!one.ok)throw Error(inbox.error||"메시지함 조회 실패");
   if(!two.ok)throw Error(operation.error||"자동 운영 상태 조회 실패");
   setMessages(Array.isArray(inbox.messages)?inbox.messages:[]);
   setOutbox(Array.isArray(inbox.drafts)?inbox.drafts:[]);
   setWorkers(Array.isArray(inbox.workers)?inbox.workers:[]);
   setRuntime(operation);
   setNotice(old=>old.startsWith("운영 상태")?"":old);
  }catch(e){if(visual)setNotice(e instanceof Error?e.message:"서버 연결 확인 실패");}
  finally{if(visual)setLoading(false);}
 },[groupId]);
 useEffect(()=>{setNotice("");void refresh(true);const timer=setInterval(()=>{void refresh(false)},8000);return()=>clearInterval(timer)},[refresh]);
 async function change(enabled:boolean){
  if(!valid||working)return;
  setWorking(true);setNotice("운영 상태를 변경하는 중입니다.");
  try{
   const response=await fetch("/api/auto-conversation",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({chatId:groupId,enabled,intervalSeconds:runtime?.intervalSeconds||60})
   });
   const result=await response.json();
   if(!response.ok)throw Error(result.error||"상태 변경 실패");
   setRuntime(result);
   setNotice(enabled?"자동 대화가 시작됐습니다. 지금부터 들어오는 사람의 새 메시지에 문맥을 고려해 반응합니다.":"자동 대화를 정지했습니다. 아직 발송 대기 중인 자동 응답은 취소합니다.");
   await refresh(false);
  }catch(e){setNotice(e instanceof Error?e.message:"상태 변경 실패");}
  finally{setWorking(false);}
 }
 const online=workers.filter(w=>w.online);
 return <section className="nxPanel nxUnderPanel nxAutoConversation">
  <div className="nxPanelHeading"><div><h2>그룹 자동 대화</h2><p>일반 회원이 작성한 실제 메시지 흐름을 분석하고 필요한 경우 자동으로 반응합니다.</p></div>
   <button disabled={loading||working} onClick={()=>void refresh(true)}><RefreshCw size={15}/>{loading?"조회 중":"새로고침"}</button></div>
  <div className="nxAutoHero">
   <div className="nxAutoHeroHead">
    <div className={"nxAutoStatus "+(runtime?.enabled?"running":"stopped")}>
     {runtime?.enabled?<Activity size={18}/>:<PauseCircle size={18}/>}
     <span>{runtime?.enabled?"자동 대화 작동 중":"자동 대화 정지"}</span>
    </div>
    <span className="nxAutoOnline">{online.length? <CheckCircle2 size={14}/>:<WifiOff size={14}/>} 실제 연결 계정 {online.length}개</span>
   </div>
   <p>실제 회원의 대화를 우선합니다. 필요할 때 AI 계정끼리도 이전 발언에 반응하며, 발언 후 다음 참여 여부를 다시 판단합니다. 메시지는 일반 채팅으로 전송합니다.</p>
   {runtime?.session&&<p className="nxAutoSession"><strong>현재 대화:</strong> {runtime.session.status==="deciding"?"대화 판단 중":runtime.session.status==="waiting"?"발언 확인 및 다음 흐름 관찰":"대화 관찰 중"} · 발언 {runtime.session.turn_count}/{runtime.settings?.maxReplies??2}</p>}
   <div className="nxAutoControls">
    {runtime?.enabled?
     <button className="nxAutoStop" disabled={working} onClick={()=>void change(false)}><PauseCircle size={18}/> {working?"처리 중":"작동 정지"}</button>:
     <button className="nxAutoStart" disabled={!valid||working} onClick={()=>void change(true)}><PlayCircle size={18}/> {working?"처리 중":"작동 시작"}</button>
    }
    <span>새 대화 간 최소 간격 {runtime?.settings?.groupCooldownSeconds??60}초 · 시작 이전 메시지 소급 발송 없음</span>
   </div>
  </div>
  <ConversationSettingsPanel chatId={groupId} settings={runtime?.settings} onSaved={()=>refresh(false)}/>
  <div className="nxAutoNotice" role="status" style={{marginTop:12}}>
   <strong>중앙 디렉터 최근 실행 상태</strong>
   <p style={{margin:"6px 0"}}><strong>현재:</strong> {runtime?.lastPollStatus?pollLabels[runtime.lastPollStatus]||runtime.lastPollStatus:"아직 기록된 대화 판단 요청이 없습니다."}</p>
   <small>{runtime?.lastPollAt?"최근 확인: "+new Date(runtime.lastPollAt).toLocaleString("ko-KR"):""}</small>
   {runtime?.lastDecisionStatus&&<div style={{marginTop:8,paddingTop:8,borderTop:"1px solid rgba(0,0,0,.1)"}}>
    <strong>마지막 실제 판단:</strong> {pollLabels[runtime.lastDecisionStatus]||runtime.lastDecisionStatus}
    <div><small>{runtime.lastDecisionAt?new Date(runtime.lastDecisionAt).toLocaleString("ko-KR"):""}</small></div>
   </div>}
  </div>
  {runtime?.diagnostic&&<div className="nxAutoNotice" style={{marginTop:12}}>
   <strong>자동 반응 연결 진단</strong>
   <p style={{margin:"7px 0"}}>그룹 배정 {runtime.diagnostic.assigned}개 · 온라인 발언 계정 {runtime.diagnostic.online}개 · 페르소나 정상 연결 {runtime.diagnostic.withPersona}개</p>
   <p style={{margin:"7px 0"}}>AI API 키: {runtime.diagnostic.hasAiKey?"등록된 키 확인":"사용 가능한 키 정보 없음"} · 새 메시지: {runtime.diagnostic.unprocessedMessages?"판단 대기":"처리 또는 대기 완료"}</p>
   {runtime.diagnostic.state==="no_assigned_accounts"&&<strong>해당 그룹에 발언 계정이 배정되지 않았습니다.</strong>}
   {runtime.diagnostic.state==="no_online_account"&&<strong>그룹 배정 계정의 텔레그램 연결 상태를 확인하세요.</strong>}
   {runtime.diagnostic.state==="no_personas"&&<strong>온라인 계정에 발언용 개별 페르소나가 연결되지 않았습니다.</strong>}
   {runtime.diagnostic.state==="no_api_key"&&<strong>OpenAI 키가 확인되지 않았습니다. 계정 관리 → API 연결 설정을 확인하세요.</strong>}
   {runtime.diagnostic.state==="ready"&&<small>기본 연결 조건은 충족했습니다. 마지막 실제 판단과 오류 내용을 함께 확인하세요.</small>}
  </div>}
  {runtime?.lastError&&<div className="nxAutoError" role="alert">최근 AI 처리 오류: {runtime.lastError}</div>}
  {notice&&<div className="nxAutoNotice" role="status">{notice}</div>}
  <div className="nxDirectorLog">
   <div className="nxPanelHeading"><div><h3>대화 디렉터 판단 기록</h3><p>무반응도 정상 결과입니다. 최근에 어떤 이유로 말하거나 관망했는지 확인할 수 있습니다.</p></div></div>
   {(runtime?.decisions||[]).length?(runtime?.decisions||[]).slice(0,6).map((d,i)=><div className="nxDirectorDecision" key={i}>
    <strong>{["SPEAK","EXCHANGE"].includes(d.type||"")?"대화 참여":d.type==="END"?"대화 종료":d.type==="CANCEL"?"대화 취소":d.type==="reply"?"대화 참여":d.type==="silent"?"관망":d.type==="people_continued"?"사람 대화 우선":d.type==="error"?"처리 오류":d.status==="processing"?"대화 판단 중":"반응 생략"}</strong>
    <span>{d.reason||(d.status==="processing"?"":d.status)}</span>
    <small>{d.accounts?.length?d.accounts.join(", ")+" · ":""}{new Date(d.completed_at||d.claimed_at).toLocaleString("ko-KR")}</small>
   </div>):<p className="nxTip">아직 대화 판단 기록이 없습니다. 새 그룹 메시지가 들어오면 이곳에 표시됩니다.</p>}
  </div>
  <div className="nxAutoHistory">
   <div className="nxAutoColumn"><h3>실제 그룹 수신 메시지 <small>{messages.length}건</small></h3>
    {messages.length?messages.slice(-15).reverse().map(m=><div className="nxAutoRecord" key={m.id}><strong>{m.sender_name||"참여자"} <time>{new Date(m.observed_at).toLocaleString("ko-KR")}</time></strong><p>{m.body}</p></div>):<p className="nxEmpty">새로 수신된 메시지가 없습니다. 연결 계정과 그룹 배정을 확인하세요.</p>}
   </div>
   <div className="nxAutoColumn"><h3>AI 전송 기록 <small>{outbox.length}건</small></h3>
    {outbox.length?outbox.slice(0,15).map(m=><div className="nxAutoRecord" key={m.id}>
     <strong>{m.account_id}<span className={"nxAutoSendStatus "+m.status}>{stateLabel(m.status)}</span></strong>
     <p>{m.body}</p>{m.last_error&&<small>{m.last_error}</small>}
    </div>):<p className="nxEmpty">아직 전송 기록이 없습니다. 작동 시작 후 새 그룹 메시지에 반응하면 이곳에 표시됩니다.</p>}
   </div>
  </div>
  <div className="nxAutoHelp"><ShieldCheck size={16}/><span>AI 자동 참여 계정은 그룹 소개나 계정 프로필에서 식별할 수 있도록 운영합니다. 중복 전송 및 API 예산 제한은 계속 적용됩니다.</span></div>
 </section>;
}
