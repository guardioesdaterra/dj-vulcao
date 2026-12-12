const num=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const id=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9-]{1,80}$/.test(v);
const cue=(v:unknown)=>v==null||num(v,0,86400);
const eq=['high','mid','low'];
const fields=['id','pos','bpm','rate','cue','beatAnchor','hot','beats','fx','fxEnabled','inPoint','outPoint','high','mid','low','fader','echo','wash','dirt','filter','trim','xf'];
export function normalizeSession(s:any){
 if(!(s?.version===1||s?.version===2)||!num(s.cross,-100,100)||!num(s.master,0,1.2)||!num(s.balance,-1,1)||!Array.isArray(s.deck)||![2,4].includes(s.deck.length))return null;
 if(!s.deck.every(d=>d&&(d.id===null||id(d.id))&&num(d.pos,0,86400)&&num(d.bpm,30,300)&&num(d.rate,-16,16)&&num(d.cue,0,86400)&&cue(d.beatAnchor)&&Array.isArray(d.hot)&&d.hot.length===8&&d.hot.every((x:unknown)=>x===null||num(x,0,86400))&&[1,2,4,8,16,32].includes(d.beats)&&['filter','delay','reverb','drive'].includes(d.fx)&&typeof d.fxEnabled==='boolean'&&(d.kills==null||typeof d.kills==='object'&&eq.every(k=>typeof d.kills[k]==='boolean'))&&cue(d.inPoint)&&cue(d.outPoint)&&(d.loop==null||num(d.loop.start,0,86400)&&num(d.loop.end,d.loop.start+.05,86400))&&eq.every(k=>num(d[k],-24,24))&&['fader','echo','wash','dirt'].every(k=>num(d[k],0,1))&&num(d.filter,-100,100)&&num(d.trim,0,2)&&(d.xf===undefined||d.xf===0||d.xf===1)))return null;
 if(s.version===2&&(!Array.isArray(s.pads)||![4,8].includes(s.pads.length)||!s.pads.every(p=>p&&(p.id===null||id(p.id))&&num(p.vol,0,1))||!Array.isArray(s.history)||s.history.length>50||!s.history.every(id)||!num(s.cueVol,0,1)||typeof s.samplers!=='boolean'||(s.padCount!=null&&(![4,8].includes(s.padCount)||s.padCount>s.pads.length))))return null;
 return {
   version:2,cross:s.cross,master:s.master,balance:s.balance,
   deck:s.deck.map(d=>({...Object.fromEntries(fields.map(k=>[k,d[k]])),kills:Object.fromEntries(eq.map(k=>[k,!!d.kills?.[k]])),loop:d.loop?{start:d.loop.start,end:d.loop.end}:null})),
   pads:s.version===2?s.pads.map(p=>({id:p.id,vol:p.vol})):Array.from({length:4},()=>({id:null,vol:.52})),
   history:s.version===2?[...new Set<string>(s.history)]:[],
   cueVol:s.version===2?s.cueVol:.35,
   padCount:s.version===2?(s.padCount??s.pads.length):4,
   samplers:s.version===2?s.samplers:false,
 };
}
