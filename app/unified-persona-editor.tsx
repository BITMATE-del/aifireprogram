"use client";
import {useEffect,useMemo,useState} from "react";
import {BookOpen,Save} from "lucide-react";
import {createMasterPrompt,MASTER_PROMPT_LIMIT,parseMasterPrompt} from "../lib/master-persona";

type Account={id:string;name:string};
export default function UnifiedPersonaEditor({accounts,value,onSave}:{accounts:Account[];value:string;onSave:(prompt:string)=>void}){
 const [draft,setDraft]=useState(value||"");
 const [notice,setNotice]=useState("");
 useEffect(()=>{setDraft(value||"");setNotice("")},[value]);
 const parsed=useMemo(()=>draft?parseMasterPrompt(draft):null,[draft]);
 const bound=new Set(parsed?.profiles.map(x=>x.accountId)||[]);
 const missing=accounts.filter(a=>!bound.has(a.id));
 const unknown=(parsed?.profiles||[]).filter(p=>!accounts.some(a=>a.id===p.accountId));
 function save(){
  const input=draft.trim();
  if(!input){setNotice("먼저 통합 대화 프롬프트를 작성하세요.");return;}
  const data=parseMasterPrompt(input);
  if(data.errors.length){setNotice(data.errors[0]);return;}
  const absent=accounts.filter(a=>!data.profiles.some(p=>p.accountId===a.id));
  if(absent.length){setNotice("프롬프트에 빠진 계정: "+absent.slice(0,4).map(a=>a.name).join(", "));return;}
  onSave(input);
  setNotice("통합 대화 프롬프트를 반영했습니다. 서버 자동 저장 후 실제 디렉터에서 사용됩니다.");
 }
 function starter(){
  if(draft.trim()&&draft!==value&&!confirm("현재 수정 중인 내용 대신 6인 예시를 불러올까요?"))return;
  setDraft(createMasterPrompt(accounts));
  setNotice("현재 계정 ID를 연결한 초안을 생성했습니다. 인물 설명을 수정한 뒤 저장하세요.");
 }
 return <div className="nxUnifiedPromptEditor">
  <div className="nxEditorTop"><span className="nxAvatar"><BookOpen size={20}/></span><div><strong>통합 대화 프롬프트</strong><small>공통 규칙과 모든 계정의 페르소나를 한 곳에서 작성합니다.</small></div></div>
  <div className="nxUnifiedPromptMeta">
   <span>등록 계정 {accounts.length}개</span>
   <span>프롬프트에 연결된 계정 {accounts.length-missing.length}개</span>
   <button type="button" onClick={starter}>6인 예시로 작성</button>
  </div>
  <label className="nxPersonaPromptLabel">통합 프롬프트
   <textarea className="nxPersonaPrompt nxUnifiedPromptTextarea" value={draft} onChange={e=>setDraft(e.target.value)} maxLength={MASTER_PROMPT_LIMIT} rows={26}
     placeholder={"그룹 전체 대화 규칙을 적으세요.\n\n[계정: 실제계정ID]\n이름: 윤미정\n성격과 대화 습관: ...\n\n[계정: 다음계정ID]\n이름: 김태훈\n성격과 대화 습관: ..."}/>
   <small className="nxPersonaPromptCount">{draft.length.toLocaleString("ko-KR")} / {MASTER_PROMPT_LIMIT.toLocaleString("ko-KR")}자</small>
  </label>
  {missing.length>0&&<p className="nxUnifiedPromptWarning">아직 연결 설명이 없는 계정: {missing.slice(0,8).map(a=>a.name).join(", ")}{missing.length>8?" 외 "+(missing.length-8)+"개":""}</p>}
  {unknown.length>0&&<p className="nxUnifiedPromptWarning">현재 등록되지 않은 계정 ID: {unknown.slice(0,4).map(a=>a.accountId).join(", ")}</p>}
  {parsed?.errors.length? <p className="nxUnifiedPromptWarning">{parsed.errors[0]}</p>:null}
  <div className="nxEditorActions"><button className="nxPrimary" type="button" onClick={save} disabled={!accounts.length||!draft.trim()||!!parsed?.errors.length||missing.length>0}><Save size={16}/> 통합 프롬프트 저장</button></div>
  {notice&&<p className="nxEditorMessage" role="status">{notice}</p>}
  <p className="nxTip">[계정: ...] 줄은 실제 등록된 계정 ID와 정확히 같아야 합니다. 그룹 배정과 기존 계정의 관망 여부는 유지됩니다. 발언 선택은 중앙 디렉터가 판단하며 AI 계정임을 알 수 있도록 운영합니다.</p>
 </div>;
}
