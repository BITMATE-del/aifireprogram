/**
 * Hybrid model routing for the cumulative AI conversation engine.
 * Two-stage decision: Sol determines whether/who; Luna voices the selected
 * persona. Any rewrite and style repair also runs on Luna.
 * Keep old OPENAI_MODEL as an explicit optional fallback for legacy operators,
 * but per-role settings take precedence.
 */
import {recordUsage} from "./ai-usage";

export type ModelRole="director"|"chat"|"rewrite";
const DEFAULT_DIRECTOR="gpt-6.1-sol";
const DEFAULT_CHAT="gpt-6-luna";

export function routedModel(role:ModelRole,env:NodeJS.ProcessEnv=process.env):string{
 const field=role==="director"?"OPENAI_DIRECTOR_MODEL":role==="chat"?"OPENAI_CHAT_MODEL":"OPENAI_REWRITE_MODEL";
 const override=env[field]?.trim();
 if(override)return override;
 if(role==="rewrite")return env.OPENAI_CHAT_MODEL?.trim()||env.OPENAI_MODEL?.trim()||DEFAULT_CHAT;
 return env.OPENAI_MODEL?.trim()||(role==="director"?DEFAULT_DIRECTOR:DEFAULT_CHAT);
}

export function modelRequestOptions(role:ModelRole,maxCompletionTokens:number,env:NodeJS.ProcessEnv=process.env){
 const model=routedModel(role,env);
 const reasoningFamily=/^(?:gpt-6(?:\.|-|$)|gpt-5(?:\.|-|$)|o[1-9](?:-|$))/i.test(model);
 return {
  model,
  response_format:{type:"json_object" as const},
  ...(reasoningFamily?{reasoning_effort:role==="director"?"low" as const:"none" as const}:{
   temperature:role==="director"?0.7:0.55
  }),
  max_completion_tokens:maxCompletionTokens
 };
}

export async function recordModelCompletion(data:unknown,context:{accountId:string;groupId:string;requestedModel:string}){
 const response=data as {id?:unknown;model?:unknown;usage?:{
  prompt_tokens?:number;completion_tokens?:number;prompt_tokens_details?:{cached_tokens?:number};
 }}|null;
 const usage=response?.usage;
 if(!usage||!Number.isFinite(usage.prompt_tokens)||!Number.isFinite(usage.completion_tokens))return;
 try{
  await recordUsage({
   accountId:context.accountId,groupId:context.groupId,
   model:typeof response?.model==="string"?response.model:context.requestedModel,
   requestId:typeof response?.id==="string"?response.id:null,
   prompt:Math.max(0,Math.trunc(usage.prompt_tokens!)),
   completion:Math.max(0,Math.trunc(usage.completion_tokens!)),
   cached:Math.max(0,Math.trunc(usage.prompt_tokens_details?.cached_tokens||0))
  });
 }catch(error){
  console.warn("AI token usage record failed",{model:context.requestedModel,error:error instanceof Error?error.name:"unknown"});
 }
}
