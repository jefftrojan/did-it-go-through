import {validateIntent,recordPayment,recordTicket} from './recovery.js?v=3';
// Independent stores. Respond only on transaction completion, after IndexedDB commits.
export async function transaction(role,id,make){
  if(!['payment','ticket'].includes(role)||!/^[0-9a-f]{32}$/.test(id))throw Error('Invalid reference');
  const db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('through.v1.'+role,1);
    r.onupgradeneeded=()=>r.result.createObjectStore('records');
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error);
  });
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('records',make?'readwrite':'readonly');
    const store=tx.objectStore('records'),q=store.get(id);
    let value,problem;
    q.onsuccess=()=>{
      try{value=make?make(q.result):q.result;if(make&&!q.result)store.add(value,id)}
      catch(err){problem=err;tx.abort()}
    };
    tx.oncomplete=()=>resolve(value||null);
    tx.onabort=()=>reject(problem||tx.error);
  })}finally{db.close()}
}
export async function perform(action,x,transact=transaction){
  x=validateIntent(x);
  if(action==='payment'||action==='ticket')return transact(action,x.id);
  if(!['book','issue'].includes(action))throw Error('No such action');
  const payment=await transact('payment',x.id,action==='book'?prev=>recordPayment(x,prev):null);
  if(action==='book'&&(payment.status==='declined'||x.mode==='paid'))return payment;
  return transact('ticket',x.id,prev=>recordTicket(x,payment,prev));
}
