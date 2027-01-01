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
