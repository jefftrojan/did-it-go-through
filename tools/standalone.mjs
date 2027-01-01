import {readFileSync,writeFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../dist/'+name,import.meta.url),'utf8');
const app=read('app.js').replace(/^import .*\n/,'');
const sdk=read('recovery.js').replace(/^export /gm,'');
const art=Buffer.from(read('route.svg')).toString('base64');
const page=read('index.html').replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+read('style.css')+'</style>').replace('./route.svg','data:image/svg+xml;base64,'+art)
 .replace('<script type="module" src="./app.js?v=2"></script>',()=>'<script>window.THROUGH_STANDALONE=true;(()=>{\n'+sdk+'\n'+app+'\n})()</script>');
writeFileSync(new URL('../Through.html',import.meta.url),page);
