import {newOperation,OFFERS,localProviders,httpProviders,journal,recover,evaluate,recordPayment,recordTicket,noTicket} from './recovery.js?v=3';
const $=id=>document.getElementById(id);
const offlineFile=location.protocol==='file:' || window.THROUGH_STANDALONE;
const glyphs={
 phone:'M6 3Q6 2 7 2H17Q18 2 18 3V21Q18 22 17 22H7Q6 22 6 21ZM11 18H13',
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
const flows={
 subscription:{label:'Subscription',icon:'layers',name:'Pro plan renewal',service:'Access service',unit:'activation',
   delivered:'Plan activated',missing:'Plan inactive',action:'Activate plan',point:'After activation',review:'Review renewal',
   summary:'Studio 14 · Pro workspace · 30 days',details:x=>[['Workspace',x.account],['Plan',x.plan],['Access period',x.period]]},
 topup:{label:'Mobile top-up',icon:'phone',name:'5 GB data bundle',service:'Mobile carrier',unit:'top-up',
   delivered:'Data credited',missing:'Data missing',action:'Credit bundle',point:'After data credit',review:'Review top-up',
   summary:'Demo line 042 · Valid for 7 days',details:x=>[['Recipient',x.recipient],['Data',x.bundle],['Valid for',x.period]]},
 travel:{label:'Travel',icon:'bus',name:'Kigali to Kampala',service:'Ticket office',unit:'ticket',
   delivered:'Ticket issued',missing:'No ticket',action:'Issue ticket',point:'After ticket issuance',review:'Review booking',
   details:x=>[['Journey','Kigali to Kampala'],['Departure',x.day+' · 07:30 CAT'],['Seat',x.seat]]}
};
const workflow=x=>x.kind||'travel';
const unresolved=r=>!['confirmed','declined'].includes(r.state);
const pendingFor=k=>store.list().find(r=>workflow(r.intent)===k&&unresolved(r));
const valueOfIntent=x=>(x.amount??x.fare).toLocaleString('en-US')+' RWF';
const scenarios=f=>({
 lost:[f.point,'Both services save their records, but the confirmation never reaches the agent.'],
 paid:['After payment','The wallet settles the charge. The '+f.service.toLowerCase()+' stops before completing the '+f.unit+'.'],
 offline:['During verification','Both steps finish. The wallet is unavailable for the first status check.'],
 declined:['Payment declined','The wallet rejects the payment. The agent checks that nothing was delivered.'],
 normal:['No interruption','Both services respond normally. The agent still checks both records.']
});
const states={ready:['Ready','clock',''],unknown:['Unverified','wifi','warn'],paid:['Paid · Incomplete','warn','warn'],confirmed:['Confirmed','tick','ok'],declined:['Declined','warn','bad'],conflict:['Check records','warn','bad']};
const stateTag=s=>'<span class="flag '+states[s][2]+'">'+icon(states[s][1])+states[s][0]+'</span>';
const tomorrow=new Date(Date.now()+26*3600000).toISOString().slice(0,10);
const today=new Date().toISOString().slice(0,10);
const date=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
const time=ms=>new Date(ms).toTimeString().slice(0,8);
const wait=t=>new Promise(resolve=>setTimeout(resolve,t));
let kind='subscription',store,providers,origins=null,op=null,mode='lost',seat='4A',busy='',start=Date.now(),apiKey='',model='alibaba/qwen3.8-flash',reviewIntent=null;
const makeIntent=(k,m)=>newOperation(k,k==='travel'?tomorrow:today,m,seat);
const log=(service,text,warn=false)=>{op.events.push({at:Date.now(),service,text,warn});store.save(op);render()};
function show(title,body){
  $('dialog-title').textContent=title;$('content').innerHTML=body;
  if(!$('dialog').open)$('dialog').showModal();
}
function fault(message){$('alert').textContent=message;$('alert').hidden=false}
function renderProof(x,state,f,amount){
  const p=op?.payment,t=op?.ticket;
  const summary=f.summary||date(x?.day||tomorrow)+' · 07:30 CAT · Seat '+(x?.seat||seat);
  const missing=busy?'Checking…':x?'Unknown':'Waiting';
  const row=(ic,name,detail,label,style)=>'<div class="provider"><div class="node">'+icon(ic)+'</div><div><b>'+name+'</b><small>'+escapeText(detail)+'</small></div><span class="chip '+style+'">'+label+'</span></div>';
  const caution=state==='conflict'?'bad':'ok';
  $('proof').innerHTML='<div class="summary '+kind+'"><div class="split"><span class="cap">'+icon(f.icon)+f.label+'</span>'+stateTag(state)+'</div><h2>'+f.name+'</h2><p>'+escapeText(summary)+'</p><strong>'+amount+'</strong></div>'+
   '<div class="checks">'+
    row('wallet','Payment provider',p?.receipt||(p?'No charge':'Check for a settled charge'),p?(p.charges?'Settled':'Declined'):missing,p?(p.charges?caution:'bad'):x?'warn':'')+
    row(f.icon,f.service,t?.number||(t?'No matching record':'Check for a matching '+f.unit),t?(t.issued?f.delivered:f.missing):missing,t?(t.issued?caution:'warn'):x?'warn':'')+'</div>';
}
function render(){
  const x=op?.intent,state=op?.state||'ready';
  if(x)kind=workflow(x);
  const f=flows[kind],modeInfo=scenarios(f),amount=valueOfIntent(x||OFFERS[kind]||{fare:25000});
  $('workflows').innerHTML=Object.entries(flows).map(([k,v])=>'<button data-act="switch" data-kind="'+k+'" aria-pressed="'+(k===kind)+'" '+(busy?'disabled':'')+'>'+icon(v.icon)+v.label+(k!==kind&&pendingFor(k)?'<span class="dot" aria-label="pending"></span>':'')+'</button>').join('');
  renderProof(x,state,f,amount);
  $('source').textContent=x?'OP '+x.id.slice(0,8).toUpperCase():'';
  $('records').disabled=!op||!!busy;
  $('environment').textContent=origins?'Three local services · SQLite records':offlineFile?'Standalone sandbox · Saved in this browser':'Browser sandbox · Local provider records';
  $('modelBtn').textContent=offlineFile?'Local recovery rules':apiKey?'Otari settings':'Agent settings';
  const events=op?.events.length?op.events:[{at:start,service:'System',text:'Ready to simulate a transaction. No real money will move.'}];
  $('events').innerHTML=events.slice(-6).map(e=>'<div class="row '+(e.warn?'warning':'')+'"><span class="stamp">'+time(e.at)+'</span><strong>'+icon(e.warn?'warn':({Wallet:'wallet',Provider:f.icon,Recovery:'search',System:'tick',Agent:'layers'}[e.service]||'activity'))+escapeText(e.service)+'</strong><span>'+escapeText(e.text)+'</span></div>').join('');
  let panel='';
  if(busy)panel='<h2>'+busy+'</h2><div class="hint">'+icon('clock')+'The operation ID is saved. You can reopen this page without resending a payment.</div><div class="end"><progress style="width:100%;accent-color:var(--green)" aria-label="Processing"></progress></div>';
  else if(!op)panel='<div class="split"><h2>Simulate a transaction</h2>'+(kind==='travel'?button('seat','Change seat','link'):'')+'</div>'+
    '<label class="field">Interruption point'+menu('mode',Object.fromEntries(Object.entries(modeInfo).map(([v,m])=>[v,m[0]])),mode,mode==='normal'?'tick':'wifi')+'</label>'+
    '<div class="hint">'+icon('info')+'<span>'+modeInfo[mode][1]+'</span></div>'+
    '<div class="end"><div class="split"><span>Demo payment</span><h3>'+amount+'</h3></div>'+button('review',f.review,'cta',f.icon)+'<div class="center">'+icon('lock')+'Simulation only. No real charges.</div></div>';
  else{
    const instructions={
      unknown:['Did it go through?',op.checked?'One provider could not confirm its record. Payment stays locked. Check again to finish verification.':'The confirmation never arrived. Ask the agent to check the payment and the '+f.unit+' using the original reference.','check',op.checked?'Check again':'Recover transaction','search'],
      paid:['Paid, but incomplete','The wallet confirms one charge. The '+f.service.toLowerCase()+' confirms there is no '+f.unit+'. Finish that step against the existing receipt for 0 RWF.','issue','Review '+f.unit,f.icon],
      confirmed:[f.delivered,'The receipt and the original request match both records. The agent verified one payment and one '+f.unit+'.','print','Print receipt','layers'],
      declined:['Payment declined','The wallet declined the charge. The '+f.service.toLowerCase()+' confirms no '+f.unit+'.','new','New simulation','refresh'],
      conflict:['Records do not match','Keep this reference for manual review. Further writes are blocked until the records agree.','check','Recheck records','search']
    };
    const [title,desc,act,label,ic]=instructions[state];
    const count=(v,name)=>v==null?name+' unknown':v+' '+name+(v===1?'':'s');
    panel='<h2>'+title+'</h2><p>'+desc+'</p><div class="chips"><span class="chip '+(op.payment?'ok':'warn')+'">'+count(op.payment?.charges,'charge')+'</span><span class="chip '+(op.ticket?'ok':'warn')+'">'+count(op.ticket?.issued,f.unit)+'</span></div>'+
      '<div class="end">'+button(act,label,'cta',ic)+(state==='confirmed'?button('new','New simulation','alt'):state==='unknown'?button('reload','Reload to test persistence','link','refresh'):button('evidence','Inspect provider records','link'))+'</div>';
  }
  $('controls').innerHTML=panel;
}
function destinations(){
  if(!origins)return '<p class="small">The wallet and fulfillment service keep separate records in this browser.</p>';
  return '<div class="box"><b>Allow these sandbox services?</b><span class="mono">'+origins.payment+' · wallet<br>'+origins.ticket+' · fulfillment</span><p>Share this operation reference with both services. The fulfillment service receives the approved details when you submit a request.</p></div>';
}
function review(onlyIssue){
  reviewIntent=onlyIssue?op.intent:makeIntent(kind,mode);
  const x=reviewIntent,f=flows[kind],amount=valueOfIntent(x);
  show(onlyIssue?f.action+'?':'Confirm transaction',
    '<div class="box">'+f.details(x).map(pair=>kv(...pair)).join('')+kv('Test case',scenarios(f)[x.mode][0])+kv('New charge',onlyIssue?'0 RWF':amount)+kv('Operation ID',x.id)+'</div>'+destinations()+
    '<p>'+(onlyIssue?'The provider will use the existing receipt. This action cannot submit another charge.':'Approve one simulated payment, the '+f.unit+' and both status checks. No real money will move.')+'</p>'+
    button(onlyIssue?'issueNow':'pay',onlyIssue?f.action+' for 0 RWF':'Pay '+amount+' · Demo','cta',onlyIssue?f.icon:'lock')+button('close','Cancel','link'));
}
async function verify(recovery){
  const x=op.intent,f=flows[workflow(x)];
  busy='Checking both records…';
  log('Recovery',offlineFile?'Reading both records by operation ID.':'Delegating to the payment and fulfillment readers in this browser.');
  const simulateOutage=x.mode==='offline'&&!op.checked;
  const readers={payment:simulateOutage?async()=>null:providers.payment,ticket:providers.ticket};
  let graphError=false;
  const run=offlineFile?undefined:async read=>{
    try{const {runGraph}=await import('./agent.js?v=3');await runGraph(read,{key:apiKey,model})}
    catch{graphError=true}
  };
  const [result]=await Promise.all([recover(x,readers,run,apiKey?30000:9000),wait(500)]);
  Object.assign(op,result,{checked:true,recovered:recovery||op.recovered});
  if(graphError)log('Recovery','The browser agent could not finish. Review agent settings or check again.',true);
  const {payment:p,ticket:t}=op;
  log('Wallet',p?p.status==='settled'?'Settled · '+p.receipt+' · '+valueOfIntent(x):'Payment explicitly declined.':'No verified response. No second payment sent.',!p);
  log('Provider',t?t.issued?f.delivered+' · '+t.number:'No '+f.unit+' for this reference.':'Fulfillment record unavailable.',!t);
  log('Recovery',({unknown:'Outcome unknown. A new payment is blocked.',confirmed:'Receipt and original details match. No duplicate charge.',paid:'Only the missing step is available. Payment is locked.',declined:'Decline verified. No charge or fulfillment.',conflict:'Inconsistent records. Manual review required.'})[result.state],['unknown','conflict'].includes(result.state));
}
async function execute(action){
  if(busy)return;
  $('dialog').close();$('alert').hidden=true;busy='Preparing operation…';
  const x=action==='pay'?reviewIntent:op.intent;
  const f=flows[workflow(x)];
  const task=async()=>{
    if(action==='pay'){
      const active=pendingFor(kind);
      if(active){store.put('active',active.intent.id);throw Error('pending')}
      op=store.start(x);log('Agent','Saved the original request before sending payment.');
    }else{
      op=store.find(x.id);
      if(!op||!['unknown','paid','conflict'].includes(op.state))throw Error('changed');
    }
    if(action==='check')return verify(true);
    if(action==='issueNow'&&op.state!=='paid')throw Error('changed');
    busy=action==='pay'?'Submitting transaction…':'Completing '+f.unit+'…';
    op.state='unknown';op.checked=false;op.payment=null;op.ticket=null;
    log(action==='pay'?'Agent':'Provider',action==='pay'?'Sent one request for '+f.name+'.':'Requested '+f.unit+' against the existing payment.');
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
      op=store.find(store.get('active'))||op;fault('This transaction changed in another tab. The latest record is shown.');
    }else fault('Operation stopped. Check your stored reference before doing anything else.');
  }finally{busy='';reviewIntent=null;render()}
}
function historyPanel(){
  const rows=store.list();
  show('Transaction history','<p>Saved on this browser. Opening a record never resubmits it.</p>'+
    (rows.length?'<div>'+rows.map(r=>'<button class="hist" data-act="open" data-ref="'+escapeText(r.intent.id)+'"><span>'+flows[workflow(r.intent)].name+'<small>'+date(r.intent.day)+' · '+valueOfIntent(r.intent)+' · '+r.intent.id.slice(0,8)+'</small></span>'+stateTag(r.state)+'</button>').join('')+'</div>':'<div class="box">No transactions yet. Run a simulation to see it here.</div>'));
}
function evidence(){
 const x=op.intent,p=op.payment,t=op.ticket,f=flows[workflow(x)];
 show('Provider records','<p>Last verified responses for this operation. Unknown means the provider has not confirmed its result.</p>'+
  '<div class="box"><h3>Wallet</h3>'+kv('Status',p?.status??'Unknown')+kv('Charges',p?.charges??'Unknown')+kv('Receipt',p?.receipt||'—')+'</div>'+
  '<div class="box"><h3>'+f.service+'</h3>'+kv('Completed',t?.issued??'Unknown')+kv('Reference',t?.number||'—')+kv('Payment receipt',t?.receipt||'—')+'</div>'+
  '<code>Operation ID<br>'+escapeText(x.id)+'</code>'+button('copy','Copy operation ID','alt')+
  (!offlineFile?'<p>Inspect this ID independently at the <a target="_blank" rel="noopener" href="'+(origins?.payment||'./payment/')+'">wallet</a> or <a target="_blank" rel="noopener" href="'+(origins?.ticket||'./ticket/')+'">fulfillment service</a>.</p>':'')+
  button('export','Download operation log','alt','layers'));
}
function models(){
 if(offlineFile)return show('Local recovery rules','<p>This portable edition runs the same recovery policy against two separate browser records. For the nsDeploy agent network, provider sites and optional live model, run the full project.</p>'+button('close','Done'));
 show('Agent settings','<p>The default uses the nsDeploy runtime with deterministic tool selection. No API key or language model is required.</p><p>Optionally use your own Otari model to choose the read tools. It receives tool descriptions and statuses only. Your key stays in memory until this page reloads and is sent only to api.otari.ai.</p><label class="field">Model ID<input id="model" value="'+escapeText(model)+'"></label><label class="field">Otari API key<input autocomplete="off" type="password" id="key" placeholder="Leave blank for local mode"></label>'+button('setModel','Apply settings')+button('close','Cancel','link'));
}
function kit(){
 show('Developer kit','<p>Building an agent that pays on someone’s behalf? Give it two read tools to check payment and fulfillment. The recovery API cannot submit a payment.</p><pre>const result = await recover(intent, {\n  payment: readWallet,\n  ticket: readFulfillment\n});\n\n// Unknown stays blocked.\nif (result.state === "confirmed") {\n  showReceipt(result.payment);\n}</pre>'+
 '<div class="box"><h3>Run a local stress test</h3><p>500 transactions across all three workflows and five scenarios. Each includes five duplicate deliveries to test the record functions in memory.</p><div id="result"></div>'+button('benchmark','Run 500 cases','alt','activity')+'</div>'+
 (offlineFile?'':'<p>Other sites can call <code>classify_evidence</code> with counts and match flags. Operation IDs stay on the caller’s site.</p><p><a href="./agent-manifest.json" target="_blank">Agent manifest</a> · <a href="./through.network.json" target="_blank">Network</a> · <a href="./recovery.js" download>Download SDK</a> · <a href="https://github.com/jefftrojan/did-it-go-through#use-the-classifier-in-another-workflow" target="_blank" rel="noopener">Subscription example</a></p>')+
 '<p><a href="https://github.com/jefftrojan/did-it-go-through" target="_blank" rel="noopener">View source on GitHub</a></p>');
}
async function benchmark(){
 const output=$('result');output.textContent='Running…';await wait(50);
 let passed=0,charges=0,tickets=0;
 for(let i=0;i<500;i++){
   const mode=Object.keys(scenarios(flows[kind]))[i%5],x=makeIntent(Object.keys(flows)[i%3],mode);
   let p,t;
   for(let j=0;j<6;j++){p=recordPayment(x,p);if(!['paid','declined'].includes(mode))t=recordTicket(x,p,t)}
   const state=evaluate(x,mode==='offline'?null:p,t||noTicket(x));
   if(state===({paid:'paid',declined:'declined',offline:'unknown'}[mode]||'confirmed'))passed++;
   charges+=p.charges;tickets+=t?.issued||0;
 }
 output.textContent=passed+'/500 expected outcomes · '+charges+' charges · '+tickets+' fulfillments. Expected 400 charges and 300 fulfillments.';
}
function help(){
 show('How it works','<p>Through gives AI agents a way to check an interrupted transaction. One record shows what the user paid. The other shows what they received.</p><div class="box"><h3>1. Choose a transaction</h3><p>Renew a subscription, top up a phone or book a trip. Approve a simulated payment with the default interruption.</p></div><div class="box"><h3>2. Recover the result</h3><p>Even after a reload, the agent can read both records using the saved operation ID. Open View records to compare the receipts.</p></div><div class="box"><h3>3. Try After payment</h3><p>The second step is missing. Review the request to complete just that step for 0 RWF. If either provider is unavailable, the agent waits.</p></div>'+button('close','Got it'));
}
async function act(name,b){
 if(name==='close')return $('dialog').close();
 if(busy)return;
 switch(name){
 case 'switch':{
   const next=b.dataset.kind;
   if(!Object.hasOwn(flows,next)||kind===next)return;
   kind=next;op=pendingFor(kind)||null;store.put('active',op?.intent.id||null);store.put('workflow',kind);
   start=Date.now();mode='lost';$('alert').hidden=true;render();
   document.querySelector('[aria-pressed="true"]').focus({preventScroll:true});break;
 }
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
 case 'check':if(origins)show('Verify transaction',destinations()+'<code>Read only · '+op.intent.id+'</code>'+button('checkNow','Allow both lookups')+button('close','Cancel','link'));else await execute('check');break;
 case 'new':{
   const pending=pendingFor(kind);
   if(pending){op=pending;store.put('active',op.intent.id);fault('Resolve this pending transaction before starting another.');}
   else {store.put('active',null);op=null;store.put('workflow',kind);start=Date.now();$('alert').hidden=true}
   render();break;
 }
 case 'open':op=store.find(b.dataset.ref);store.put('active',op.intent.id);store.put('workflow',workflow(op.intent));$('dialog').close();render();break;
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
window.addEventListener('storage',e=>{if(e.key?.startsWith('through.v1.op.')&&!busy&&store){const row=store.get(e.key.slice("through.v1.".length));if(row&&workflow(row.intent)===kind&&(!op||row.intent.id===op.intent.id)){op=row;render()}}});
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
 providers=origins?httpProviders(origins):offlineFile?localProviders(store):(await import('./worker-client.js?v=3')).offices;
 const saved=store.get('workflow');
 if(Object.hasOwn(flows,saved))kind=saved;
 const last=store.find(store.get('active'));
 // On upgrade, keep completed travel receipts in History and resume pending requests.
 op=(!saved&&last&&!unresolved(last)&&!last.intent.kind?null:last)||pendingFor(kind)||(!saved&&store.list().find(unresolved))||null;
 store.put('workflow',op?workflow(op.intent):kind);
 store.put('active',op?.intent.id||null);
 render();
}
init().catch(()=>fault('This sandbox needs browser storage and its local configuration. Open the standalone HTML in a normal browser window or use the project server.'));
