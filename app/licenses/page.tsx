"use client";
import {useEffect,useState} from "react";
import {KeyRound,Plus,ShieldCheck,Copy,PowerOff,RotateCcw} from "lucide-react";
type License={id:string;label:string;notes:string;status:"active"|"paused"|"revoked";expires_at:string;created_at:string;last_used_at:string|null;max_accounts:number};
export default function LicensesPage(){
 const [items,setItems]=useState<License[]>([]);
 const [label,setLabel]=useState(""),[notes,setNotes]=useState("");
 const [days,setDays]=useState(30),[maxAccounts,setMaxAccounts]=useState(5);
 const [issued,setIssued]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 async function refresh(){const r=await fetch("/api/licenses",{cache:"no-store"});const j=await r.json();if(!r.ok)throw Error(j.error||"조회 실패");setItems(j.licenses||[])}
 useEffect(()=>{void refresh().catch(e=>setError(String(e)))},[]);
 async function issue(){
  setBusy(true);setError("");setIssued("");
  try{
   const r=await fetch("/api/licenses",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({label,notes,days,maxAccounts})});
   const j=await r.json();if(!r.ok)throw Error(j.error||"발급 실패");
   setIssued(j.code);setLabel("");setNotes("");await refresh();
  }catch(e){setError(e instanceof Error?e.message:"발급 실패")}finally{setBusy(false)}
 }
 async function change(id:string,action:"pause"|"activate"|"extend"|"revoke"){
  if(action==="revoke"&&!confirm("회수된 라이선스는 복구할 수 없습니다. 회수할까요?"))return;
  setBusy(true);setError("");
  try{
   const r=await fetch("/api/licenses",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,action,days:30})});
   const j=await r.json();if(!r.ok)throw Error(j.error||"변경 실패");await refresh();
  }catch(e){setError(e instanceof Error?e.message:"변경 실패")}finally{setBusy(false)}
 }
 const panel:React.CSSProperties={border:"1px solid #dbe5e0",borderRadius:15,padding:20,background:"#fff"};
 const input:React.CSSProperties={padding:12,border:"1px solid #ccd7d2",borderRadius:8,width:"100%",boxSizing:"border-box",fontSize:14};
 const btn:React.CSSProperties={border:"1px solid #ccd7d2",borderRadius:9,padding:"10px 14px",background:"#fff",cursor:"pointer",fontWeight:600};
 return <main style={{maxWidth:1080,margin:"32px auto",padding:16,color:"#19392f",fontFamily:"system-ui"}}>
  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:10}}>
   <div><h1 style={{fontSize:27,marginBottom:5}}>총관리자 · 라이선스 센터</h1><p style={{opacity:.7}}>발급 · 기간 연장 · 일시정지 · 회수는 총관리자 계정에서만 가능합니다.</p></div>
   <a href="/" style={{color:"#117a52"}}>기존 운영센터로 이동</a>
  </div>
  <section style={{...panel,marginTop:22}}>
   <h2 style={{fontSize:19,display:"flex",gap:8,alignItems:"center"}}><KeyRound size={20}/> 신규 라이선스 발급</h2>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12,marginTop:16}}>
    <label>이용자 / 업체명<input style={input} placeholder="업체명 또는 사용자명" value={label} onChange={e=>setLabel(e.target.value)}/></label>
    <label>사용 기간 (일)<input style={input} type="number" min={1} max={3650} value={days} onChange={e=>setDays(Number(e.target.value))}/></label>
    <label>텔레그램 계정 한도<input style={input} type="number" min={1} max={100} value={maxAccounts} onChange={e=>setMaxAccounts(Number(e.target.value))}/></label>
   </div>
   <label style={{display:"block",marginTop:14}}>메모 (총관리자용)<input style={input} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="발급 목적, 담당자 등"/></label>
   <button style={{...btn,marginTop:15,background:"#145c43",color:"white"}} onClick={()=>void issue()} disabled={busy||!label.trim()}><Plus size={16} style={{verticalAlign:"middle"}}/> 라이선스 발급</button>
   {issued&&<div style={{background:"#ecfdf5",border:"1px solid #86c7ae",borderRadius:10,padding:16,marginTop:15}}>
    <strong>발급 완료 — 사용권 코드 (이번 화면에서만 확인 가능)</strong>
    <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap",marginTop:10}}><code style={{overflowWrap:"anywhere",fontSize:15}}>{issued}</code><button style={btn} onClick={()=>void navigator.clipboard.writeText(issued)}><Copy size={14}/> 복사</button></div>
    <p style={{fontSize:12}}>이 코드를 이용자에게 안전하게 전달하세요. 서버에는 원문 코드를 저장하지 않아 다시 조회할 수 없습니다. 이용자 로그인: /license</p>
   </div>}
  </section>
  {error&&<p role="alert" style={{color:"#b91c1c"}}>{error}</p>}
  <section style={{...panel,marginTop:18}}>
   <h2 style={{fontSize:19}}><ShieldCheck size={20} style={{verticalAlign:"middle"}}/> 발급 현황 ({items.length})</h2>
   <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",marginTop:12,textAlign:"left",fontSize:14}}>
    <thead><tr>{["이용자","상태","만료일","계정 한도","최근 로그인","관리"].map(x=><th key={x} style={{padding:11,borderBottom:"2px solid #dce7e1"}}>{x}</th>)}</tr></thead>
    <tbody>{items.map(x=><tr key={x.id} style={{borderBottom:"1px solid #ecf2ee"}}>
     <td style={{padding:11}}><b>{x.label}</b>{x.notes&&<div style={{fontSize:12,opacity:.65}}>{x.notes}</div>}</td>
     <td style={{padding:11}}>{x.status==="revoked"?"회수":x.status==="paused"?"정지":new Date(x.expires_at)<new Date()?"만료":"사용 중"}</td>
     <td style={{padding:11}}>{new Date(x.expires_at).toLocaleDateString("ko-KR")}</td>
     <td style={{padding:11}}>{x.max_accounts}</td>
     <td style={{padding:11}}>{x.last_used_at?new Date(x.last_used_at).toLocaleDateString("ko-KR"):"없음"}</td>
     <td style={{padding:11}}><div style={{display:"flex",flexWrap:"wrap",gap:6}}>
      {x.status!=="revoked"&&<>
       <button style={btn} disabled={busy} onClick={()=>void change(x.id,x.status==="active"?"pause":"activate")}><PowerOff size={13}/>{x.status==="active"?"정지":"재개"}</button>
       <button style={btn} disabled={busy} onClick={()=>void change(x.id,"extend")}><RotateCcw size={13}/> 30일 연장</button>
       <button style={btn} disabled={busy} onClick={()=>void change(x.id,"revoke")}>회수</button>
      </>}
     </div></td>
    </tr>)}</tbody>
   </table></div>
  </section>
 </main>;
}
