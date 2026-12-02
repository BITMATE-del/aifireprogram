"use client";
import {useEffect,useState} from "react";
import type {CSSProperties} from "react";
import {Activity,KeyRound,Users,MessageCircle,RefreshCw,LogOut,ShieldCheck,Plus} from "lucide-react";
import TelegramPhoneLogin from "../telegram-phone-login";
import "../workspace.css";
type Account={id:string;name:string;note:string;enabled:boolean};
type Persona={id:string;name:string;role:string;style:string;prompt:string;interests:string;frequency:string};
type Group={id:string;name:string};
type State={accounts:Account[];groups:Group[];people:Persona[];assignments:{accountId:string;groupId:string;personaId:string;mode:string}[];conversationPrompt:string};
type Credential={accountId:string;status:{telegramApiId:boolean;telegramApiHash:boolean;telegramSession:boolean;openaiApiKey:boolean}};
type Discovery={accountId:string;chatId:string;title:string};
type GroupStatus={id:string;status:{enabled:boolean;disclosureConfirmed:boolean;settings:{maxReplies:number;minReplies:number;sensitivityLevel:number;allowFollowups:boolean;timingMode:string;autoMinSeconds:number;autoMaxSeconds:number;fixedDelaySeconds:number;observeSeconds:number;expirySeconds:number;groupCooldownSeconds:number}}};
type Activity={messages:{sender_name:string;body:string;observed_at:string}[];decisions:{turn_step:number;decision:string;reason:string;created_at:string}[];outbox:{account_id:string;body:string;status:string;created_at:string}[]};
type TenantData={activity:Activity;license:{label:string;expiresAt:string;maxAccounts:number};state:State;version:number;discovered:Discovery[];credentials:Credential[];groupStatuses:GroupStatus[]};
const panel:CSSProperties={background:"white",border:"1px solid #dce5e1",borderRadius:15,padding:20,marginTop:16};
const field:React.CSSProperties={display:"block",width:"100%",boxSizing:"border-box",marginTop:6,padding:11,border:"1px solid #cbd9d3",borderRadius:8,font:"inherit"};
const button:React.CSSProperties={padding:"10px 15px",borderRadius:9,cursor:"pointer",background:"white",border:"1px solid #bcd2c7",fontWeight:600};
export default function TenantPage(){
 const [data,setData]=useState<TenantData|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const [tab,setTab]=useState<"accounts"|"groups"|"persona"|"operation">("accounts");
 const [localId,setLocalId]=useState(""),[accountName,setAccountName]=useState("");
 const [selected,setSelected]=useState(""),[groupId,setGroupId]=useState("");
 const [secret,setSecret]=useState(""),[secretField,setSecretField]=useState<"telegramApiId"|"telegramApiHash"|"openaiApiKey">("telegramApiId");
 const [persona,setPersona]=useState({name:"",role:"일반 참여",style:"",interests:"",frequency:"balanced",prompt:""});
 const [master,setMaster]=useState("");
 const [disclosure,setDisclosure]=useState(false);
 const [sensitivity,setSensitivity]=useState(3),[maxReplies,setMaxReplies]=useState(3),[followups,setFollowups]=useState(true);
 async function refresh(chat=groupId){
  const r=await fetch("/api/tenant-engine"+(chat?"?chatId="+encodeURIComponent(chat):""),{cache:"no-store"});const j=await r.json();
  if(!r.ok)throw Error(j.error||"조회 실패");
  setData(j);
  if(!selected&&j.state.accounts.length)setSelected(j.state.accounts[0].id);
  if(!groupId&&j.state.groups.length)setGroupId(j.state.groups[0].id);
 }
 useEffect(()=>{void refresh().catch(e=>setError(e instanceof Error?e.message:"조회 실패"))},[]);
 useEffect(()=>{if(data)setMaster(data.state.conversationPrompt||"")},[data?.version]);
 const accounts=data?.state.accounts||[];
 const groups=data?.state.groups||[];
 useEffect(()=>{
  if(!data)return;
  // Account-bound persona IDs use the private namespace, never visible to other tenants.
  const p=data.state.people.find(x=>x.id==="persona:"+selected);
  setPersona({name:p?.name||accounts.find(x=>x.id===selected)?.name||"",role:p?.role||"일반 참여",
   style:p?.style||"",interests:p?.interests||"",frequency:p?.frequency||"balanced",prompt:p?.prompt||""});
 },[selected,data?.version]);
 const credential=data?.credentials.find(x=>x.accountId===selected)?.status;
 const groupStatus=data?.groupStatuses.find(x=>x.id===groupId)?.status;
 useEffect(()=>{
  const cfg=data?.groupStatuses.find(x=>x.id===groupId)?.status?.settings;
  if(cfg){setSensitivity(cfg.sensitivityLevel);setMaxReplies(cfg.maxReplies);setFollowups(cfg.allowFollowups)}
 },[groupId,groupStatus]);
 async function act(payload:Record<string,unknown>){
  setBusy(true);setError("");setNotice("");
  try{
   const r=await fetch("/api/tenant-engine",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
   const j=await r.json();if(!r.ok)throw Error(j.error||"저장 실패");
   setNotice("적용되었습니다.");await refresh();
  }catch(e){setError(e instanceof Error?e.message:"저장 실패")}finally{setBusy(false)}
 }
 async function logout(){await fetch("/api/license-session",{method:"DELETE"});location.assign("/license")}
 const chosen=accounts.find(x=>x.id===selected);
 return <main style={{maxWidth:1120,margin:"0 auto",padding:"24px 18px 72px",fontFamily:"system-ui",color:"#18382d"}}>
  <header style={{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:15}}>
   <div><div style={{display:"flex",alignItems:"center",gap:8,color:"#157452"}}><ShieldCheck size={23}/> 라이선스 운영센터</div>
    <h1 style={{margin:"5px 0",fontSize:28}}>AI 커뮤니티 엔진</h1>
    {data&&<p style={{color:"#66796f",margin:0}}>{data.license.label} · 만료 {new Date(data.license.expiresAt).toLocaleDateString("ko-KR")} · 계정 {accounts.length}/{data.license.maxAccounts}</p>}
   </div>
   <div style={{display:"flex",gap:8}}><button style={button} onClick={()=>void refresh().catch(e=>setError(String(e)))}><RefreshCw size={14}/> 새로고침</button>
   <button style={button} onClick={()=>void logout()}><LogOut size={14}/> 로그아웃</button></div>
  </header>
  {error&&<p role="alert" style={{background:"#fff2f2",color:"#a32121",padding:14,borderRadius:10}}>{error}</p>}
  {notice&&<p role="status" style={{background:"#ecfdf5",color:"#145c43",padding:14,borderRadius:10}}>{notice}</p>}
  {!data?<section style={panel}>작업공간을 확인하는 중입니다.</section>:<>
   <nav style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:23}}>
    {([["accounts","계정 연결"],["groups","그룹 배정"],["persona","페르소나"],["operation","자동 대화"]] as const).map(([id,title])=>
     <button style={{...button,background:tab===id?"#145c43":"white",color:tab===id?"white":"#244d3e"}}
      key={id} onClick={()=>setTab(id)}>{title}</button>)}
   </nav>
   {tab==="accounts"&&<>
    <section style={panel}>
     <h2 style={{fontSize:19,display:"flex",gap:8,alignItems:"center"}}><Plus size={19}/> 텔레그램 계정 등록</h2>
     <p style={{color:"#61776c"}}>라이선스마다 별도의 계정과 암호화된 인증 정보를 사용합니다. 본인이 소유한 텔레그램 계정만 연결하세요.</p>
     <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12}}>
      <label>계정 ID (영문/숫자)<input style={field} value={localId} onChange={e=>setLocalId(e.target.value)} placeholder="user01"/></label>
      <label>표시 이름<input style={field} value={accountName} onChange={e=>setAccountName(e.target.value)} placeholder="김대리"/></label>
     </div>
     <button style={{...button,marginTop:12}} disabled={busy||!localId||accounts.length>=data.license.maxAccounts}
      onClick={()=>void act({action:"account",accountId:localId,name:accountName}).then(()=>{setSelected(localId);setLocalId("");setAccountName("")})}>계정 등록</button>
    </section>
    <section style={panel}>
     <h2 style={{fontSize:19}}>계정별 API 및 텔레그램 연결</h2>
     <label>계정 선택<select style={field} value={selected} onChange={e=>setSelected(e.target.value)}>
      {accounts.map(a=><option key={a.id} value={a.id}>{a.name} ({a.id})</option>)}</select></label>
     {chosen&&<>
      <p style={{fontSize:13,color:"#60776b"}}>API ID: {credential?.telegramApiId?"등록됨":"미등록"} · API HASH: {credential?.telegramApiHash?"등록됨":"미등록"} · OpenAI: {credential?.openaiApiKey?"등록됨":"미등록"} · 텔레그램 세션: {credential?.telegramSession?"연결됨":"미연결"}</p>
      <label>API 정보 종류<select style={field} value={secretField} onChange={e=>setSecretField(e.target.value as typeof secretField)}>
       <option value="telegramApiId">텔레그램 API ID</option><option value="telegramApiHash">텔레그램 API HASH</option><option value="openaiApiKey">OpenAI API 키</option></select></label>
      <label>값 입력 (저장 후 재표시하지 않습니다)<input style={field} type={secretField==="telegramApiId"?"text":"password"} value={secret}
       onChange={e=>setSecret(e.target.value)} autoComplete="off"/></label>
      <button style={{...button,marginTop:10}} disabled={busy||!secret.trim()}
       onClick={()=>void act({action:"credential",accountId:selected,field:secretField,value:secret}).then(()=>setSecret(""))}>API 정보 저장</button>
      <div style={{marginTop:20}}><TelegramPhoneLogin accountId={selected} onConnected={()=>void refresh()}/></div>
     </>}
    </section>
   </>}
   {tab==="groups"&&<section style={panel}>
    <h2 style={{fontSize:19}}><Users size={19} style={{verticalAlign:"middle"}}/> 텔레그램 그룹 선택</h2>
    <p>계정을 연결하면 참여한 그룹이 자동으로 검색됩니다. 그룹을 소유한 다른 라이선스가 있으면 중복 배정할 수 없습니다.</p>
    <label>계정<select style={field} value={selected} onChange={e=>setSelected(e.target.value)}>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
    <div style={{display:"grid",gap:9,marginTop:15}}>
     {data.discovered.filter(d=>d.accountId===selected).map(d=><div key={d.chatId} style={{border:"1px solid #dae6e0",borderRadius:10,padding:12,display:"flex",justifyContent:"space-between",alignItems:"center",gap:10}}>
      <div><b>{d.title}</b><div style={{fontSize:12,color:"#71867a"}}>{d.chatId}</div></div>
      <button style={button} disabled={busy||data.state.assignments.some(a=>a.accountId===selected&&a.groupId===d.chatId)}
       onClick={()=>void act({action:"group",accountId:selected,chatId:d.chatId})}>{data.state.assignments.some(a=>a.accountId===selected&&a.groupId===d.chatId)?"선택됨":"이 그룹에 배정"}</button>
     </div>)}
     {!data.discovered.some(d=>d.accountId===selected)&&<p style={{color:"#61786d"}}>발견된 그룹이 없습니다. 텔레그램 연결 후 계정을 그룹에 참가시키고 새로고침하세요.</p>}
    </div>
   </section>}
   {tab==="persona"&&<section style={panel}>
    <h2 style={{fontSize:19}}><MessageCircle size={19} style={{verticalAlign:"middle"}}/> 개별 페르소나</h2>
    <label>계정<select style={field} value={selected} onChange={e=>setSelected(e.target.value)}>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
    {chosen&&<div style={{display:"grid",gap:13,marginTop:14}}>
     <label>페르소나 이름<input style={field} value={persona.name} onChange={e=>setPersona({...persona,name:e.target.value})}/></label>
     <label>역할<input style={field} value={persona.role} onChange={e=>setPersona({...persona,role:e.target.value})}/></label>
     <label>말투 / 성향<input style={field} value={persona.style} onChange={e=>setPersona({...persona,style:e.target.value})}/></label>
     <label>관심 주제<input style={field} value={persona.interests} onChange={e=>setPersona({...persona,interests:e.target.value})}/></label>
     <label>발언 빈도<select style={field} value={persona.frequency} onChange={e=>setPersona({...persona,frequency:e.target.value})}>
      <option value="quiet">과묵</option><option value="balanced">보통</option><option value="active">적극</option></select></label>
     <label>개별 프롬프트<textarea style={{...field,minHeight:130,resize:"vertical"}} value={persona.prompt} onChange={e=>setPersona({...persona,prompt:e.target.value})}/></label>
     <button style={button} disabled={busy} onClick={()=>void act({action:"persona",accountId:selected,...persona})}>개별 성격 저장</button>
    </div>}
   </section>}
   {tab==="operation"&&<>
    <section style={panel}>
     <h2 style={{fontSize:19}}><Activity size={19} style={{verticalAlign:"middle"}}/> 그룹 자동 대화 운영</h2>
     <label>그룹 선택<select style={field} value={groupId} onChange={e=>{setGroupId(e.target.value);void refresh(e.target.value).catch(x=>setError(String(x)))}}>
      {groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
     {groupStatus&&<div style={{marginTop:16}}>
      <p><b>작동 상태:</b> {groupStatus.enabled?"작동 중":"정지"} · <b>최대 발언:</b> {groupStatus.settings.maxReplies}회 · <b>예민도:</b> {groupStatus.settings.sensitivityLevel}/10</p>
      {!groupStatus.enabled&&!groupStatus.disclosureConfirmed&&<label style={{display:"flex",alignItems:"flex-start",gap:9,marginBottom:12,fontSize:13}}>
       <input type="checkbox" checked={disclosure} onChange={e=>setDisclosure(e.target.checked)}/>
       AI 참여 계정임을 그룹 공지·계정 프로필에서 이용자가 알 수 있도록 안내했습니다.
      </label>}
      <button style={{...button,background:groupStatus.enabled?"#f5f5f5":"#145c43",color:groupStatus.enabled?"#333":"white"}}
       disabled={busy||(!groupStatus.enabled&&!groupStatus.disclosureConfirmed&&!disclosure)}
       onClick={()=>void act({action:"start",chatId:groupId,enabled:!groupStatus.enabled,disclosureConfirmed:groupStatus.disclosureConfirmed||disclosure})}>{groupStatus.enabled?"작동 정지":"작동 시작"}</button>
      <button style={{...button,marginLeft:10}} disabled={busy}
       onClick={()=>void act({action:"settings",chatId:groupId,settings:{...groupStatus.settings,maxReplies:3,allowFollowups:true,sensitivityLevel:3}})}>티키타카 추천 설정 (최대 3회)</button>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12,marginTop:20}}>
       <label>반응 예민도 (1 적극 ~ 10 관망)<input type="number" style={field} min={1} max={10} value={sensitivity} onChange={e=>setSensitivity(Number(e.target.value))}/></label>
       <label>한 세션 최대 AI 발언 횟수<input type="number" style={field} min={1} max={8} value={maxReplies} onChange={e=>setMaxReplies(Number(e.target.value))}/></label>
      </div>
      <label style={{display:"flex",alignItems:"center",gap:8,marginTop:12}}><input type="checkbox" checked={followups} onChange={e=>setFollowups(e.target.checked)}/> 다른 AI가 직전 의견에 호응하거나 되묻는 후속 대화 허용</label>
      <button style={{...button,marginTop:12}} disabled={busy||sensitivity<1||sensitivity>10||maxReplies<1||maxReplies>8}
       onClick={()=>void act({action:"settings",chatId:groupId,settings:{...groupStatus.settings,
        maxReplies,sensitivityLevel:sensitivity,allowFollowups:followups,minReplies:Math.min(groupStatus.settings.minReplies,maxReplies)}})}>이 그룹 대화 설정 저장</button>
     </div>}
     {!groups.length&&<p style={{color:"#64786b"}}>그룹 배정부터 진행하세요.</p>}
    </section>
    <section style={panel}>
     <h2 style={{fontSize:19,marginTop:0}}>대화 엔진 학습·개선 탐색</h2>
     <p style={{color:"#657c70"}}>최근 대화 기록에서 반복되는 침묵, 1턴 종료, 품질 검수와 전송 실패를 분석해 개선 후보를 보고합니다. 운영 설정은 자동으로 변경하지 않습니다.</p>
     <a href="/tenant/learning" style={{...button,display:"inline-block",textDecoration:"none",background:"#176e51",color:"#fff"}}>개선점 탐색 및 보고서 보기</a>
    </section>
    {groupId&&data.activity&&<section style={panel}>
     <h2 style={{fontSize:19}}>최근 텔레그램 대화 및 AI 판단</h2>
     <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:18}}>
      <div><h3 style={{fontSize:15}}>수신된 실제 그룹 메시지</h3>
       {data.activity.messages?.slice(-10).map((m,i)=><div key={i} style={{borderBottom:"1px solid #edf1ef",padding:"9px 0"}}>
        <strong>{m.sender_name}</strong><div style={{fontSize:13,whiteSpace:"pre-wrap"}}>{m.body}</div></div>)}
       {!data.activity.messages?.length&&<p>아직 수신된 메시지가 없습니다.</p>}
      </div>
      <div><h3 style={{fontSize:15}}>AI 발언 / 전송 결과</h3>
       {data.activity.outbox?.slice(0,10).map((o,i)=><div key={i} style={{borderBottom:"1px solid #edf1ef",padding:"9px 0"}}>
        <strong>{o.account_id}</strong> <small>{o.status}</small><div style={{fontSize:13,whiteSpace:"pre-wrap"}}>{o.body}</div></div>)}
       {!data.activity.outbox?.length&&<p>아직 전송 내역이 없습니다.</p>}
      </div>
      <div><h3 style={{fontSize:15}}>중앙 디렉터 판단</h3>
       {data.activity.decisions?.slice(0,10).map((d,i)=><div key={i} style={{borderBottom:"1px solid #edf1ef",padding:"9px 0"}}>
        <b>{d.decision} · {d.turn_step}턴</b><div style={{fontSize:13}}>{d.reason}</div></div>)}
       {!data.activity.decisions?.length&&<p>아직 판단 기록이 없습니다.</p>}
      </div>
     </div>
    </section>}
    <section style={panel}>
     <h2 style={{fontSize:19}}><KeyRound size={19} style={{verticalAlign:"middle"}}/> 내 그룹 마스터 프롬프트</h2>
     <p style={{color:"#657c70"}}>기본 대화 엔진과 개별 계정 페르소나는 유지하면서 그룹의 운영 지침을 지정합니다.</p>
     <textarea style={{...field,minHeight:180,resize:"vertical"}} value={master} onChange={e=>setMaster(e.target.value)} placeholder="그룹 운영 원칙"/>
     <button style={{...button,marginTop:12}} disabled={busy} onClick={()=>void act({action:"master",prompt:master})}>마스터 지침 저장</button>
    </section>
   </>}
  </>}
 </main>;
}
