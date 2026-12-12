const mod=(x,n)=>(x%n+n)%n;
// For manually placed downbeats. This is a one-shot seek, not continuous sync.
export function alignPhase({position,anchor,bpm,duration},{position:refPosition,anchor:refAnchor,bpm:refBpm}){
 if(![position,anchor,bpm,duration,refPosition,refAnchor,refBpm].every(Number.isFinite)||bpm<=0||refBpm<=0||duration<=0)return null;
 const beat=60/bpm, refBeat=60/refBpm, phase=mod(refPosition-refAnchor,refBeat)/refBeat;
 const lower=anchor+Math.floor((position-anchor)/beat-phase)*beat+phase*beat;
 const candidates=[lower,lower+beat].filter(x=>x>=0&&x<duration).sort((a,b)=>Math.abs(a-position)-Math.abs(b-position));
 return candidates[0]??null;
}
