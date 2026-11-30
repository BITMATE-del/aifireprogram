const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const ts=require("typescript");

const root=path.join(__dirname,"..");
function loadModule(file,mocks={}){
 const text=fs.readFileSync(path.join(root,file),"utf8");
 const js=ts.transpileModule(text,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const exported={};
 vm.runInNewContext(js,{exports:exported,module:{exports:exported},
  require:(name)=>mocks[name]||(()=>{throw Error("unexpected import "+name)})(),
  process:{env:{}},console});
 return exported;
}
let passed=0;
function test(name,callback){callback();console.log("PASS",name);passed++}

const usage=loadModule("lib/ai-usage.ts",{"./workspace-db":{database:async()=>{throw Error("database not needed")}}});
const router=loadModule("lib/ai-model-routing.ts",{"./ai-usage":{recordUsage:()=>Promise.resolve()}});
test("model IDs resolve to Sol for director and Luna for chat/rewrite",()=>{
 assert.equal(router.routedModel("director",{}),"gpt-6.1-sol");
 assert.equal(router.routedModel("chat",{}),"gpt-6-luna");
 assert.equal(router.routedModel("rewrite",{}),"gpt-6-luna");
 assert.equal(router.routedModel("director",{OPENAI_DIRECTOR_MODEL:"gpt-6.1-sol",OPENAI_MODEL:"gpt-4o-mini"}),"gpt-6.1-sol");
 assert.equal(router.routedModel("chat",{OPENAI_CHAT_MODEL:"gpt-6-luna",OPENAI_MODEL:"gpt-4o-mini"}),"gpt-6-luna");
 assert.equal(router.routedModel("rewrite",{OPENAI_CHAT_MODEL:"gpt-6-luna"}),"gpt-6-luna");
 assert.equal(router.routedModel("rewrite",{OPENAI_REWRITE_MODEL:"gpt-6-luna"}),"gpt-6-luna");
});
test("Sol uses supported reasoning and max_completion_tokens, no sampling temperature",()=>{
 const p=router.modelRequestOptions("director",3200,{OPENAI_DIRECTOR_MODEL:"gpt-6.1-sol"});
 assert.equal(p.model,"gpt-6.1-sol");
 assert.equal(p.reasoning_effort,"low");
 assert.equal(p.max_completion_tokens,3200);
 assert.equal(p.response_format.type,"json_object");
 assert.equal(p.temperature,undefined);
 assert.equal(p.max_tokens,undefined);
});
test("Luna chat and repair omit temperature and use no explicit reasoning",()=>{
 for(const role of ["chat","rewrite"]){
  const p=router.modelRequestOptions(role,850,{OPENAI_CHAT_MODEL:"gpt-6-luna"});
  assert.equal(p.model,"gpt-6-luna");
  assert.equal(p.reasoning_effort,"none");
  assert.equal(p.temperature,undefined);
  assert.equal(p.max_completion_tokens,850);
 }
});
test("previous gpt-4o-mini override still supports legacy temperature",()=>{
 const p=router.modelRequestOptions("director",800,{OPENAI_DIRECTOR_MODEL:"gpt-4o-mini"});
 assert.equal(p.temperature,0.7);
 assert.equal(p.reasoning_effort,undefined);
});
test("price estimates for Sol, Luna and cached tokens are exact",()=>{
 assert.equal(usage.estimateCost("gpt-6.1-sol",1_000_000,1_000_000,0),12);
 assert.equal(usage.estimateCost("gpt-6-luna",1_000_000,1_000_000,0),0.6);
 assert.equal(usage.estimateCost("gpt-6-luna",1_000_000,500_000,500_000),0.305);
 assert.equal(usage.estimateCost("gpt-6.1-sol-2026-10-01",1_000_000,1_000_000,0),12);
 assert.equal(usage.estimateCost("unknown-model",1_000_000,100_000,0),null);
});
test("both AI stages and every reconsideration route through correct model",()=>{
 const source=fs.readFileSync(path.join(root,"app/api/discussion/route.ts"),"utf8");
 const uses=(source.match(/modelRequestOptions\("director"/g)||[]).length;
 assert.equal(uses,3);
 assert.equal((source.match(/modelRequestOptions\("chat"/g)||[]).length,1);
 assert.equal((source.match(/modelRequestOptions\("rewrite"/g)||[]).length,1);
 assert.ok(source.includes("parsed={...parsed,turns:voiced}"));
 assert.ok(source.indexOf("modelRequestOptions(\"chat\"")>source.indexOf("modelRequestOptions(\"director\""));
 assert.ok(source.indexOf("modelRequestOptions(\"chat\"")<source.indexOf("const polishedTurns"));
 assert.equal((source.match(/recordModelCompletion\(/g)||[]).length,5);
 assert.ok(source.includes("voiceCollision(message,history.slice(-8)"));
 assert.ok(source.includes("rejectedRepeat"));
 assert.ok(source.includes("matching.participationRole"));
});
console.log("Hybrid model tests:",passed,"passed");
