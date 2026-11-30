"use client";
import {useEffect,useState} from "react";
import {BookOpen,Save} from "lucide-react";
import {MASTER_PROMPT_LIMIT,parseMasterPrompt} from "../lib/master-persona";
import {MASTER_DETAILED_PROMPT,effectiveMasterPrompt,isLegacyCompactMaster} from "../lib/master-detailed";
export default function UnifiedPersonaEditor({value,onSave}:{value:string;onSave:(prompt:string)=>void}){
 const [draft,setDraft]=useState("");
 const [notice,setNotice]=useState("");
 useEffect(()=>{
  // Existing combined prompts are displayed as master-only rules, never erased from server until saved.
  const parsed=value.includes("[계정:")?parseMasterPrompt(value):null;
  const original=parsed&&parsed.profiles.length?parsed.rules:value;
  setDraft(effectiveMasterPrompt(original));
  setNotice(parsed&&parsed.profiles.length?"기존 통합 프롬프트에서는 공통 규칙만 가져왔습니다. 개별 설정은 별도로 유지됩니다.":isLegacyCompactMaster(value)?"이전의 축약된 기본값을 상세 마스터 규칙으로 확장해 표시합니다. 별도 사용자 수정 내용은 보존됩니다.":"");
 },[value]);
 function commit(){
  const input=draft.trim();
  if(!input){setNotice("마스터 운영 규칙을 먼저 입력하세요.");return;}
  if(/^\[계정:\s*/m.test(input)){setNotice("마스터에는 계정별 설정을 넣지 마세요. 개별 프롬프트에서 작성하세요.");return;}
  onSave(input);
  setNotice("마스터 규칙을 저장했습니다. 개별 페르소나 설정은 변경되지 않습니다.");
 }
 return <div className="nxUnifiedPromptEditor">
  <div className="nxEditorTop"><span className="nxAvatar"><BookOpen size={20}/></span><div><strong>마스터 프롬프트</strong><small>15개 영역의 상세 대화 판단·발언 검수·기억·전송 운영 규칙입니다. 개별 성격은 별도로 유지됩니다.</small></div></div>
  <div className="nxUnifiedPromptMeta"><span>중앙 대화 디렉터 운영 규칙</span><button type="button" onClick={()=>{setDraft(MASTER_DETAILED_PROMPT);setNotice("상세 마스터 운영 규칙을 불러왔습니다. 현재 편집 중인 텍스트를 대체합니다. 저장 버튼으로 반영하세요.");}}>상세 운영 규칙 불러오기</button></div>
  <label className="nxPersonaPromptLabel">마스터 프롬프트
   <textarea className="nxPersonaPrompt nxUnifiedPromptTextarea" value={draft} onChange={e=>setDraft(e.target.value)} rows={22} maxLength={MASTER_PROMPT_LIMIT} placeholder="AI 발언 여부, 순서, 중복 방지, 인간 대화 우선 등 공통 운영 규칙만 작성하세요."/>
   <small className="nxPersonaPromptCount">{draft.length.toLocaleString("ko-KR")} / {MASTER_PROMPT_LIMIT.toLocaleString("ko-KR")}자</small>
  </label>
  <div className="nxEditorActions"><button type="button" className="nxPrimary" onClick={commit} disabled={!draft.trim()}><Save size={16}/> 마스터 프롬프트 저장</button></div>
  {notice&&<p className="nxEditorMessage" role="status">{notice}</p>}
  <p className="nxTip">마스터 = 발언 판단·대화 정책, 개별 프롬프트 = 계정의 성격·말투·관심사. 두 설정은 독립적으로 저장하며 AI 엔진에서 함께 적용합니다.</p>
 </div>;
}
