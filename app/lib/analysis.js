// Deterministic onset autocorrelation, for suggestions rather than automatic transport changes.
export function tempoFromPeaks(peaks,duration){
 if(!peaks||peaks.length<100||!Number.isFinite(duration)||duration<8)return null;
 const fps=peaks.length/duration;if(fps<12)return null;const diff=[];
 for(let t=1;t<peaks.length;t++)diff.push(Math.max(0,peaks[t]-peaks[t-1]));
 const mean=diff.reduce((a,b)=>a+b,0)/diff.length;if(mean<.0001)return null;
 const n=diff.length,max=Math.ceil(fps*60/65),min=Math.floor(fps*60/190),corr=new Float64Array(max+1);
 for(let lag=Math.max(1,min-3);lag<=max;lag++){let dot=0,l=0,r=0;for(let i=lag;i<n;i++){const a=diff[i]-mean,b=diff[i-lag]-mean;dot+=a*b;l+=a*a;r+=b*b}corr[lag]=dot/Math.max(1e-9,Math.sqrt(l*r))}
 const winners=[];for(let i=min;i<max;i++)if(corr[i]>=corr[i-1]&&corr[i]>=corr[i+1]){const weighted=corr[i]*(i>fps*.34&&i<fps*.68?1:0.86);winners.push([i,weighted])}
 if(!winners.length)return null;winners.sort((a,b)=>b[1]-a[1]);let [i,score]=winners[0];if(score<.14)return null;
 // If a half-period is almost as convincing, prefer the main DJ range.
 const half=winners.find(([j,s])=>Math.abs(j-i/2)<2&&s>=score*.83&&fps*60/j<=168);if(half&&fps*60/i<96)[i,score]=half;
 const a=corr[i-1],b=corr[i],c=corr[i+1];const p=i+Math.max(-.5,Math.min(.5,(a-c)/(2*(a-2*b+c)||1)));return {bpm:Math.round(fps*60/p*10)/10,confidence:+score.toFixed(2)};
}
