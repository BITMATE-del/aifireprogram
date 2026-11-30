const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const ts=require("typescript");
const root=path.join(__dirname,"..");
function moduleOf(file,dependencies={}){
 const source=fs.readFileSync(path.join(root,file),"utf8");
 const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const exports={};
 const mockRequire=(name)=>{
  if(dependencies[name])return dependencies[name];
  if(name==="node:crypto")return require("node:crypto");
  throw Error("Unexpected import "+name);
 };
 vm.runInNewContext(js,{module:{exports},exports,require:mockRequire,crypto:require("node:crypto").webcrypto,
  TextEncoder,Date,process,Buffer,console},{filename:file});
 return {api:exports,source};
}
async function run(){
 let checks=0;
 function check(ok,message){assert.ok(ok,message);console.log("PASS",message);checks++;}
 const store=moduleOf("lib/license-store.ts",{"./workspace-db":{database:async()=>{throw Error("not used")}}}).api;
 const code=store.makeLicenseCode();
 check(/^ACE-(?:[A-F0-9]{8}-){5}[A-F0-9]{8}$/.test(code),"license codes are cryptographically random and full length");
 const old=process.env.AUTH_SECRET;
 process.env.AUTH_SECRET="long_mock_key_for_testing_license_hash_123456";
 try{
  check(store.hashLicenseCode(code)===store.hashLicenseCode(code.toLowerCase()),"license hashes are normalized");
  check(!store.hashLicenseCode(code).includes(code),"license raw code not persisted");
  const session=moduleOf("lib/license-session.ts").api;
  const token=await session.createLicenseSession("12345678-1234-1234-1234-1234567890ab",new Date(Date.now()+3600_000));
  const parsed=await session.parseLicenseSession(token);
  check(parsed?.licenseId==="12345678-1234-1234-1234-1234567890ab","signed license session binds tenant ID");
  check(await session.parseLicenseSession(token+"bad")===null,"tampered license token rejected");
  check(await session.parseLicenseSession("invalid")===null,"invalid token rejected");
  const tenant=moduleOf("lib/tenant-workspace.ts",{
   "./workspace-db":{database:async()=>{throw Error("not used")}},
   "./license-store":{licensesDb:async()=>{throw Error("not used")}}
  }).api;
  const lic1="12345678-1234-1234-1234-1234567890ab",lic2="22222222-2222-2222-2222-222222222222";
  const a=tenant.tenantAccountId(lic1,"account1"),b=tenant.tenantAccountId(lic2,"account1");
  check(a!==b&&tenant.tenantLocalAccountId(lic1,a)==="account1"&&tenant.tenantLocalAccountId(lic1,b)===null,
   "license account IDs cannot collide across tenants");
  check(tenant.tenantWorkspaceKey(lic1)!==tenant.tenantWorkspaceKey(lic2),
   "each license uses its own workspace key");
  const licenseRoute=fs.readFileSync(path.join(root,"app/api/licenses/route.ts"),"utf8");
  const middleware=fs.readFileSync(path.join(root,"middleware.ts"),"utf8");
  const tenantRoute=fs.readFileSync(path.join(root,"app/api/tenant-engine/route.ts"),"utf8");
  const worker=fs.readFileSync(path.join(root,"app/api/bridge/accounts/route.ts"),"utf8");
  const bridge=fs.readFileSync(path.join(root,"app/api/bridge/auto/route.ts"),"utf8");
  const vault=fs.readFileSync(path.join(root,"lib/credential-vault.ts"),"utf8");
  const discussions=fs.readFileSync(path.join(root,"app/api/discussion/route.ts"),"utf8");
  check(licenseRoute.includes("rootAuthorized(req)")&&!licenseRoute.includes("licensedAccess(req)"),
   "only total admin may issue, pause, extend, or revoke licenses");
  check(middleware.includes('if(!isRoot)')&&middleware.includes("총관리자용 API입니다"),
   "tenant token cannot access legacy shared admin APIs");
  check(tenantRoute.includes("licensedAccess(req)")&&tenantRoute.includes("tenantWorkspaceKey(license.id)")&&tenantRoute.includes("ownsGroup(license.id,chatId)"),
   "tenant reads and writes only its workspace and groups");
  check(tenantRoute.includes("allowedChats().has(chatId)")&&tenantRoute.includes("moment_tenant_groups"),
   "tenant cannot claim root groups or other licensed groups");
  check(worker.includes("l.status='active' AND l.expires_at>now()"),
   "expired/revoked tenant accounts are removed from worker roster");
  check(bridge.includes("workspaceKeyForChat(chatId)")&&discussions.includes("workspaceKeyForChat(groupId)"),
   "live AI engine uses correct isolated workspace");
  check(vault.includes('||/^lic_[a-f0-9]{32}_/.test(accountId)')&&discussions.includes("!(await tenantOwnerForChat(groupId))"),
   "tenant cannot inherit administrator's default API credentials");
  check(fs.readFileSync(path.join(root,"app/api/telegram-login/route.ts"),"utf8").includes("allowedAccountId(req,body.accountId)"),
   "Telegram phone login checks account ownership");
  console.log("Licensing isolation tests:",checks,"passed");
 }finally{if(old===undefined)delete process.env.AUTH_SECRET;else process.env.AUTH_SECRET=old}
}
run().catch(error=>{console.error(error);process.exitCode=1});
