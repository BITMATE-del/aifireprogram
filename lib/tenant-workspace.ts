import {database} from "./workspace-db";
import {licensesDb} from "./license-store";
export const tenantWorkspaceKey=(licenseId:string)=>"license:"+licenseId;
export function tenantAccountId(licenseId:string,localId:string):string{
 if(!/^[a-zA-Z0-9_-]{2,40}$/.test(localId))throw Error("INVALID_ACCOUNT_ID");
 return "lic_"+licenseId.replace(/-/g,"")+"_"+localId;
}
export function tenantLocalAccountId(licenseId:string,physical:string):string|null{
 const prefix="lic_"+licenseId.replace(/-/g,"")+"_";
 return physical.startsWith(prefix)?physical.slice(prefix.length):null;
}
let ready:Promise<void>|null=null;
export async function tenantDb(){
 const db=await licensesDb();
 if(!ready){
  ready=db.query(`CREATE TABLE IF NOT EXISTS moment_tenant_groups(
   chat_id text PRIMARY KEY,
   license_id uuid NOT NULL REFERENCES moment_licenses(id),
   created_at timestamptz NOT NULL DEFAULT now()
  )`).then(()=>{});
  ready.catch(()=>{ready=null});
 }
 await ready;
 return db;
}
export async function tenantOwnerForChat(chatId:string):Promise<string|null>{
 const db=await tenantDb();
 const r=await db.query("SELECT license_id::text AS id FROM moment_tenant_groups WHERE chat_id=$1",[chatId]);
 return r.rows[0]?.id||null;
}
export async function workspaceKeyForChat(chatId:string):Promise<string>{
 const owner=await tenantOwnerForChat(chatId);
 return owner?tenantWorkspaceKey(owner):"primary";
}
export function freshTenantState(){
 return {accounts:[],groups:[],people:[],assignments:[],messages:[],activeGroup:"",conversationPrompt:""};
}
export async function ensureTenantWorkspace(licenseId:string){
 const db=await database(),key=tenantWorkspaceKey(licenseId);
 await db.query(`INSERT INTO moment_workspace_state(id,content,version)
 VALUES($1,$2::jsonb,1) ON CONFLICT (id) DO NOTHING`,[key,JSON.stringify(freshTenantState())]);
 return db;
}
