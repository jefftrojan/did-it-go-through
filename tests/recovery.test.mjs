import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newIntent,validateIntent,evaluate,recordPayment,recordTicket,noTicket,recover,journal,localProviders} from '../dist/recovery.js';
import {perform} from '../dist/database.js';
import {ledger,handlers} from '../server.mjs';
const intent=(mode='lost')=>newIntent('2027-01-11','4A',mode);
const storage=()=>Object.create({getItem(k){return this[k]??null},setItem(k,v){this[k]=v}});
test('lost ACK survives journal restart, and recovery cannot invoke writes',async()=>{
 const disk=storage(),x=intent(),a=journal(disk);a.start(x);
 await assert.rejects(localProviders(a).book(x));
 const b=journal(disk),providers=localProviders(b);
 assert.equal(b.find(b.get('active')).state,'unknown');
 const before=JSON.stringify(disk);
 for(let i=0;i<10;i++){
  const r=await recover(x,providers);assert.equal(r.state,'confirmed');
  assert.equal(r.payment.charges,1);assert.equal(r.ticket.issued,1);
 }
 assert.equal(JSON.stringify(disk),before);
 assert.throws(()=>b.start(x));
});
test('lost payment ACK allows only issuance with an existing receipt',async()=>{
 const x=intent('paid'),p=localProviders(journal(storage()));
 await assert.rejects(p.issue(x));await assert.rejects(p.book(x));
 const before=await recover(x,p);assert.equal(before.state,'paid');
 await Promise.all([p.issue(x),p.issue(x)]);
 const after=await recover(x,p);assert.equal(after.state,'confirmed');
 assert.deepEqual(after.payment,before.payment);
});
test('every immutable field, charge count, ticket count and receipt must agree',()=>{
 const x=intent(),p=recordPayment(x),t=recordTicket(x,p);
 for(const key of Object.keys(x)){
  const other={...x,[key]:'changed'};
  assert.equal(evaluate(x,{...p,intent:other},t),'conflict');
  assert.equal(evaluate(x,p,{...t,intent:other}),'conflict');
 }
 for(const bad of [{issued:2},{number:null},{receipt:'other'},{issued:0},{status:'pending'}])
  assert.equal(evaluate(x,p,{...t,...bad}),'conflict');
 assert.equal(evaluate(x,{...p,charges:2},t),'conflict');
 assert.throws(()=>validateIntent({...x,fare:1}));assert.throws(()=>validateIntent({...x,day:'2027-02-31'}));
});
test('missing proof, timeouts, read errors and invented model answers cannot confirm',async()=>{
 const x=intent(),p=recordPayment(x),t=recordTicket(x,p);
 for(const payment of [()=>null,()=>Promise.reject(Error()),()=>new Promise(()=>{})]){
  assert.equal((await recover(x,{payment,ticket:()=>t},undefined,15)).state,'unknown');
 }
 assert.equal((await recover(x,{payment:()=>p,ticket:()=>t},async()=> 'confirmed')).state,'unknown');
 let count=0;
 await recover(x,{payment:()=>{count++;return p}},async read=>{await read('payment');await read('payment');await read('book')});assert.equal(count,1);
});
test('declined is distinct from missing payment and conflicting evidence',async()=>{
 const x=intent('declined'),p=recordPayment(x);
 assert.equal(evaluate(x,p,noTicket(x)),'declined');assert.equal(evaluate(x,p,null),'unknown');
 assert.equal(evaluate(x,p,{intent:x,status:'issued',issued:1}),'conflict');assert.throws(()=>recordTicket(x,p));
});
test('SQLite handles concurrent duplicate submissions and mismatched payloads',async()=>{
 const pay=ledger(),pass=ledger();
 const service=handlers(pay,pass,async(path,x)=>x?service.authorize(x):pay.read(path.split('/')[1]));
 try{
   for(const mode of ['paid','lost','normal','offline','declined']){
    const x=intent(mode);const acks=await Promise.all(Array.from({length:20},()=>service.book(x)));
    assert.equal(!!acks[0].disconnect,!['normal','declined'].includes(mode));
    if(mode==='paid'){assert.equal(pass.read(x.id),null);await service.issue(x)}
    const result=evaluate(x,pay.read(x.id),pass.read(x.id)||noTicket(x));
    assert.equal(result,mode==='declined'?'declined':'confirmed');
    assert.throws(()=>service.authorize({...x,seat:'5B'}));
    await assert.rejects(service.issue({...x,seat:'5A'}));
   }
 }finally{pay.close();pass.close()}
});
test('500 browser-provider scenarios and 2500 duplicate deliveries preserve cardinality',async()=>{
 const tables={payment:new Map(),ticket:new Map()};
 const tx=async(role,id,make)=>{const db=tables[role];if(make)db.set(id,make(db.get(id)));return db.get(id)};
 for(let i=0;i<500;i++){
   const mode=['lost','paid','normal','declined','offline'][i%5],x=intent(mode);
   for(let j=0;j<6;j++)await perform('book',x,tx);
   const p=await perform('payment',x,tx),t=await perform('ticket',x,tx)||noTicket(x);
   assert.equal(evaluate(x,mode==='offline'?null:p,t),({lost:'confirmed',paid:'paid',normal:'confirmed',declined:'declined',offline:'unknown'})[mode]);
 }
 assert.equal(tables.payment.size,500);
 assert.equal([...tables.payment.values()].reduce((n,p)=>p.charges+n,0),400);
 assert.equal(tables.ticket.size,300);
});

import {newOperation} from '../dist/recovery.js';
for(const kind of ['subscription','topup','travel'])test(kind+' verifies its own request and never replays a charge',async()=>{
 const store=journal(storage()),providers=localProviders(store);
 for(const mode of ['lost','paid','offline','declined','normal']){
   const x=newOperation(kind,'2027-01-11',mode);
   if(['normal','declined'].includes(mode))await providers.book(x);
   else await assert.rejects(providers.book(x));
   if(mode==='offline')assert.equal((await recover(x,{...providers,payment:async()=>null})).state,'unknown');
   const before=await recover(x,providers);
   assert.equal(before.state,mode==='declined'?'declined':mode==='paid'?'paid':'confirmed');
   if(mode==='declined')continue;
   await providers.issue(x);await providers.issue(x);
   const r=await recover(x,providers);
   assert.equal(r.state,'confirmed');assert.deepEqual(r.payment,before.payment);
   assert.equal(r.ticket.issued,1);assert.equal(r.payment.charges,1);
   for(const field of Object.keys(x)){
     const other={...x,[field]:'wrong'};
     assert.equal(evaluate(x,r.payment,{...r.ticket,intent:other}),'conflict');
   }
   const other={...newOperation(kind==='subscription'?'topup':'subscription',x.day,mode),id:x.id};
   await assert.rejects(providers.issue(other));await assert.rejects(providers.book(other),/already bound/);
   assert.throws(()=>validateIntent({...x,amount:1}));
 }
});
