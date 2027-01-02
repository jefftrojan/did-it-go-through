// Through recovery kit. No network privileges other than the two supplied read operations.
export const MODES = ['lost', 'paid', 'declined', 'offline', 'normal'];
export const INTENT = ['id','from','to','day','time','seat','fare','currency','mode'];
// Keep legacy travel intents readable, including operations saved before the switcher.
export const OFFERS = Object.freeze({
  subscription:Object.freeze({account:'Studio 14',plan:'Pro',period:'30 days',amount:12000}),
  topup:Object.freeze({recipient:'Demo line 042',bundle:'5 GB',period:'7 days',amount:3500})
});
const fieldsFor=x=>x.kind===undefined?INTENT:
  Object.hasOwn(OFFERS,x.kind)?['kind','id','day','currency','mode',...Object.keys(OFFERS[x.kind])]:null;
export const sameIntent=(a,b)=>!!a&&!!b&&a.kind===b.kind&&
  !!fieldsFor(a)?.every(k=>Object.hasOwn(a,k)&&Object.hasOwn(b,k)&&a[k]===b[k]);
export function validateIntent(x) {
  if (!x || typeof x.id!=='string' || !/^[a-f0-9]{32}$/.test(x.id) ||
      !/^20\d\d-\d\d-\d\d$/.test(x.day) || new Date(x.day+'T12:00Z').toISOString().slice(0,10)!==x.day ||
      x.currency!=='RWF'|| !MODES.includes(x.mode)) throw Error('Invalid operation');
  const fields=fieldsFor(x);
  if(!fields||!fields.every(k=>Object.hasOwn(x,k))||Object.keys(x).some(k=>!fields.includes(k)))
    throw Error('Unexpected operation fields');
  if(x.kind===undefined){
    if(x.from!=='Kigali'||x.to!=='Kampala'||x.time!=='07:30'||!['4A','4B','5A','5B','6A','6B'].includes(x.seat)||x.fare!==25000)
      throw Error('Invalid journey');
  }else if(!Object.entries(OFFERS[x.kind]).every(([k,v])=>x[k]===v))throw Error('Invalid offer');
  return Object.fromEntries(fields.map(k=>[k,x[k]]));
}
const operationId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)), n=>n.toString(16).padStart(2,'0')).join('');
export function newIntent(day,seat,mode) {
  return validateIntent({id:operationId(),day,seat,mode,from:'Kigali',to:'Kampala',time:'07:30',fare:25000,currency:'RWF'});
}
export function newOperation(kind,day,mode,seat='4A'){
  if(kind==='travel')return newIntent(day,seat,mode);
  if(!Object.hasOwn(OFFERS,kind))throw Error('Unknown workflow');
  return validateIntent({id:operationId(),kind,day,mode,currency:'RWF',...OFFERS[kind]});
}
export function evaluate(intent, payment, ticket) {
  // Only positive evidence can authorize progress. Absence isn't rejection.
  if (!payment || !ticket) return 'unknown';
  if (!sameIntent(intent,payment.intent) || !sameIntent(intent,ticket.intent)) return 'conflict';
  return classify({
    wallet:payment.status,operator:ticket.status,charges:payment.charges,tickets:ticket.issued,
    detailsMatch:true,receiptPresent:!!payment.receipt,
    receiptMatches:ticket.receipt===payment.receipt,ticketPresent:!!ticket.number
  });
}
// Public, stateless peer action. The caller compares personal fields on its own origin.
export function classify({wallet,operator,charges,tickets,detailsMatch,receiptPresent,receiptMatches,ticketPresent}){
  if(wallet==='unknown'||operator==='unknown')return 'unknown';
  if(detailsMatch!==true)return 'conflict';
  if(operator==='none' && (tickets!==0||ticketPresent!==false))return 'conflict';
  if(wallet==='declined' && charges===0 && !receiptPresent && operator==='none')return 'declined';
  if(wallet!=='settled'||charges!==1||receiptPresent!==true)return 'conflict';
  if(operator==='none')return 'paid';
  if(operator==='issued'&&tickets===1&&receiptMatches===true&&ticketPresent===true)return 'confirmed';
  return 'conflict';
}
export async function recover(intent, providers, run, timeout=5000) {
  const evidence={payment:null,ticket:null}, seen=new Set();
  let closed=false, timer;
  const read=async name=>{
    if (closed || seen.has(name) || !['payment','ticket'].includes(name)) return {status:'unavailable'};
    seen.add(name);
    try {
      const value=await providers[name](intent);
      if (!closed && value) evidence[name]=value;
      return {status:value?.status || 'unavailable'};
    } catch {return {status:'unavailable'}}
  };
  const work=async()=>{
    if (run) await run(read);
    else await Promise.all(['payment','ticket'].map(read));
  };
  try {
    await Promise.race([work(),new Promise(resolve=>{timer=setTimeout(resolve,timeout)})]);
  } catch { /* Any missing read leaves this operation unresolved. */ }
  finally {closed=true;clearTimeout(timer)}
  return {...evidence, state:evaluate(intent,evidence.payment,evidence.ticket)};
}
export function recordPayment(intent, prior) {
  intent=validateIntent(intent);
  if(prior && !sameIntent(prior.intent,intent)) throw Error('Operation already bound to other details');
  if(prior) return prior;
  const deny=intent.mode==='declined';
  return {intent,status:deny?'declined':'settled',charges:deny?0:1,
    receipt:deny?null:'PAY-'+intent.id.slice(0,10).toUpperCase(),at:Date.now()};
}
export function recordTicket(intent, payment, prior) {
  intent=validateIntent(intent);
  if(!sameIntent(payment?.intent,intent)||payment.status!=='settled'||payment.charges!==1||!payment.receipt) throw Error('Payment not verified');
  if(prior && evaluate(intent,payment,prior)!=='confirmed') throw Error('Conflicting ticket');
  return prior || {intent,status:'issued',issued:1,receipt:payment.receipt,
    number:({subscription:'SUB-',topup:'NET-'}[intent.kind]||'KGL-')+intent.id.slice(-10).toUpperCase(),at:Date.now()};
}
export const noTicket=intent=>({intent,status:'none',issued:0});
export function journal(storage) {
  const prefix='through.v1.';
  const get=k=>JSON.parse(storage.getItem(prefix+k)||'null');
  const put=(k,v)=>storage.setItem(prefix+k,JSON.stringify(v));
  const save=row=>{put('op.'+row.intent.id,row);return row};
  return {
    get,put,save, find:id=>get('op.'+id),
    list:()=>Object.keys(storage).filter(k=>k.startsWith(prefix+'op.')).map(k=>get(k.slice(prefix.length))).filter(Boolean).sort((a,b)=>b.created-a.created),
    start(intent) {
      validateIntent(intent);
      if(get('op.'+intent.id))throw Error('Duplicate operation');
      const row=save({intent,created:Date.now(),state:'unknown',events:[]});
      put('active',intent.id);
      return row;
    }
  };
}
export function localProviders(store) {
  // Single-browser sandbox. Only the three-origin server provides durable independent stores.
  const payment=async x=>store.get('pay.'+x.id);
  const ticket=async x=>store.get('pass.'+x.id)||noTicket(x);
  const issue=async x=>{
    const t=recordTicket(x,await payment(x),store.get('pass.'+x.id));
    store.put('pass.'+x.id,t);return t;
  };
  return {payment,ticket,issue,async book(x){
    const p=recordPayment(x,await payment(x));store.put('pay.'+x.id,p);
    if(p.status==='declined')return p;
    if(x.mode!=='paid')await issue(x);
    if(x.mode!=='normal')throw Error('Connection interrupted');
    return p;
  }};
}
export function httpProviders(urls) {
  const request=async (base,path,data)=>{
    const res=await fetch(base+path,{method:data?'POST':'GET',headers:data?{'Content-Type':'application/json'}:{},
      body:data?JSON.stringify(data):undefined,cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!res.ok) throw Error('Provider returned '+res.status);
    return res.json();
  };
  return {
    payment:x=>request(urls.payment,'/api/payment/'+x.id),
    ticket:x=>request(urls.ticket,'/api/ticket/'+x.id).then(t=>t||noTicket(x)),
    book:x=>request(urls.ticket,'/api/book',x),
    issue:x=>request(urls.ticket,'/api/issue',x)
  };
}
