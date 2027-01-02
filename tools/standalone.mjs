import {readFileSync,writeFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../dist/'+name,import.meta.url),'utf8');
const app=read('app.js').replace(/^import .*\n/,'');
const sdk=read('recovery.js').replace(/^export /gm,'');
const page=read('index.html').replace('<link rel="stylesheet" href="./style.css?v=3">',()=>'<style>'+read('style.css')+'</style>')
 .replace('<script type="module" src="./app.js?v=3"></script>',()=>'<script>window.THROUGH_STANDALONE=true;(()=>{\n'+sdk+'\n'+app+'\n})()</script>');
writeFileSync(new URL('../Through.html',import.meta.url),page);
