import {Engine} from './runtime/engine.js';
import {attachReader} from './site-actions.js';
// Deterministic, key-free tool selection. nsDeploy owns graph execution, delegation,
// tool schemas, action dispatch and budgets. Business decisions use the SDK, never model text.
export function planner(providerId){
  let serial=0;
  return async ({tools,messages})=>{
    const results=messages.filter(m=>m.role==='tool');
    if(results.length)return {content:results.map(m=>m.content).join('\n'),toolCalls:[]};
    const allowed=['payment_reader','ticket_reader','website_read_payment','website_read_ticket','website_inspect_record'];
    const calls=tools.map(t=>t.function.name).filter(name=>allowed.includes(name)).map(name=>{
      const args=name==='website_inspect_record'?{id:providerId}:name.startsWith('website_')?{}:{request:'Check this operation once'};
      return {id:'step_'+(++serial),type:'function',function:{name,arguments:JSON.stringify(args)}};
    });
    if(!calls.length)throw Error('Missing registry action');
    return {content:'',toolCalls:calls};
  };
}
export async function runGraph(read,{key='',model='',providerId=''}={}){
  const engine=new Engine({originUrl:new URL('.',location.href).href,byokKey:key,modelOverride:key?model:''});
  const {validation}=await engine.loadTop();
  if(validation.errors.length)throw Error('Invalid agent network');
  if(!key)engine.top.llm.chat=planner(providerId);
  const clear=attachReader(read);
  try{
    return await engine.run(providerId?'Inspect operation '+providerId:'Check payment and fulfillment for the current operation. Delegate once to each reader, then report both results.');
  }finally{clear()}
}
