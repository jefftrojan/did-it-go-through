import {newIntent,localProviders,httpProviders,journal,recover,evaluate,recordPayment,recordTicket,noTicket} from './recovery.js';
const $=id=>document.getElementById(id);
const offlineFile=location.protocol==='file:' || window.THROUGH_STANDALONE;
const glyphs={
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 16v-5M12 7v.3',
 bus:'M5 18V5Q5 2 12 2T19 5V18H5M5 12H19M5 7H19M8 15H9M15 15H16M7 18V21M17 18V21',
 flask:'M9 3H15M10 3V10L4 19Q3 21 6 21H18Q21 21 20 19L14 10V3M8 14H16',
 activity:'M2 12H7L10 4L14 20L17 12H22',
 layers:'M2 7L12 2 22 7 12 12ZM2 12L12 17 22 12M2 17L12 22 22 17',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6V12L16 14',
 down:'M6 9L12 15 18 9',check:'M4 12L9 17 20 6',
 tick:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12L11 16 17 9',
 wifi:'M2 3L22 22M2 9Q4 7 6 7M10 5Q16 4 22 9M5 13Q8 10 10 11M15 11L19 13M9 17Q12 15 15 17M12 20H12.1',
 lock:'M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7V10M12 14V17',
 ticket:'M3 5H21V10A2 2 0 0 0 21 14V19H3V14A2 2 0 0 0 3 10ZM15 5V7M15 11V13M15 17V19',
 wallet:'M20 9V6H4A2 2 0 0 0 2 8V18Q2 20 4 20H20V16M20 10H15A3 3 0 0 0 15 16H21V10ZM3 6L16 2V6M15 13H15.1',
 search:'M18 10A8 8 0 1 1 2 10 8 8 0 1 1 18 10M16 16L22 22',
 refresh:'M21 11A9 9 0 1 0 19 18M21 4V11H14',warn:'M12 3L22 21H2ZM12 10V14M12 17V17.2',
 code:'M8 6L2 12L8 18M16 6L22 12L16 18M14 3L10 21'
};
const icon=k=>'<i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path d="'+glyphs[k]+'"/></svg></i>';
document.querySelectorAll('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon));
const escapeText=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const button=(act,label,cls='cta',ic='')=>'<button class="'+cls+'" data-act="'+act+'">'+(ic?icon(ic):'')+label+'</button>';
const menu=(id,items,value,ic)=>'<div class="chooser">'+icon(ic)+'<select id="'+id+'">'+Object.entries(items).map(([v,l])=>'<option value="'+v+'" '+(v===value?'selected':'')+'>'+l+'</option>').join('')+'</select>'+icon('down')+'</div>';
const kv=(k,v)=>'<div class="split"><span>'+k+'</span><strong>'+escapeText(v)+'</strong></div>';
const modeInfo={
 lost:['After ticket issuance','The charge and ticket go through, but the confirmation never reaches you.'],
 paid:['After payment','The wallet records the payment. Booking stops before the ticket is issued.'],
 offline:['During verification','The ticket is issued, but the wallet is unavailable for your first status check.'],
 declined:['Payment declined','The wallet rejects the payment. Verify that the operator issued no ticket.'],
 normal:['No interruption','Both services respond normally. The agent still checks both records.']
};
const states={ready:['Not booked','clock',''],unknown:['Unverified','wifi','warn'],paid:['Paid · No ticket','warn','warn'],confirmed:['Ticket issued','tick','ok'],declined:['Declined','warn','bad'],conflict:['Check records','warn','bad']};
const stateTag=s=>'<span class="flag '+states[s][2]+'">'+icon(states[s][1])+states[s][0]+'</span>';
const tomorrow=new Date(Date.now()+26*3600000).toISOString().slice(0,10);
const date=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
const time=ms=>new Date(ms).toTimeString().slice(0,8);
const wait=t=>new Promise(resolve=>setTimeout(resolve,t));
let store,providers,origins=null,op=null,mode='lost',seat='4A',busy='',start=Date.now(),apiKey='',model='alibaba/qwen3.8-flash',reviewIntent=null;
const log=(service,text,warn=false)=>{op.events.push({at:Date.now(),service,text,warn});store.save(op);render()};
function show(title,body){
  $('dialog-title').textContent=title;$('content').innerHTML=body;
  if(!$('dialog').open)$('dialog').showModal();
}
function fault(message){$('alert').textContent=message;$('alert').hidden=false}
function render(){
  const x=op?.intent,state=op?.state||'ready';
  $('details').innerHTML=[['Travel date',date(x?.day||tomorrow)],['Departure','07:30 CAT'],['Seat',x?.seat||seat],['Fare','25,000 RWF']].map(([k,v])=>'<div><span>'+k+'</span><strong>'+escapeText(v)+'</strong></div>').join('');
  $('flag').outerHTML=stateTag(state).replace('<span ','<span id="flag" ');
  $('serial').textContent=state==='confirmed'?op.ticket.number:x?'OP '+x.id.slice(0,8).toUpperCase():'KGL – KLA  /  01';
  $('barcode').innerHTML=Array.from(x?.id||'91eeb74370f6f70b6069205db74370fb',n=>'<b style="width:'+(1+parseInt(n,16)%4)+'px"></b>').join('');
  $('source').textContent=x?'OP '+x.id.slice(0,8).toUpperCase():'';
  $('records').disabled=!op||!!busy;
  $('environment').textContent=origins?'Three local services · SQLite records':offlineFile?'Standalone sandbox · Saved in this browser':'Browser sandbox · Local provider records';
  $('modelBtn').textContent=offlineFile?'Local recovery rules':apiKey?'Otari settings':'Agent settings';
  const events=op?.events.length?op.events:[{at:start,service:'System',text:'Ready for a simulated booking. No money will move.'}];
  $('events').innerHTML=events.slice(-6).map(e=>'<div class="row '+(e.warn?'warning':'')+'"><span class="stamp">'+time(e.at)+'</span><strong>'+icon(e.warn?'warn':({Wallet:'wallet',Operator:'bus',Recovery:'search',System:'tick',Booking:'ticket'}[e.service]||'activity'))+escapeText(e.service)+'</strong><span>'+escapeText(e.text)+'</span></div>').join('');
  let panel='';
  if(busy)panel='<h2>'+busy+'</h2><div class="hint">'+icon('clock')+'The operation ID is saved. You can reopen this page without resending a payment.</div><div class="end"><progress style="width:100%;accent-color:var(--green)" aria-label="Processing"></progress></div>';
  else if(!op)panel='<div class="split"><h2>Booking simulator</h2>'+button('seat','Change seat','link')+'</div>'+
    '<label class="field">Interruption point'+menu('mode',Object.fromEntries(Object.entries(modeInfo).map(([v,m])=>[v,m[0]])),mode,mode==='normal'?'tick':'wifi')+'</label>'+
    '<div class="hint">'+icon('info')+'<span>'+modeInfo[mode][1]+'</span></div>'+
    '<div class="end"><div class="split"><span>Total fare</span><h3>25,000 RWF</h3></div>'+button('review','Review booking','cta','ticket')+'<div class="center">'+icon('lock')+'Simulation only. No real charges.</div></div>';
  else{
    const instructions={
      unknown:['Did payment go through?',op.checked?'A provider could not confirm its record. Keep this reference and check again.':'The confirmation is missing. Check the wallet and ticket office before doing anything else.','check',op.checked?'Check again':'Recover booking','search'],
      paid:['Paid, but no ticket','The wallet confirms one charge. The ticket office has no matching ticket. Issue it against the existing receipt.','issue','Review ticket issuance','ticket'],
      confirmed:[op.recovered?'Ticket recovered':'Booking confirmed','The payment and ticket match the original booking. One charge, one seat.','print','Print ticket','ticket'],
      declined:['Payment declined','The wallet explicitly declined the charge and no ticket was issued. You can start a new booking.','new','New booking','refresh'],
      conflict:['Records do not match','Keep this reference for manual review. Further writes are blocked until the records agree.','check','Recheck records','search']
    };
    const [title,desc,act,label,ic]=instructions[state];
    const count=(v,name)=>v==null?name+' unknown':v+' '+name.toLowerCase()+(v===1?'':'s');
    panel='<h2>'+title+'</h2><p>'+desc+'</p><div class="chips"><span class="chip '+(op.payment?'ok':'warn')+'">'+count(op.payment?.charges,'Charge')+'</span><span class="chip '+(op.ticket?'ok':'warn')+'">'+count(op.ticket?.issued,'Ticket')+'</span></div>'+
      '<div class="end">'+button(act,label,'cta',ic)+(state==='confirmed'?button('new','New simulation','alt'):state==='unknown'?button('reload','Reload to test persistence','link','refresh'):button('evidence','Inspect provider records','link'))+'</div>';
  }
  $('controls').innerHTML=panel;
}
function destinations(){
  if(!origins)return '<p class="small">The wallet and ticket office use separate records in this browser.</p>';
  return '<div class="box"><b>Allow these sandbox services?</b><span class="mono">'+origins.payment+' · wallet<br>'+origins.ticket+' · ticket office</span><p>Send the operation ID and booking details to the ticket office. Allow both services to look up this ID for this action.</p></div>';
}
function review(onlyIssue){
  reviewIntent=onlyIssue?op.intent:newIntent(tomorrow,seat,mode);
  const x=reviewIntent;
  show(onlyIssue?'Issue this ticket?':'Confirm your booking',
    '<div class="box">'+kv('Route','Kigali to Kampala')+kv('Departure',x.day+' · 07:30 CAT')+kv('Seat',x.seat)+kv('Test case',modeInfo[x.mode][0])+kv('New charge',onlyIssue?'0 RWF':'25,000 RWF')+kv('Operation ID',x.id)+'</div>'+destinations()+
    '<p>'+(onlyIssue?'The ticket office will verify the existing receipt. It cannot submit another charge.':'This authorizes one sandbox booking, including payment, ticket issuance and status checks. No real money or seats are involved.')+'</p>'+
    button(onlyIssue?'issueNow':'pay',onlyIssue?'Issue against receipt':'Pay 25,000 RWF · Demo','cta',onlyIssue?'ticket':'lock')+button('close','Cancel','link'));
}
async function verify(recovery){
  const x=op.intent;
  busy='Checking both records…';
  log('Recovery',offlineFile?'Reading both records by operation ID.':'Delegating to the wallet and ticket readers in this browser.');
  const simulateOutage=x.mode==='offline'&&!op.checked;
  const readers={payment:simulateOutage?async()=>null:providers.payment,ticket:providers.ticket};
  let graphError=false;
  const run=offlineFile?undefined:async read=>{
    try{const {runGraph}=await import('./agent.js');await runGraph(read,{key:apiKey,model})}
    catch{graphError=true}
  };
  const [result]=await Promise.all([recover(x,readers,run,apiKey?30000:9000),wait(500)]);
  Object.assign(op,result,{checked:true,recovered:recovery||op.recovered});
  if(graphError)log('Recovery','The browser agent could not finish. Review agent settings or check again.',true);
  const {payment:p,ticket:t}=op;
  log('Wallet',p?p.status==='settled'?'Settled · '+p.receipt+' · 25,000 RWF':'Payment explicitly declined.':'No verified response. No second payment sent.',!p);
  log('Operator',t?t.issued?'Issued · '+t.number+' · seat '+t.intent.seat:'No ticket issued for this reference.':'Ticket record unavailable.',!t);
  log('Recovery',({unknown:'Outcome unknown. A new payment is blocked.',confirmed:'Matching receipt and seat verified. No duplicate charge.',paid:'Only ticket issuance is available. Payment is locked.',declined:'Decline verified. No charge or ticket.',conflict:'Inconsistent records. Manual review required.'})[result.state],['unknown','conflict'].includes(result.state));
}
async function execute(action){
  if(busy)return;
  $('dialog').close();$('alert').hidden=true;busy='Preparing operation…';
  const x=action==='pay'?reviewIntent:op.intent;
  const task=async()=>{
    if(action==='pay'){
      const active=store.list().find(r=>!['confirmed','declined'].includes(r.state));
      if(active){store.put('active',active.intent.id);throw Error('pending')}
      op=store.start(x);log('Booking','Saved intent for seat '+x.seat+' before sending payment.');
    }else{
      op=store.find(x.id);
      if(!op||!['unknown','paid','conflict'].includes(op.state))throw Error('changed');
    }
    if(action==='check')return verify(true);
    if(action==='issueNow'&&op.state!=='paid')throw Error('changed');
    busy=action==='pay'?'Booking your seat…':'Issuing ticket…';
    op.state='unknown';op.checked=false;op.payment=null;op.ticket=null;
    log(action==='pay'?'Booking':'Operator',action==='pay'?'One booking request sent to the ticket office.':'Ticket issuance requested against the existing payment.');
    const result=await Promise.allSettled([action==='pay'?providers.book(x):providers.issue(x),wait(500)]);
    if(result[0].status==='rejected'){
      log('System','Connection lost. The outcome is unknown. Do not pay again.',true);return;
    }
    await verify(action==='issueNow');
  };
  try{
    if(navigator.locks)await navigator.locks.request('through-journal',task);else await task();
  }catch(e){
    if(e.message==='pending'||e.message==='changed'){
      op=store.find(store.get('active'))||op;fault('This booking changed in another tab. The latest record is shown.');
    }else fault('Operation stopped. Check your stored reference before doing anything else.');
  }finally{busy='';reviewIntent=null;render()}
}
function historyPanel(){
  const rows=store.list();
  show('Booking history','<p>Saved on this browser. Opening a record never resubmits it.</p>'+
    (rows.length?'<div>'+rows.map(r=>'<button class="hist" data-act="open" data-ref="'+escapeText(r.intent.id)+'"><span>Kigali to Kampala<small>'+date(r.intent.day)+' · '+escapeText(r.intent.seat)+' · '+r.intent.id.slice(0,8)+'</small></span>'+stateTag(r.state)+'</button>').join('')+'</div>':'<div class="box">No bookings yet. Confirm a test booking to see it here.</div>'));
}
function evidence(){
 const x=op.intent,p=op.payment,t=op.ticket;
 show('Provider records','<p>Last verified responses for this operation. Unknown means the provider has not confirmed its result.</p>'+
  '<div class="box"><h3>Wallet</h3>'+kv('Status',p?.status??'Unknown')+kv('Charges',p?.charges??'Unknown')+kv('Receipt',p?.receipt||'—')+'</div>'+
  '<div class="box"><h3>Ticket office</h3>'+kv('Tickets',t?.issued??'Unknown')+kv('Ticket',t?.number||'—')+kv('Payment receipt',t?.receipt||'—')+'</div>'+
  '<code>Operation ID<br>'+escapeText(x.id)+'</code>'+button('copy','Copy operation ID','alt')+
  (!offlineFile?'<p>Inspect this ID independently at the <a target="_blank" rel="noopener" href="'+(origins?.payment||'./payment/')+'">wallet</a> or <a target="_blank" rel="noopener" href="'+(origins?.ticket||'./ticket/')+'">ticket office</a>.</p>':'')+
  button('export','Download operation log','alt','layers'));
}
function models(){
 if(offlineFile)return show('Local recovery rules','<p>This portable edition runs the same recovery policy against two separate browser records. For the nsDeploy agent network, provider sites and optional live model, run the full project.</p>'+button('close','Done'));
 show('Agent settings','<p>The default uses the nsDeploy runtime with deterministic tool selection. No API key or language model is required.</p><p>Optionally use your own Otari model to choose the read tools. It receives tool descriptions and statuses only. Your key stays in memory until this page reloads and is sent only to api.otari.ai.</p><label class="field">Model ID<input id="model" value="'+escapeText(model)+'"></label><label class="field">Otari API key<input autocomplete="off" type="password" id="key" placeholder="Leave blank for local mode"></label>'+button('setModel','Apply settings')+button('close','Cancel','link'));
}
function kit(){
 show('Developer kit','<p>Building an agent that pays on someone’s behalf? Give it two read tools to check payment and fulfillment. The recovery API cannot submit a payment.</p><pre>const result = await recover(intent, {\n  payment: readWallet,\n  ticket: readOperator\n});\n\n// Unknown stays blocked.\nif (result.state === "confirmed") {\n  showTicket(result.ticket);\n}</pre>'+
 '<div class="box"><h3>Run a local stress test</h3><p>500 synthetic bookings across five cases. Each includes five duplicate deliveries to test the record functions in memory.</p><div id="result"></div>'+button('benchmark','Run 500 cases','alt','activity')+'</div>'+
 (offlineFile?'':'<p>Other sites can call <code>classify_evidence</code> with counts and match flags. Operation IDs stay on the caller’s site.</p><p><a href="./agent-manifest.json" target="_blank">Agent manifest</a> · <a href="./through.network.json" target="_blank">Network</a> · <a href="./recovery.js" download>Download SDK</a> · <a href="https://github.com/jefftrojan/did-it-go-through#use-the-classifier-in-another-workflow" target="_blank" rel="noopener">Subscription example</a></p>')+
 '<p><a href="https://github.com/jefftrojan/did-it-go-through" target="_blank" rel="noopener">View source on GitHub</a></p>');
}
async function benchmark(){
 const output=$('result');output.textContent='Running…';await wait(50);
 let passed=0,charges=0,tickets=0;
 for(let i=0;i<500;i++){
   const mode=Object.keys(modeInfo)[i%5],x=newIntent(tomorrow,'4A',mode);
   let p,t;
   for(let j=0;j<6;j++){p=recordPayment(x,p);if(!['paid','declined'].includes(mode))t=recordTicket(x,p,t)}
   const state=evaluate(x,mode==='offline'?null:p,t||noTicket(x));
   if(state===({paid:'paid',declined:'declined',offline:'unknown'}[mode]||'confirmed'))passed++;
   charges+=p.charges;tickets+=t?.issued||0;
 }
 output.textContent=passed+'/500 expected outcomes · '+charges+' charges · '+tickets+' tickets. Expected 400 charges and 300 tickets.';
}
function help(){
 show('How it works','<p>Through helps developers build agents that can check an interrupted transaction. A payment receipt proves a charge. A separate record shows whether the user got what they paid for. This demo uses a ticket as that second record.</p><div class="box"><h3>1. Interrupt a booking</h3><p>Use the default case. Approve the demo payment. The ticket office saves the ticket, then the confirmation is lost.</p></div><div class="box"><h3>2. Reload the page</h3><p>The operation ID was saved before checkout. Even after a refresh, the payment button stays locked.</p></div><div class="box"><h3>3. Recover your ticket</h3><p>Read both records. Check that the amount, trip, seat and receipt match. Open View records to inspect the proof.</p></div><p>Each new simulation has its own inventory. The tickets and charges are fictional.</p>'+button('close','Got it'));
}
async function act(name,b){
 if(name==='close')return $('dialog').close();
 if(busy)return;
 switch(name){
 case 'home':window.scrollTo({top:0,behavior:'smooth'});break;
 case 'history':historyPanel();break;
 case 'kit':kit();break;
 case 'help':help();break;
 case 'benchmark':await benchmark();break;
 case 'models':models();break;
 case 'setModel':apiKey=$('key').value.trim();model=$('model').value.trim()||'alibaba/qwen3.8-flash';$('key').value='';$('dialog').close();render();break;
 case 'seat':show('Choose a seat','<p>Demo coach · Seats A are by the window and B are on the aisle.</p><div class="seats">'+['4A','4B','5A','5B','6A','6B'].map(s=>button('seat'+s,s,s===seat?'selected':'')).join('')+'</div>');break;
 case 'review':review(false);break;
 case 'issue':review(true);break;
 case 'pay':case 'issueNow':case 'checkNow':await execute(name==='checkNow'?'check':name);break;
 case 'check':if(origins)show('Verify booking',destinations()+'<code>Read only · '+op.intent.id+'</code>'+button('checkNow','Allow both lookups')+button('close','Cancel','link'));else await execute('check');break;
 case 'new':{
   const pending=store.list().find(r=>!['confirmed','declined'].includes(r.state));
   if(pending){op=pending;store.put('active',op.intent.id);fault('Resolve this pending booking before starting another.');}
   else {store.put('active',null);op=null;start=Date.now();$('alert').hidden=true}
   render();break;
 }
 case 'open':op=store.find(b.dataset.ref);store.put('active',op.intent.id);$('dialog').close();render();break;
 case 'reload':location.reload();break;
 case 'print':window.print();break;
 case 'evidence':evidence();break;
 case 'copy':try{await navigator.clipboard.writeText(op.intent.id);b.textContent='Copied'}catch{b.textContent='Select the reference above to copy it manually'}break;
 case 'export':{
  const link=document.createElement('a');link.download='through-'+op.intent.id.slice(0,8)+'.json';link.href=URL.createObjectURL(new Blob([JSON.stringify(op,null,2)],{type:'application/json'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);break;
 }
 default:if(/^seat[456][AB]$/.test(name)){seat=name.slice(4);$('dialog').close();render()}
 }
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b)act(b.dataset.act,b).catch(()=>fault('Unable to complete this action. Check your saved records.'))});
document.addEventListener('change',e=>{if(e.target.id==='mode'){mode=e.target.value;render();$('mode').focus()}});
window.addEventListener('storage',e=>{if(e.key?.startsWith('through.v1.op.')&&!busy&&store){const row=store.get(e.key.slice("through.v1.".length));if(row&&(!op||row.intent.id===op.intent.id)){op=row;render()}}});
async function init(){
 if(!offlineFile){
  const config=await (await fetch('./settings.json',{cache:'no-store'})).json();
  if(config.origins){
   const {home,payment,ticket}=config.origins;
   if(home!==location.origin||![payment,ticket].every(u=>/^http:\/\/127\.0\.0\.1:\d+$/.test(u)))throw Error('Bad provider config');
   origins=config.origins;
  }
 }
 store=journal(localStorage);store.put('health',true);
 providers=origins?httpProviders(origins):offlineFile?localProviders(store):(await import('./worker-client.js')).offices;
 op=store.find(store.get('active'))||store.list().find(r=>!['confirmed','declined'].includes(r.state))||null;
 render();
}
init().catch(()=>fault('This sandbox needs browser storage and its local configuration. Open the standalone HTML in a normal browser window or use the project server.'));
