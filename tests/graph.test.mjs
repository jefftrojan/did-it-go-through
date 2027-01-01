import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFile} from 'node:fs/promises';
import {runGraph} from '../dist/agent.js';
test('nsDeploy runs both read tools, with no reference or receipt in model output',async()=>{
  const site='https://sandbox.example';
  globalThis.location=new URL(site+'/');
  const old=globalThis.fetch;
  const hooks=registerHooks({resolve(name,ctx,next){
    if(name===site+'/site-actions.js')return {url:new URL('../dist/site-actions.js',import.meta.url).href,shortCircuit:true};
    return next(name,ctx)
  }});
  globalThis.fetch=async url=>{
    assert.ok(url.startsWith(site+'/'));
    return new Response(await readFile(new URL('../dist'+new URL(url).pathname,import.meta.url)),{headers:{'Content-Type':'application/json'}})
  };
  const reads=[];
  try{
    const answer=await runGraph(async name=>{reads.push(name);return {status:name==='payment'?'settled':'issued'}});
    assert.deepEqual(reads.sort(),['payment','ticket']);assert.match(answer,/settled/);assert.match(answer,/issued/);
  } finally {hooks.deregister();globalThis.fetch=old;delete globalThis.location}
});
for(const role of ['payment','ticket'])test(role+' provider registers its schema and rejects non-hex references',async()=>{
  const {checkSchema}=await import('../dist/runtime/actions.js');
  const {registerActions}=await import('../dist/'+role+'/site-actions.js');
  let action;
  registerActions({register(def){checkSchema(def.inputSchema);action=def}});
  assert.equal(action.effect,'read');
  assert.equal((await action.execute({id:'z'.repeat(32)})).status,'invalid');
});
test('public peer action classifies redacted facts without allowing booking IDs or writes',async()=>{
  const {checkSchema,validateData}=await import('../dist/runtime/actions.js');
  const {registerActions}=await import('../dist/site-actions.js');
  const catalog=[];
  registerActions({register(a){checkSchema(a.inputSchema);catalog.push(a)}});
  assert.deepEqual(catalog.filter(a=>a.availability==='bridge').map(a=>a.name).sort(),['classify_evidence','recovery_policy']);
  const action=catalog.find(a=>a.name==='classify_evidence');
  const args={wallet:'settled',operator:'issued',charges:1,tickets:1,detailsMatch:true,receiptPresent:true,receiptMatches:true,ticketPresent:true};
  validateData(action.inputSchema,args);
  assert.throws(()=>validateData(action.inputSchema,{...args,id:'private'}));
  assert.equal(action.execute(args).state,'confirmed');
  assert.equal(action.execute({...args,wallet:'unknown'}).state,'unknown');
  assert.equal(action.execute({...args,receiptMatches:false}).state,'conflict');
  assert.equal(action.execute({...args,charges:2}).automaticRetry,false);
});
