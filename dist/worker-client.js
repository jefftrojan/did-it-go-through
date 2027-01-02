import {noTicket} from './recovery.js?v=3';
function call(action,intent){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./office-worker.js?v=3',import.meta.url),{type:'module'});
    function finish(data){
      clearTimeout(timer);worker.terminate();
      if(!data||data.unavailable||data.disconnected)return reject(Error('No acknowledgement'));
      resolve(data.result);
    }
    const timer=setTimeout(()=>finish(null),6500);
    worker.onmessage=e=>finish(e.data);worker.onerror=()=>finish(null);
    worker.postMessage({action,intent});
  });
}
export const offices={
  payment:x=>call('payment',x),ticket:async x=>await call('ticket',x)||noTicket(x),
  book:x=>call('book',x),issue:x=>call('issue',x)
};
