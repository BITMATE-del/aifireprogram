"use client";
import {useEffect,useState} from "react";
import {BookOpen,Save} from "lucide-react";
import {MASTER_PROMPT_LIMIT,parseMasterPrompt} from "../lib/master-persona";
const starter=[
 "# 마스터 대화 디렉터 운영 규칙",
 "실제 회원의 대화를 최우선으로 하고, 추가 정보가 필요할 때에만 AI 계정 하나가 발언합니다.",
 "발언할 충분한 이유가 없다면 SILENT를 선택합니다.",
 "계정별 성격·말투·관심사는 각 계정의 개별 프롬프트를 따릅니다. 마스터에 개별 인물 설정을 작성하지 않습니다.",
 "동일 텔레그램 계정의 연속 발언을 금지하고 AI 간 후속 대화는 필요한 경우에만 최대 3턴으로 제한합니다.",
 "새로운 실제 회원 발언이 도착하면 예약된 AI 간 대화를 취소하고 문맥을 다시 판단합니다.",
 "한국어 존댓말을 사용하고, 불필요한 맞장구·반복·상투적인 감사 표현을 줄입니다.",
 "확인되지 않은 시세·거래 경험·수익률을 만들지 않습니다. 투자 수익을 보장하지 않습니다.",
 "AI 참여 계정은 AI로 식별 가능해야 합니다."
].join("\n");
export default function UnifiedPersonaEditor({value,onSave}:{value:string;onSave:(prompt:string)=>void}){
 const [draft,setDraft]=useState("");
 const [notice,setNotice]=useState("");
 useEffect(()=>{
  // Existing combined prompts are displayed as master-only rules, never erased from server until saved.
  const parsed=value.includes("[계정:")?parseMasterPrompt(value):null;
  setDraft(parsed&&parsed.profiles.length?parsed.rules:value);
  setNotice(parsed&&parsed.profiles.length?"기존 통합 프롬프트의 공통 규칙만 표시합니다. 개별 설정은 별도 계정 화면에서 관리하세요.":"");
 },[value]);
 function commit(){
  const input=draft.trim();
  if(!input){setNotice("마스터 운영 규칙을 먼저 입력하세요.");return;}
  if(/^\[계정:\s*/m.test(input)){setNotice("마스터에는 계정별 설정을 넣지 마세요. 개별 프롬프트에서 작성하세요.");return;}
  onSave(input);
  setNotice("마스터 규칙을 저장했습니다. 개별 페르소나 설정은 변경되지 않습니다.");
 }
 return <div className="nxUnifiedPromptEditor">
  <div className="nxEditorTop"><span className="nxAvatar"><BookOpen size={20}/></span><div><strong>마스터 프롬프트</strong><small>전체 그룹의 발언 판단·대화 제어 규칙만 관리합니다. 개별 성격은 별도입니다.</small></div></div>
  <div className="nxUnifiedPromptMeta"><span>중앙 대화 디렉터 운영 규칙</span><button type="button" onClick={()=>{setDraft(starter);setNotice("마스터 운영 규칙 초안을 불러왔습니다. 저장 버튼으로 반영하세요.");}}>운영 규칙 예시 불러오기</button></div>
  <label className="nxPersonaPromptLabel">마스터 프롬프트
   <textarea className="nxPersonaPrompt nxUnifiedPromptTextarea" value={draft} onChange={e=>setDraft(e.target.value)} rows={22} maxLength={MASTER_PROMPT_LIMIT} placeholder="AI 발언 여부, 순서, 중복 방지, 인간 대화 우선 등 공통 운영 규칙만 작성하세요."/>
   <small className="nxPersonaPromptCount">{draft.length.toLocaleString("ko-KR")} / {MASTER_PROMPT_LIMIT.toLocaleString("ko-KR")}자</small>
  </label>
  <div className="nxEditorActions"><button type="button" className="nxPrimary" onClick={commit} disabled={!draft.trim()}><Save size={16}/> 마스터 프롬프트 저장</button></div>
  {notice&&<p className="nxEditorMessage" role="status">{notice}</p>}
  <p className="nxTip">마스터 = 발언 판단·대화 정책, 개별 프롬프트 = 계정의 성격·말투·관심사. 두 설정은 독립적으로 저장하며 AI 엔진에서 함께 적용합니다.</p>
 </div>;
}
