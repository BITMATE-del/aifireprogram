import {createHmac,randomBytes,randomUUID,timingSafeEqual} from "node:crypto";
import {database} from "./workspace-db";

export type LicenseStatus="active"|"paused"|"revoked";
export type LicenseRecord={id:string;label:string;status:LicenseStatus;expires_at:Date;created_at:Date;updated_at:Date;last_used_at:Date|null;notes:string;max_accounts:number};
let ready:Promise<void>|null=null;
export async function licensesDb(){
 const db=await database();
 if(!ready){
  ready=(async()=>{
   await db.query(`CREATE TABLE IF NOT EXISTS moment_licenses (
    id uuid PRIMARY KEY,
    code_hash text UNIQUE NOT NULL,
    label text NOT NULL,
    notes text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'active',
    expires_at timestamptz NOT NULL,
    max_accounts integer NOT NULL DEFAULT 5,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz,
    CHECK(status IN ('active','paused','revoked')),
    CHECK(max_accounts BETWEEN 1 AND 100)
   )`);
   await db.query("CREATE INDEX IF NOT EXISTS moment_licenses_status_expiry ON moment_licenses(status,expires_at)");
   // Existing 'primary' operator workspace is intentionally never moved or modified.
  })();
  ready.catch(()=>{ready=null});
 }
 await ready;
 return db;
}
function pepper(){
 const secret=process.env.AUTH_SECRET;
 if(!secret||secret.length<32)throw Error("AUTH_SECRET_NOT_CONFIGURED");
 return secret;
}
export function hashLicenseCode(code:string):string{
 return createHmac("sha256",pepper()).update(code.replace(/[-\s]/g,"").toUpperCase()).digest("hex");
}
export function makeLicenseCode():string{
 const hex=randomBytes(24).toString("hex").toUpperCase();
 return "ACE-"+hex.match(/.{1,8}/g)!.join("-");
}
export async function createLicense(input:{label:string;days:number;maxAccounts:number;notes?:string}){
 const db=await licensesDb();
 const code=makeLicenseCode(),id=randomUUID(),hash=hashLicenseCode(code);
 const expiry=new Date(Date.now()+input.days*86400000);
 const r=await db.query(`INSERT INTO moment_licenses(id,code_hash,label,notes,expires_at,max_accounts)
 VALUES($1,$2,$3,$4,$5,$6)
 RETURNING id::text,label,status,expires_at,created_at,updated_at,last_used_at,notes,max_accounts`,
 [id,hash,input.label,input.notes||"",expiry,input.maxAccounts]);
 return {license:r.rows[0] as LicenseRecord,code};
}
export async function findLicenseByCode(code:string):Promise<LicenseRecord|null>{
 if(!/^ACE-(?:[0-9A-F]{8}-){5}[0-9A-F]{8}$/i.test(code.trim()))return null;
 const db=await licensesDb();
 const digest=hashLicenseCode(code.trim());
 const r=await db.query(`SELECT id::text,label,status,expires_at,created_at,updated_at,last_used_at,notes,max_accounts
 FROM moment_licenses WHERE code_hash=$1 LIMIT 1`,[digest]);
 return (r.rows[0] as LicenseRecord)||null;
}
export function isLicenseActive(record:LicenseRecord|null):boolean{
 return Boolean(record&&record.status==="active"&&new Date(record.expires_at).getTime()>Date.now());
}
export async function getLicenseById(id:string):Promise<LicenseRecord|null>{
 if(!/^[a-f\d-]{36}$/i.test(id))return null;
 const db=await licensesDb();
 const r=await db.query(`SELECT id::text,label,status,expires_at,created_at,updated_at,last_used_at,notes,max_accounts
 FROM moment_licenses WHERE id=$1::uuid LIMIT 1`,[id]);
 return (r.rows[0] as LicenseRecord)||null;
}
export async function listLicenses():Promise<LicenseRecord[]>{
 const db=await licensesDb();
 const r=await db.query(`SELECT id::text,label,status,expires_at,created_at,updated_at,last_used_at,notes,max_accounts
 FROM moment_licenses ORDER BY created_at DESC LIMIT 1000`);
 return r.rows as LicenseRecord[];
}
export async function updateLicense(id:string,action:"pause"|"activate"|"revoke"|"extend",days?:number){
 const db=await licensesDb();
 const r=await db.query(`UPDATE moment_licenses SET
 status=CASE WHEN $2='pause' THEN 'paused' WHEN $2='activate' THEN 'active'
 WHEN $2='revoke' THEN 'revoked' ELSE status END,
 expires_at=CASE WHEN $2='extend' THEN GREATEST(expires_at,now())+($3::integer*interval '1 day') ELSE expires_at END,
 updated_at=now()
 WHERE id=$1::uuid AND (status<>'revoked' OR $2='revoke')
 RETURNING id::text,label,status,expires_at,created_at,updated_at,last_used_at,notes,max_accounts`,
 [id,action,days||0]);
 return (r.rows[0] as LicenseRecord)||null;
}
export function constantTimeCodeEqual(a:string,b:string):boolean{
 const x=Buffer.from(a),y=Buffer.from(b);
 return x.length===y.length&&timingSafeEqual(x,y);
}
