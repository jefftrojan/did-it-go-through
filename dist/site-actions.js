import {classify} from './recovery.js';
let active;
export function attachReader(read){active=read;return ()=>{if(active===read)active=null}}
export function registerActions(actions){
  const flag={type:'boolean'}, count={type:'integer',minimum:0};
  const properties={
    wallet:{type:'string',enum:['settled','declined','unknown']},
    operator:{type:'string',enum:['issued','none','unknown']},
    charges:count,tickets:count,detailsMatch:flag,receiptPresent:flag,receiptMatches:flag,ticketPresent:flag
  };
  actions.register({name:'classify_evidence',effect:'read',availability:'bridge',callerOrigins:['*'],
    description:'Classify caller-supplied evidence. Compare IDs and original details locally. Never send IDs. This cannot verify provider data or execute a write.',
    inputSchema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},
    execute:args=>({state:classify(args),automaticRetry:false,source:'caller-supplied'})
  });
  for(const key of ['payment','ticket'])actions.register({
    name:'read_'+key,description:'Read only the '+(key==='ticket'?'fulfillment':key)+' status of the operation approved in the current tab.',
    effect:'read',inputSchema:{type:'object',properties:{},additionalProperties:false},
    execute:async()=>active?active(key):{status:'unavailable'}
  });
  actions.register({name:'recovery_policy',effect:'read',availability:'bridge',callerOrigins:['*'],
    description:'Explain how to reconcile interrupted writes without repeating them.',
    inputSchema:{type:'object',properties:{},additionalProperties:false},
    execute:()=>({policy:'Read both providers by operation ID. Verify the original details and receipt. Missing evidence stays unknown. Never automatically repeat a payment. Offer the missing fulfillment step only with verified payment, confirmed absence and human approval.'})});
}
