"use client";
import {FormEvent,useState} from "react";
import {KeyRound,LogIn} from "lucide-react";
export default function LicenseLogin(){
 const [code,setCode]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError("");
  try{
   const r=await fetch("/api/license-session",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({code:code.trim()})});
   const result=await r.json();if(!r.ok)throw Error(result.error||"인증에 실패했습니다.");
   window.location.assign("/tenant");
  }catch(e){setError(e instanceof Error?e.message:"로그인 실패")}finally{setBusy(false)}
 }
 return <main className="loginPage"><form className="loginCard" onSubmit={submit}>
  <div className="brandIcon"><KeyRound size={26}/></div>
  <h1>AI COMMUNITY ENGINE</h1>
  <p>라이선스 이용자 로그인</p>
  <label>발급받은 사용권 코드<input value={code} onChange={e=>setCode(e.target.value.toUpperCase())}
   placeholder="ACE-XXXXXXXX-XXXXXXXX-..." autoComplete="off" spellCheck={false} required autoFocus/></label>
  {error&&<div className="loginError" role="alert">{error}</div>}
  <button className="primary wide" type="submit" disabled={busy||!code.trim()}><LogIn size={16}/>{busy?"확인 중":"라이선스 로그인"}</button>
  <small>사용권 코드는 총관리자에게 발급받으세요. 다른 이용자의 계정 및 그룹 정보는 열람할 수 없습니다.</small>
  <a href="/login" style={{marginTop:12,textAlign:"center",fontSize:12}}>총관리자 로그인</a>
 </form></main>;
}
