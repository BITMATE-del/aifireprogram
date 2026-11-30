"use client";
import {useEffect,useState} from "react";
import {Save,UserRound} from "lucide-react";

type Account={id:string;name:string};
type Persona={id:string;name:string;role:string;style:string;risk:number;frequency?:"quiet"|"balanced"|"active";responseMode?:"reactive"|"balanced"|"independent";interests?:string;prompt?:string};
type Assignment={accountId:string;groupId:string;personaId:string;mode:"member"|"expert"|"observer"};
export default function IndividualPromptEditor({account,people,assignments,onSave}:{account:Account|null;people:Persona[];assignments:Assignment[];onSave:(accountId:string,detail:{name:string;prompt:string})=>void}){
 const accountId=account?.id||"";
 const assigned=assignments.find(a=>a.accountId===accountId);
 const existing=people.find(p=>p.id==="account-global-"+accountId)||people.find(p=>p.id===assigned?.personaId);
 const [name,setName]=useState("");
 const [draft,setDraft]=useState("");
 const [notice,setNotice]=useState("");
 useEffect(()=>{setName(existing?.name||account?.name||"");setDraft(existing?.prompt||"");setNotice("");},[accountId,existing?.id]);
 if(!account)return <div className="nxEmpty">왼쪽에서 계정을 선택하면 해당 계정의 개별 프롬프트를 수정할 수 있습니다.</div>;
 function commit(){
  if(!name.trim()||!draft.trim()){setNotice("이름과 개별 프롬프트를 입력해 주세요.");return;}
  onSave(accountId,{name:name.trim(),prompt:draft.trim()});
  setNotice("이 계정의 개별 프롬프트를 반영했습니다. 서버 자동 저장 후 대화에 적용됩니다.");
 }
 return <div className="nxUnifiedPromptEditor" key={accountId}>
  <div className="nxEditorTop"><span className="nxAvatar"><UserRound size={20}/></span><div><strong>개별 프롬프트 · {account.name}</strong><small>이 계정의 성격과 말투만 설정합니다. 마스터 프롬프트는 변경되지 않습니다.</small></div></div>
  <label>표시 이름<input value={name} onChange={e=>setName(e.target.value)} maxLength={60}/></label>
  <label className="nxPersonaPromptLabel">이 계정만의 대화 프롬프트
   <textarea className="nxPersonaPrompt nxUnifiedPromptTextarea" value={draft} onChange={e=>setDraft(e.target.value)} rows={19} maxLength={4000}
    placeholder={"예시:\n성격: 신중하고 말수가 적으며 근거가 생길 때만 의견을 냅니다.\n말투: 자연스러운 한국어 존댓말, 짧고 담백한 문장.\n관심사: 반도체와 기업 실적.\n대화 습관: 이미 누군가 답했다면 같은 내용을 반복하지 않습니다.\n피할 표현: 무조건 수익, 허위 투자 경험."}/>
   <small className="nxPersonaPromptCount">{draft.length.toLocaleString("ko-KR")} / 4,000자</small>
  </label>
  <div className="nxEditorActions"><button type="button" className="nxPrimary" onClick={commit} disabled={!name.trim()||!draft.trim()}><Save size={16}/> 이 계정 프롬프트 저장</button></div>
  {notice&&<p className="nxEditorMessage" role="status">{notice}</p>}
  <p className="nxTip">다른 계정의 프롬프트나 관망/참여 역할을 변경하지 않습니다. 마스터 운영 규칙보다 이 계정의 말투·성격을 구체화하는 용도입니다.</p>
 </div>;
}
