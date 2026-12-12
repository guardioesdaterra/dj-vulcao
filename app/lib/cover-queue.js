export const COVER_CONCURRENCY=2;
export const COVER_CACHE_SIZE=24;
// Desired IDs are in priority order, selected first then visible rows.
export function coverQueue({read,store,drop}){
 const cache=new Map(),active=new Map();let desired=new Map(),closed=false;
 function pump(){
  if(closed)return;
  for(const [id,t] of desired){
   if(active.size>=COVER_CONCURRENCY)break;
   if(cache.has(id)||active.has(id))continue;
   const ctl=new AbortController();active.set(id,ctl);
   void Promise.resolve().then(()=>ctl.signal.aborted?null:read(t,ctl.signal)).catch(()=>null).then(blob=>{
    if(ctl.signal.aborted||closed||!desired.has(id))return;
    while(cache.size>=COVER_CACHE_SIZE){
     const oldest=[...cache.keys()].find(k=>!desired.has(k));
     if(oldest===undefined)return;
     cache.delete(oldest);drop(oldest);
    }
    cache.set(id,true);store(id,blob);
   }).finally(()=>{active.delete(id);pump();});
  }
 }
 return {
  update(tracks){
   desired=new Map(tracks.slice(0,COVER_CACHE_SIZE).map(t=>[t.id,t]));
   for(const [id,ctl] of active)if(!desired.has(id))ctl.abort();
   for(const id of desired.keys())if(cache.has(id)){cache.delete(id);cache.set(id,true);}
   pump();
  },
  forget(id){
   desired.delete(id);active.get(id)?.abort();
   if(cache.delete(id))drop(id);
  },
  close(){closed=true;for(const ctl of active.values())ctl.abort();for(const id of cache.keys())drop(id);cache.clear();desired.clear();},
 };
}
