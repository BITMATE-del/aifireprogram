"use client";
import {useCallback,useEffect,useState} from "react";
import {Check,RefreshCw,Search,Users,WifiOff,X} from "lucide-react";
type Group={id:string;name:string};
type Assignment={accountId:string;groupId:string;personaId:string;mode:"member"|"expert"|"observer"};
type WorkspaceState={accounts:unknown[];groups:Group[];people:unknown[];assignments:Assignment[];messages:unknown[];activeGroup:string;conversationPrompt?:string};
type Found={accountId:string;id:string;name:string;detectedAt:string;allowed:boolean};
export default function AccountGroupPicker({accountId,assignments,onSynced}:{
 accountId:string;
 assignments:Assignment[];
 onSynced:(state:WorkspaceState,version:number)=>void;
}){
 const [items,setItems]=useState<Found[]>([]);
 const [loading,setLoading]=useState(false),[saving,setSaving]=useState<string|null>(null);
 const [notice,setNotice]=useState("");
 const [search,setSearch]=useState("");
 const [selectedOnly,setSelectedOnly]=useState(false);
 const [refreshingTelegram,setRefreshingTelegram]=useState(false);
 const refresh=useCallback(async()=>{
  setLoading(true);setNotice("");
  try{
   const response=await fetch("/api/discovered-groups?accountId="+encodeURIComponent(accountId),{cache:"no-store"});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||"그룹 목록을 가져오지 못했습니다.");
   setItems((Array.isArray(data.groups)?data.groups:[]).filter((g:Found)=>g.accountId===accountId));
  }catch(e){setNotice(e instanceof Error?e.message:"그룹 조회 실패")}
  finally{setLoading(false)}
 },[accountId]);
 useEffect(()=>{setItems([]);setSearch("");setSelectedOnly(false);void refresh()},[refresh]);
 async function refreshFromTelegram(){
  if(refreshingTelegram||saving)return;
  setRefreshingTelegram(true);setNotice("실제 텔레그램에서 참여 그룹을 다시 조회하고 있습니다.");
  try{
   const form=new FormData();form.set("accountId",accountId);form.set("type","refresh_groups");
   const r=await fetch("/api/account-actions",{method:"POST",body:form});
   const response=await r.json();
   if(!r.ok)throw Error(response.error||"그룹 새로고침 요청 실패");
   const id=String(response.id||"");
   let done=false;
   for(let attempt=0;attempt<12;attempt++){
    await new Promise<void>(resolve=>setTimeout(resolve,2500));
    const q=await fetch("/api/account-actions?accountId="+encodeURIComponent(accountId),{cache:"no-store"});
    if(!q.ok)continue;
    const snapshot=await q.json();
    const action=(Array.isArray(snapshot.actions)?snapshot.actions:[]).find((x:{id:string})=>String(x.id)===id);
    if(!action)continue;
    if(action.state==="success"){
     await refresh();
     setNotice(action.message||"실제 텔레그램 그룹 목록을 갱신했습니다.");
     done=true;break;
    }
    if(action.state==="failed"){
     setNotice(action.message||"텔레그램 그룹을 가져오지 못했습니다. 계정 연결 상태를 확인하세요.");
     done=true;break;
    }
   }
   if(!done){await refresh();setNotice("그룹 동기화 요청이 접수됐습니다. 연결 상태를 확인한 뒤 다시 새로고침하세요.");}
  }catch(e){setNotice(e instanceof Error?e.message:"그룹 새로고침 실패")}
  finally{setRefreshingTelegram(false)}
 }
 async function toggle(group:Found,next:boolean){
  if(saving)return;
  setSaving(group.id);setNotice("");
  try{
   const response=await fetch("/api/group-selection",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({accountId,chatId:group.id,checked:next})});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||"그룹 설정 변경 실패");
   onSynced(data.state as WorkspaceState,Number(data.version));
   setNotice(next?"그룹이 등록되고 계정에 배정됐습니다. AI 페르소나는 별도 탭에서 변경할 수 있습니다.":"그룹 배정을 해제했습니다. 다른 계정의 설정은 유지됩니다.");
   await refresh();
  }catch(e){setNotice(e instanceof Error?e.message:"변경 실패")}
  finally{setSaving(null)}
 }
 const unique=[...new Map(items.map(g=>[g.id,g])).values()];
 const assigned=new Set(assignments.filter(a=>a.accountId===accountId).map(a=>a.groupId));
 const count=unique.filter(g=>assigned.has(g.id)).length;
 const query=search.trim().toLocaleLowerCase("ko-KR");
 const filtered=unique.filter(g=>(!selectedOnly||assigned.has(g.id))&&(!query||g.name.toLocaleLowerCase("ko-KR").includes(query)||g.id.toLowerCase().includes(query)));
 return <section className="nxPanel nxAccountGroups">
  <div className="nxPanelHeading"><div><h2>참여할 그룹 선택 <small>{count}개 선택</small></h2><p>로그인한 텔레그램 계정의 그룹을 불러옵니다. 체크하면 등록과 서버 배정이 한 번에 완료됩니다.</p></div><button disabled={loading||refreshingTelegram||!!saving} onClick={()=>void refreshFromTelegram()}><RefreshCw size={15}/>{refreshingTelegram?"텔레그램 조회 중":loading?"조회 중":"목록 새로고침"}</button></div>
  <div className="nxGroupSearchTools">
   <div className="nxGroupSearchInput"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="그룹 이름 또는 ID 검색" aria-label="그룹 이름 또는 ID 검색"/>{search&&<button type="button" title="검색어 지우기" aria-label="검색어 지우기" onClick={()=>setSearch("")}><X size={15}/></button>}</div>
   <label className="nxSelectedOnly"><input type="checkbox" checked={selectedOnly} onChange={e=>setSelectedOnly(e.target.checked)}/> 선택된 그룹만</label>
   <span className="nxGroupResultCount">{filtered.length} / {unique.length}개</span>
  </div>
  {filtered.length?filtered.map(g=>{
   const checked=assigned.has(g.id);
   return <label key={g.id} className={"nxGroupCheckRow "+(checked?"checked":"")}>
    <input type="checkbox" checked={checked} disabled={!!saving} onChange={e=>void toggle(g,e.target.checked)}/>
    <span className="nxGroupCheckIcon"><Users size={16}/></span>
    <span className="nxGroupCheckInfo"><strong>{g.name}</strong><small>{g.id}</small></span>
    <span className="nxGroupCheckStatus">{saving===g.id?"저장 중":checked?<><Check size={14}/> 배정됨</>:"미선택"}</span>
   </label>;
  }):unique.length?<div className="nxGroupEmpty"><Search size={21}/><strong>검색 결과가 없습니다.</strong><p>그룹 이름이나 ID를 다시 검색하거나 선택된 그룹만 보기 옵션을 해제하세요.</p><button type="button" className="nxTelegramMinor" onClick={()=>{setSearch("");setSelectedOnly(false)}}>검색 초기화</button></div>:<div className="nxGroupEmpty"><WifiOff size={21}/><strong>아직 그룹 목록을 확인하지 못했습니다.</strong><p>텔레그램 로그인 세션이 저장됐다면 워커가 해당 계정을 연결해 참여 그룹을 가져옵니다. 계정 등록이 서버에 저장되어 있어야 하며, 로그인 직후에는 연결에 시간이 걸릴 수 있습니다.</p></div>}
  <p className="nxTip">그룹 조회만으로 메시지를 읽거나 보내지 않습니다. 실제 활동은 체크한 그룹에서만 허용되며, AI 자동 발언은 해당 그룹에서 작동 시작을 누른 경우에만 전송됩니다.</p>
  {notice&&<p className="nxBackupMessage" role="status">{notice}</p>}
 </section>;
}
