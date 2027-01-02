// Run against fresh browser contexts. No external credentials, providers or money.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {launch} from '../server.mjs';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const folder=mkdtempSync(join(tmpdir(),'through-browser-'));
const host=await launch(14173,folder);
const staticSite=spawn('python3',['-m','http.server','14180','--bind','127.0.0.1'],{stdio:'ignore'});
let browser;
try {
  browser=await chromium.launch({channel:'chrome',headless:true});
  const targets=process.env.CHECK_PUBLIC_DEMO==='1'
    ? ['https://jefftrojan.github.io/did-it-go-through/dist/']
    : ['http://127.0.0.1:14180/dist/',host.origins.home+'/'];
  for(const url of targets){
    const ctx=await browser.newContext();
    const tab=await ctx.newPage();
    const remote=url===host.origins.home+'/';
    const errors=[];tab.on('pageerror',e=>errors.push(e.message));
    ctx.on('response',res=>{
      if(res.url().includes('site-actions.js'))console.log('Action module',res.status(),res.url());
    });
    const press=async name=>tab.getByRole('button',{name,exact:true}).click({timeout:7000});
    const visible=async name=>tab.getByText(name,{exact:true}).first().waitFor({timeout:9000});
    for(let i=0;i<15;i++){try{if((await fetch(url)).ok)break}catch{}await delay(200)}
    await tab.goto(url);await visible('Review renewal');
    await press('Developer kit');await press('Run 500 cases');
    await visible('500/500 expected outcomes · 400 charges · 300 fulfillments. Expected 400 charges and 300 fulfillments.');
    await press('Close dialog');
    for(const [workflow,review,amount,unit,finish] of [
      ['Subscription','Review renewal','12,000','activation','Activate plan'],
      ['Mobile top-up','Review top-up','3,500','top-up','Credit bundle'],
      ['Travel','Review booking','25,000','ticket','Issue ticket']
    ]){
    await press(workflow);await visible(review);console.log('Testing',url,workflow);
    for(const width of [390,768,1280]){
      await tab.setViewportSize({width,height:850});
      assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    async function check(){
      await press('Recover transaction');if(remote)await press('Allow both lookups');
    }
    for(const mode of ['lost','paid','offline','declined','normal']){
      await tab.getByRole('combobox').selectOption(mode);
      await press(review);await press('Pay '+amount+' RWF · Demo');
      if(['lost','paid','offline'].includes(mode)){
        await visible('Recover transaction');
        if(workflow==='Subscription'&&mode==='lost'){
          await press('Travel');await visible('Review booking');await press('Subscription pending');await visible('Recover transaction');
        }
        await tab.reload();await check();
        if(mode==='offline'){await visible('Check again');await press('Check again');if(remote)await press('Allow both lookups')}
        if(mode==='paid'){await press('Review '+unit);await visible('0 RWF');await press(finish+' for 0 RWF')}
      }
      if(mode==='declined'){await visible('0 charges');await press('New simulation');continue}
      await visible('Print receipt');await visible('1 charge');await visible('1 '+unit);
      if(mode==='lost'){
        await press('View records');
        const id=(await tab.locator('dialog code').innerText()).match(/[0-9a-f]{32}/)[0];
        for(const role of ['payment','ticket']){
          const peer=await ctx.newPage();
          await peer.goto(remote?host.origins[role]:url+role+'/');
          await peer.getByRole('textbox').fill(id);
          await peer.getByRole('button',{name:'Check '+(role==='ticket'?'fulfillment':role)}).click();
          await peer.getByRole('status').filter({hasText:'PAY-'}).waitFor({timeout:12000}).catch(async err=>{
            console.error('Lookup failed',role,await peer.getByRole('status').innerText());throw err;
          });
          const record=JSON.parse(await peer.getByRole('status').innerText());
          assert.equal(record.intent.id,id);assert.equal(record.receipt,'PAY-'+id.slice(0,10).toUpperCase());
          await peer.close();
        }
        await press('Close dialog');
      }
      await press('New simulation');
    }
    }
    assert.deepEqual(errors,[]);await ctx.close();console.log('PASS',url,remote?'three-origin HTTP':'static worker','15 cases, both provider sites, reload, three viewport widths');
  }
}finally{
  await browser?.close();staticSite.kill();await host.close();rmSync(folder,{recursive:true,force:true});
}
