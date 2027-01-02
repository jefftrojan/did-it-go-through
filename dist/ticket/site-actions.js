// Read-only. No personal or financial data.
export function attachReader(){return ()=>{}}
export function registerActions(actions){
  actions.register({name:'inspect_record',description:'Look up the sandbox fulfillment record by its 32-character operation ID.',effect:'read',
  inputSchema:{type:'object',properties:{id:{type:'string',minLength:32,maxLength:32}},required:['id'],additionalProperties:false},
  execute:async({id})=>{
    if(!/^[a-f0-9]{32}$/.test(id))return {status:'invalid'};
    let record;
    if(new URL('.',import.meta.url).pathname==='/'){
      const res=await fetch('/api/ticket/'+id,{cache:'no-store'});
      if(!res.ok)throw Error('Provider unavailable');record=await res.json();
    }else{
      const {transaction}=await import('../database.js?v=3');record=await transaction('ticket',id);
    }
    const out=document.querySelector('pre#output');
    if(out)out.textContent=record?JSON.stringify(record,null,2):'No record for this ID.';
    return {status:record?.status||'no record'};
  }});
}
