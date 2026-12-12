self.onmessage=({data})=>{
  const {pcm,sampleRate}=data, samples=new Float32Array(pcm), bins=Math.min(samples.length,1536),out=[];
  const loCoeff=1-Math.exp(-2*Math.PI*300/sampleRate),hiCoeff=1-Math.exp(-2*Math.PI*3000/sampleRate);
  let lo=0,hiPass=0;
  for(let n=0;n<bins;n++){
    let p=0,l=0,m=0,h=0;const start=Math.floor(n*samples.length/bins),end=Math.floor((n+1)*samples.length/bins);
    for(let j=start;j<end;j++){const x=samples[j];p=Math.max(p,Math.abs(x));lo+=loCoeff*(x-lo);hiPass+=hiCoeff*(x-hiPass);l+=lo*lo;m+=(hiPass-lo)**2;h+=(x-hiPass)**2}
    const span=Math.max(1,end-start);out.push([p,Math.sqrt(l/span),Math.sqrt(m/span),Math.sqrt(h/span)]);
  }
  postMessage(out);
};
