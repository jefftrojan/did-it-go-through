let active;
export function attachReader(read){active=read;return ()=>{if(active===read)active=null}}
export function registerActions(actions){
  for(const key of ['payment','ticket'])actions.register({
    name:'read_'+key,description:'Read only the '+key+' status of the operation approved in the current tab.',
    effect:'read',inputSchema:{type:'object',properties:{},additionalProperties:false},
    execute:async()=>active?active(key):{status:'unavailable'}
  });
  actions.register({name:'recovery_policy',effect:'read',availability:'bridge',callerOrigins:['*'],
    description:'Explain how to reconcile interrupted writes without repeating them.',
    inputSchema:{type:'object',properties:{},additionalProperties:false},
    execute:()=>({policy:'Read both providers by operation ID. Verify the original details and receipt. Missing evidence stays unknown. Never automatically repeat a payment. Offer ticket issuance only with verified payment, confirmed absence and human approval.'})});
}
