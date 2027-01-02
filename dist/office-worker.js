import {perform} from './database.js?v=3';
self.onmessage=async ({data:{action,intent}})=>{
  try{
    const result=await perform(action,intent);
    if(action==='book'&&['lost','paid','offline'].includes(intent.mode)){
      // Simulate loss at the channel boundary. Neither ledger nor result is sent back.
      self.postMessage({disconnected:true});self.close();return;
    }
    self.postMessage({result});
  }catch{self.postMessage({unavailable:true})}
};
