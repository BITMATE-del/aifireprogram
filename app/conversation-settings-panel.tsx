"use client";
import {useEffect,useState} from "react";
import {Settings2,Save,RotateCcw,ChevronDown,ChevronUp} from "lucide-react";
import {ConversationSettings,DEFAULT_CONVERSATION_SETTINGS} from "../lib/conversation-settings";

const defaults=DEFAULT_CONVERSATION_SETTINGS;
type Props={chatId:string;settings?:ConversationSettings;onSaved:()=>Promise<void>|void};
const rowStyle={display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:12};
export default function ConversationSettingsPanel({chatId,settings,onSaved}:Props){
 const [expanded,setExpanded]=useState(false);
 const [draft,setDraft]=useState<ConversationSettings>(defaults);
 const [saving,setSaving]=useState(false);
 const [notice,setNotice]=useState("");
 const settingsSignature=JSON.stringify(settings||defaults);
 useEffect(()=>{setDraft(settings||defaults);setNotice("");},[chatId,settingsSignature]);
 const update=<K extends keyof ConversationSettings>(key:K,value:ConversationSettings[K])=>setDraft(old=>({...old,[key]:value}));
 const field=(title:string,key:keyof ConversationSettings,min:number,max:number,suffix="초")=>
  <label style={{display:"grid",gap:6}} key={key}><span>{title}</span><input type="number" min={min} max={max} step={1}
   value={draft[key] as number} onChange={e=>update(key,Number(e.target.value) as never)}/><small style={{color:"var(--muted,#68767b)"}}>허용 범위 {min}~{max}{suffix}</small></label>;
 async function save(){
  if(draft.minReplies>draft.maxReplies){setNotice("최소 반응 인원은 최대 인원보다 클 수 없습니다.");return;}
  if(draft.autoMinSeconds>draft.autoMaxSeconds){setNotice("자동 텀의 최소 시간은 최대 시간보다 클 수 없습니다.");return;}
  setSaving(true);setNotice("");
  try{
   const r=await fetch("/api/auto-conversation",{method:"PUT",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({chatId,settings:draft})});
   const data=await r.json();
   if(!r.ok)throw Error(data.error||"설정 저장 실패");
   setNotice("저장했습니다. 다음 대화 판단부터 설정이 적용됩니다.");
   await onSaved();
  }catch(e){setNotice(e instanceof Error?e.message:"저장 실패");}
  finally{setSaving(false);}
 }
 return <section className="nxPanel" style={{marginTop:16}}>
  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
   <div style={{display:"flex",alignItems:"center",gap:9}}><Settings2 size={18}/><div><strong>프로그램 세부설정</strong><div style={{fontSize:12,opacity:0.75}}>이 그룹에만 적용 · 기본 추천값 제공</div></div></div>
   <button type="button" onClick={()=>setExpanded(x=>!x)}>{expanded?<ChevronUp size={16}/>:<ChevronDown size={16}/>} {expanded?"설정 접기":"설정 변경"}</button>
  </div>
  <p className="nxTip">한 대화 최소 {draft.minReplies}명 · 최대 {draft.maxReplies}명 · {draft.timingMode==="auto"?`자동 ${draft.autoMinSeconds}~${draft.autoMaxSeconds}초`:`고정 ${draft.fixedDelaySeconds}초`} · 필요 없는 발언은 생략</p>
  {expanded&&<div style={{display:"grid",gap:18,marginTop:16}}>
   <div><strong>1. 한 대화에 참여할 인원</strong>
    <p className="nxTip">최소 인원은 참여 목표이며, 적절한 답변이 없으면 실제 발언은 0명일 수 있습니다. 최대 인원은 엄격하게 제한합니다.</p>
    <div style={rowStyle}>{field("최소 반응 인원","minReplies",0,8,"명")}{field("최대 반응 인원","maxReplies",1,8,"명")}</div>
   </div>
   <div><strong>2. 답변 텀 설정</strong>
    <p className="nxTip">자동은 설정 범위에서 간격을 달리하고, 고정은 동일한 간격을 유지합니다. 새 사람이 말하면 예약된 답변은 취소됩니다.</p>
    <label style={{display:"grid",gap:6,marginTop:8}}>대화 텀 방식
     <select value={draft.timingMode} onChange={e=>update("timingMode",e.target.value as "auto"|"fixed")}>
      <option value="auto">자동 텀 (추천)</option><option value="fixed">고정 주기</option>
     </select></label>
    <div style={{...rowStyle,marginTop:10}}>
    {draft.timingMode==="auto"?<>{field("자동 최소 간격","autoMinSeconds",10,600)}{field("자동 최대 간격","autoMaxSeconds",10,600)}</>:field("고정 발언 간격","fixedDelaySeconds",10,600)}
    </div>
   </div>
   <div><strong>3. 관찰 시간과 반응 간격</strong>
    <div style={{...rowStyle,marginTop:10}}>
     {field("처음 메시지 관찰","observeSeconds",5,90)}
     {field("메시지 유효 시간","expirySeconds",60,900)}
     {field("새 대화 간 최소 간격","groupCooldownSeconds",30,3600)}
    </div>
   </div>
   <div><strong>4. AI 간 후속 의견</strong>
    <label style={{display:"flex",alignItems:"center",gap:10,marginTop:10}}>
     <input type="checkbox" checked={draft.allowFollowups} onChange={e=>update("allowFollowups",e.target.checked)}/>
     <span>실질적으로 새로운 의견이 있을 때 다른 AI의 후속 발언 허용</span>
    </label>
    <p className="nxTip">끄면 첫 번째 AI의 발언 후 세션이 종료됩니다. 켜더라도 무의미한 연속 반응은 하지 않습니다.</p>
   </div>
   <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
    <button type="button" className="nxPrimary" disabled={saving} onClick={()=>void save()}><Save size={16}/>{saving?"저장 중":"이 그룹 설정 저장"}</button>
    <button type="button" disabled={saving} onClick={()=>{setDraft({...defaults});setNotice("추천값을 불러왔습니다. 적용하려면 저장하세요.");}}><RotateCcw size={16}/> 추천값 복원</button>
   </div>
   {notice&&<p className="nxEditorMessage" role="status">{notice}</p>}
  </div>}
 </section>;
}
