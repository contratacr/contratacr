import {timedFetch,type Fetcher} from '../ai/adapters';
import {ASSISTANT_TOOLS,assistantSystemPrompt,mockExtract,parseToolCalls,type Extracted} from './core';

/**
 * Asistente de Pro: provider call. Same provider and activation rule as the rest of Pro AI (Anthropic, only in
 * sandbox/production with PRO_ANTHROPIC_API_KEY on the server; «simulado» otherwise). Tool use over the FIXED
 * tool set in core.ts; tool_choice auto (forced tool choice is refused by current models) and the system prompt
 * asks for tools only. The fetcher is injectable so unit tests never touch the network.
 */
export const ASSISTANT_DEFAULT_MODEL='claude-haiku-5-5';
const ANTHROPIC_VERSION='2026-10-21';
export type ExtractResult={ok:true;extracted:Extracted[];model:string;usage:{inputTokens:number;outputTokens:number}|null;status:number;durationMs:number}|{ok:false;reason:'provider_failed'|'refused'|'truncated'|'timeout';status:number;durationMs:number};

export function mockAssistant(text:string,today:string):ExtractResult{
 return {ok:true,extracted:mockExtract(text,today),model:'mock-asistente-local',usage:null,status:200,durationMs:0};
}
export async function anthropicAssistant(text:string,today:{date:string;weekday:string},secrets:{key:string;model?:string;base?:string},fetcher:Fetcher=timedFetch):Promise<ExtractResult>{
 const model=(secrets.model||ASSISTANT_DEFAULT_MODEL).trim(),base=(secrets.base||'https://api.anthropic.com').replace(/\/+$/,'');
 const body={model,max_tokens:2000,system:assistantSystemPrompt(today),tools:ASSISTANT_TOOLS,tool_choice:{type:'auto'},output_config:{effort:'low'},messages:[{role:'user',content:text}]};
 const sent=await fetcher(base+'/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':secrets.key,'anthropic-version':ANTHROPIC_VERSION},body:JSON.stringify(body)},30000);
 if(!sent.response||sent.status!==200)return {ok:false,reason:sent.timedOut?'timeout':'provider_failed',status:sent.status,durationMs:sent.durationMs};
 try{
  const json=await sent.response.json() as {model?:string;stop_reason?:string;content?:{type:string;name?:string;input?:unknown}[];usage?:{input_tokens?:number;output_tokens?:number}};
  if(json.stop_reason==='refusal')return {ok:false,reason:'refused',status:200,durationMs:sent.durationMs};
  if(json.stop_reason==='max_tokens')return {ok:false,reason:'truncated',status:200,durationMs:sent.durationMs};
  const calls=(json.content??[]).filter(block=>block.type==='tool_use'&&typeof block.name==='string').map(block=>({name:block.name!,input:block.input}));
  return {ok:true,extracted:parseToolCalls(calls),model:json.model??model,usage:{inputTokens:json.usage?.input_tokens??0,outputTokens:json.usage?.output_tokens??0},status:200,durationMs:sent.durationMs};
 }catch{return {ok:false,reason:'provider_failed',status:200,durationMs:sent.durationMs};}
}
