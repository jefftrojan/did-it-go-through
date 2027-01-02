// Node 24+. Three sites, two SQLite ledgers. Local sandbox only, no money moves.
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {validateIntent,recordPayment,recordTicket,sameIntent} from './dist/recovery.js';
const root=fileURLToPath(new URL('./dist/',import.meta.url));
export function ledger(file=':memory:'){
  const db=new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=2500; CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, data TEXT NOT NULL)');
  const lookup=db.prepare('SELECT data FROM records WHERE id=?'),insert=db.prepare('INSERT OR IGNORE INTO records VALUES (?,?)');
  const read=id=>JSON.parse(lookup.get(id)?.data||'null');
  return {read,close:()=>db.close(),commit(value){
    insert.run(value.intent.id,JSON.stringify(value));
    const actual=read(value.intent.id);
    if(!sameIntent(actual.intent,value.intent)) throw Error('Intent mismatch');
    return actual;
  }};
}
export function handlers(pay,pass,wallet){
  return {
    authorize(x){return pay.commit(recordPayment(x,pay.read(x.id)))},
    async issue(x){
      const proof=await wallet('payment/'+x.id);
      return pass.commit(recordTicket(x,proof,pass.read(x.id)));
    },
    async book(x){
      const proof=await wallet('authorize',x);
      if(proof.status==='declined')return {ack:proof};
      if(x.mode!=='paid')await this.issue(x);
      // Close only after the persistent provider transaction(s) completed.
      return x.mode==='normal'?{ack:proof}:{disconnect:true};
    }
  };
}
const types={'.mjs':'text/javascript','.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.txt':'text/plain','.md':'text/plain','.ts':'text/plain'};
export async function launch(port=4173,folder='.records'){
  mkdirSync(folder,{recursive:true});
  const pay=ledger(resolve(folder,'wallet.sqlite')),pass=ledger(resolve(folder,'tickets.sqlite'));
  const origins=Object.fromEntries(['home','payment','ticket'].map((role,i)=>[role,'http://127.0.0.1:'+(port+i)]));
  const wallet=async(path,x)=>{
    const response=await fetch(origins.payment+'/api/'+path,{method:x?'POST':'GET',headers:{'Content-Type':'application/json'},body:x?JSON.stringify(x):undefined,signal:AbortSignal.timeout(3000)});
    if(!response.ok)throw Error('Wallet unavailable');return response.json();
  };
  const service=handlers(pay,pass,wallet),servers=[];
  for(const [role,url] of Object.entries(origins)){
    const server=createServer(async(req,res)=>{
      res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
      const reply=(v,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(v))};
      try {
        const path=new URL(req.url,url).pathname;
        if(path.startsWith('/api/')){
          const origin=req.headers.origin;
          if(origin&&origin!==origins.home&&origin!==url)return reply({},403);
          if(origin)res.setHeader('Access-Control-Allow-Origin',origin);
          if(req.method==='OPTIONS'){
            res.setHeader('Access-Control-Allow-Headers','Content-Type');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');return reply({});
          }
          const hit=path.match(/^\/api\/(ticket|payment)\/([a-f0-9]{32})$/);
          if(req.method==='GET'&&hit&&role===hit[1])return reply((role==='payment'?pay:pass).read(hit[2]));
          if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return reply({},405);
          let body='';for await(const b of req){body+=b;if(body.length>2048)return reply({},413)}
          const x=validateIntent(JSON.parse(body));
          if(role==='payment'&&path==='/api/authorize'&&!origin)return reply(service.authorize(x));
          if(role==='ticket'&&path==='/api/issue')return reply(await service.issue(x));
          if(role==='ticket'&&path==='/api/book'){
            const r=await service.book(x);
            if(r.disconnect){res.destroy();return}
            return reply(r.ack);
          }
          return reply({},404);
        }
        if(req.method!=='GET'&&req.method!=='HEAD')return reply({},405);
        res.setHeader('Access-Control-Allow-Origin','*');
        if(path==='/settings.json')return reply({role,origins});
        let file=path==='/'?'/index.html':path;
        if(role!=='home'&&['/index.html','/agent-manifest.json','/links.json','/provider.network.json','/site-actions.js'].includes(file))file='/'+role+file;
        if(!/^\/[a-zA-Z0-9._/-]+$/.test(file)||file.includes('..')||!types[extname(file)])return reply({},404);
        let bytes=readFileSync(resolve(root,'.'+file));
        res.writeHead(200,{'Content-Type':types[extname(file)]+'; charset=utf-8'});res.end(bytes);
      } catch(err){reply({error:'Unavailable or invalid request'},err.code==='ENOENT'?404:409)}
    });
    await new Promise((ok,fail)=>server.once('error',fail).listen(Number(new URL(url).port),'127.0.0.1',ok));
    servers.push(server);
  }
  return {origins,close:async()=>{await Promise.all(servers.map(s=>new Promise(done=>s.close(done))));pay.close();pass.close()}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const {origins}=await launch(Number(process.env.PORT||4173));console.log('Open',origins.home,'\nWallet',origins.payment,'\nFulfillment service',origins.ticket);
}
