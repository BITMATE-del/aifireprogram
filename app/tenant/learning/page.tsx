"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import "../../workspace.css";

type Group={id:string;name:string};
type Stats={periodDays:number;totalSessions:number;oneTurnSessions:number;threePlusSessions:number;fourPlusSessions:number;delivered:number;failed:number;directorSilent:number;qualityRejected:number;eligibleMissing:number};
type Finding={id:string;severity:"high"|"medium"|"low";title:string;evidence:string;recommendation:string;requiresApproval:true};
type Report={generatedAt:string;periodDays:number;stats:Stats;findings:Finding[];changes:string[];automaticChanges:false};
type Snapshot={id:string;generatedAt:string;periodDays:number;stats:Stats;findings:{id:string;title:string;severity:string}[]};
const style={background:"#fff",border:"1px solid #dbe6df",borderRadius:12,padding:18,marginTop:15};
export default function LearningPage(){
 const [groups,setGroups]=useState<Group[]>([]),[group,setGroup]=useState(""),[days,setDays]=useState(7);
 const [report,setReport]=useState<Report|null>(null),[history,setHistory]=useState<Snapshot[]>([]);
 const [loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState("");
 useEffect(()=>{
  fetch("/api/tenant-engine",{cache:"no-store"}).then(r=>r.json()).then(data=>{
   if(!Array.isArray(data?.state?.groups))throw Error(data?.error||"그룹 조회에 실패했습니다");
   setGroups(data.state.groups);setGroup(data.state.groups[0]?.id||"");
  }).catch(e=>setError(e instanceof Error?e.message:"그룹 조회 오류"));
 },[]);
 useEffect(()=>{
  if(!group)return;
  let active=true;
  setLoading(true);setError("");setReport(null);
  fetch("/api/learning-report?chatId="+encodeURIComponent(group)+"&days="+days,{cache:"no-store"})
   .then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error||"분석 조회 실패");return d})
   .then(d=>{if(active){setReport(d.current);setHistory(d.history||[])}})
   .catch(e=>{if(active)setError(e instanceof Error?e.message:"학습 분석 오류")})
   .finally(()=>{if(active)setLoading(false)});
  return ()=>{active=false};
 },[group,days]);
 async function analyze(){
  if(!group||saving)return;setSaving(true);setError("");
  try{
   const r=await fetch("/api/learning-report",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chatId:group,days})});
   const d=await r.json();if(!r.ok)throw Error(d.error||"탐색 실패");
   setReport(d.report);
   setHistory(old=>[{id:String(d.id),generatedAt:d.report.generatedAt,periodDays:days,stats:d.report.stats,findings:d.report.findings},...old].slice(0,24));
  }catch(e){setError(e instanceof Error?e.message:"탐색 실패")}
  finally{setSaving(false)}
 }
 const stat=report?.stats;
 return <main style={{maxWidth:960,margin:"0 auto",padding:"24px 16px 72px",fontFamily:"system-ui",color:"#1b382e"}}>
  <Link href="/tenant" style={{color:"#18674a"}}>← 운영센터</Link>
  <h1 style={{fontSize:27,marginBottom:8}}>대화 엔진 학습·개선 탐색</h1>
  <p style={{color:"#64776b",lineHeight:1.7}}>실제 대화 기록을 분석해 반복되는 중단 원인과 개선 후보를 탐색합니다. 결과를 저장하면 다음 분석에서 이전 기록과 비교할 수 있습니다. AI 모델이나 운영 설정은 자동 수정되지 않습니다.</p>
  <section style={style}>
   <div style={{display:"flex",gap:12,flexWrap:"wrap",alignItems:"end"}}>
    <label style={{flex:"2 1 220px"}}>그룹 선택
     <select value={group} onChange={e=>setGroup(e.target.value)} style={{display:"block",width:"100%",padding:11,borderRadius:8,marginTop:5}}>
      {groups.map(g=><option value={g.id} key={g.id}>{g.name}</option>)}
     </select>
    </label>
    <label style={{flex:"1 1 100px"}}>분석 기간
     <select value={days} onChange={e=>setDays(Number(e.target.value))} style={{display:"block",width:"100%",padding:11,borderRadius:8,marginTop:5}}>
      {[7,14,30].map(n=><option key={n} value={n}>최근 {n}일</option>)}
     </select>
    </label>
    <button disabled={!group||saving||loading} onClick={()=>void analyze()}
     style={{padding:"11px 18px",background:"#176e51",border:0,borderRadius:8,color:"#fff",cursor:"pointer"}}>
     {saving?"탐색 중...":"개선점 탐색 및 기록"}
    </button>
   </div>
  </section>
  {error&&<p role="alert" style={{color:"#b42318",marginTop:15}}>{error}</p>}
  {loading?<p>최근 운영 기록을 조회하고 있습니다</p>:report&&<>
   <section style={style}>
    <h2 style={{fontSize:19,marginTop:0}}>운영 지표 · 최근 {report.periodDays}일</h2>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:9}}>
     {([
      ["전체 세션",stat?.totalSessions||0],
      ["1턴 종료",stat?.oneTurnSessions||0],
      ["3턴 이상",stat?.threePlusSessions||0],
      ["4턴 이상",stat?.fourPlusSessions||0],
      ["정상 전송",stat?.delivered||0],
      ["전송 실패",stat?.failed||0]
     ] as const).map(([title,val])=><div key={title} style={{background:"#f3f7f5",padding:11,borderRadius:9}}>
      <div style={{fontSize:12,color:"#6a8074"}}>{title}</div><b style={{fontSize:23}}>{val}</b>
     </div>)}
    </div>
   </section>
   <section style={style}>
    <h2 style={{fontSize:19,marginTop:0}}>개선 가능점 탐색 결과</h2>
    {report.findings.map(f=><div key={f.id} style={{padding:"13px 0",borderBottom:"1px solid #e7eeea"}}>
     <strong>{f.title}</strong> <span style={{color:f.severity==="high"?"#ad462c":"#668074",fontSize:12}}>({f.severity==="high"?"우선 점검":f.severity==="medium"?"개선 후보":"모니터링"})</span>
     <p style={{fontSize:13,margin:"6px 0"}}><b>관찰 근거</b> · {f.evidence}</p>
     <p style={{fontSize:13,color:"#587064",margin:"6px 0"}}><b>개선 제안</b> · {f.recommendation}</p>
    </div>)}
   </section>
   <section style={style}>
    <h2 style={{fontSize:19,marginTop:0}}>지난 탐색 대비</h2>
    {report.changes.map((line,i)=><p key={i} style={{fontSize:14}}>{line}</p>)}
   </section>
  </>}
  <section style={style}>
   <h2 style={{fontSize:19,marginTop:0}}>이전 탐색 기록</h2>
   {!history.length?<p style={{color:"#718477"}}>아직 저장된 보고서가 없습니다</p>:
    history.map(item=><div key={item.id} style={{padding:"8px 0",borderBottom:"1px solid #edf1ef",fontSize:13}}>
     {new Date(item.generatedAt).toLocaleString("ko-KR")} · {item.periodDays}일 · 전체 {item.stats.totalSessions}건 · 개선 후보 {item.findings.length}건
    </div>)}
  </section>
  <p style={{fontSize:13,color:"#698074",lineHeight:1.7}}>이 시스템은 저장된 실행 기록의 통계적 경향을 평가합니다. 실제 메시지 내용의 자연스러움과 수익 사실은 자동으로 검증되지 않으며, 개선은 관리자 승인 후 별도로 진행합니다.</p>
 </main>;
}
