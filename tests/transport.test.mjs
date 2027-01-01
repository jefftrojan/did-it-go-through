import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {launch} from '../server.mjs';
import {httpProviders,newIntent,recover} from '../dist/recovery.js';

test('loopback: lose the HTTP response, restart the services, recover and compare receipt IDs',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'through-'));
 const port=23000+Math.floor(Math.random()*18000);
 let host;
 try {
  try{host=await launch(port,dir)}
  catch(e){
   if(e.code==='EPERM'||e.code==='EACCES')return t.skip('Loopback sockets unavailable in this environment');
   throw e;
  }
  const p=httpProviders(host.origins),x=newIntent('2027-01-11','4B','lost');
  for(const origin of Object.values(host.origins)){
   const manifest=await (await fetch(origin+'/agent-manifest.json')).json();
   const graph=await fetch(new URL(manifest.networks[0].hocon,origin));
   assert.ok(graph.ok);assert.match(graph.headers.get('content-type'),/json/);
   assert.equal((await fetch(origin+'/runtime/generated/graph.gen.mjs')).status,200);
  }
  await assert.rejects(p.book(x));
  await host.close();host=null;host=await launch(port,dir);
  const r=await recover(x,p);
  assert.equal(r.state,'confirmed');assert.equal(r.payment.receipt,r.ticket.receipt);
  const partial=newIntent('2027-01-11','5A','paid');
  await assert.rejects(p.book(partial));
  assert.equal((await recover(partial,p)).state,'paid');
  const [a,b]=await Promise.all([p.issue(partial),p.issue(partial)]);
  assert.deepEqual(a,b);assert.equal((await recover(partial,p)).state,'confirmed');
 }finally{
  await host?.close();rmSync(dir,{recursive:true,force:true});
 }
});
