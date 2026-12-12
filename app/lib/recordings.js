// Completed, unsaved recordings only. No transfer until the user retries.
let pendingDb;
function open(){
 if(!pendingDb)pendingDb=new Promise((resolve,reject)=>{
  const request=indexedDB.open('dj-vulcao-recording-outbox',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('pending',{keyPath:'id'});
  request.onerror=()=>reject(request.error);
  request.onblocked=()=>reject(Error('Armazenamento ocupado.'));
  request.onsuccess=()=>resolve(request.result);
 }).catch(error=>{pendingDb=null;throw error});
 return pendingDb;
}
async function access(mode,run){
 const db=await open();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('pending',mode,mode==='readwrite'?{durability:'strict'}:undefined);
  tx.onabort=()=>reject(tx.error??Error('Gravação local não concluída.'));
  const request=run(tx.objectStore('pending'));
  tx.oncomplete=()=>resolve(request.result);
 });
}
export const stageRecording=record=>access('readwrite',s=>s.put(record));
export const getRecordings=()=>access('readonly',s=>s.getAll());
export const clearRecording=id=>access('readwrite',s=>s.delete(id));
export const downloadRecording=({name,blob})=>{
 const url=URL.createObjectURL(blob), a=document.createElement('a');
 a.href=url;a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
};
