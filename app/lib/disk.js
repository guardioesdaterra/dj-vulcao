import {COVER_TAG_CAP,coverTagLength} from '../../modules/library/src/id3-header.mjs';
const path='/api/disk-library';
async function api(q={},init){const r=await fetch(`${path}?${new URLSearchParams(q)}`,{cache:'no-store',...init});if(!r.ok)throw new Error(`Biblioteca no PC indisponível (${r.status}).`);return r;}
export const listDisk=async()=>{try{return await (await api()).json()}catch{return null}};
export const diskBytes=async id=>(await api({id})).arrayBuffer();
export async function diskCoverTag(id,signal){
 const r=await api({id,cover:'1'},{signal});
 if(r.status===204)return null;
 const n=Number(r.headers.get('content-length'));
 if(r.headers.get('content-type')?.split(';')[0]!=='application/octet-stream'||n<10||n>COVER_TAG_CAP){void r.body?.cancel();return null;}
 const reader=r.body?.getReader();if(!reader)return null;
 const bytes=new Uint8Array(n);let offset=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.length>n){await reader.cancel();return null;}bytes.set(value,offset);offset+=value.length;}}
 finally{reader.releaseLock();}
 return offset===n&&coverTagLength(bytes)===n?bytes:null;
}
export const saveDisk=async(kind,name,blob,recordingId)=>(await api({kind,name,...(recordingId?{recordingId}:{})},{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:blob})).json();
export const deleteDisk=async id=>(await api({id},{method:'DELETE'})).json();
export const diskUrl=id=>`${path}?${new URLSearchParams({id})}`;
export async function readDiskLists(){const r=await fetch('/api/disk-state',{cache:'no-store'});if(!r.ok)throw new Error('Não foi possível consultar as playlists do disco.');return(await r.json()).playlists}
export async function saveDiskLists(playlists){const r=await fetch('/api/disk-state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({playlists})});if(!r.ok)throw new Error('Não foi possível salvar as playlists do disco.');return(await r.json()).playlists}
export async function readSession(){const r=await fetch('/api/disk-session',{cache:'no-store'});if(!r.ok)throw new Error('Não foi possível abrir a sessão do disco.');return(await r.json()).session}
export async function saveSession(session){const r=await fetch('/api/disk-session',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(session)});if(!r.ok)throw new Error('Não foi possível salvar a sessão no disco.');return(await r.json()).session}

const waveUrl=(id,rate)=>`/api/disk-wave?${new URLSearchParams({id,rate})}`;
export async function diskWave(id,rate){
 const response=await fetch(waveUrl(id,rate),{cache:'no-store'});
 if(!response.ok||response.status===204)return null;
 const data=new DataView(await response.arrayBuffer());
 if(!data.byteLength||data.byteLength%16||data.byteLength>1536*16)return null;
 return Array.from({length:data.byteLength/16},(_,i)=>Array.from({length:4},(_,j)=>data.getFloat32(i*16+j*4,true)));
}
export async function cacheDiskWave(id,rate,peaks){
 if(!peaks.length||peaks.length>1536)return;
 const data=new DataView(new ArrayBuffer(peaks.length*16));
 for(const [i,peak] of peaks.entries())for(let j=0;j<4;j++)data.setFloat32(i*16+j*4,peak[j],true);
 const response=await fetch(waveUrl(id,rate),{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:data.buffer});
 if(!response.ok)throw Error('Cache do disco indisponível.');
}
