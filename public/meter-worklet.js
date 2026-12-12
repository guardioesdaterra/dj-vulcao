class DJProbe extends AudioWorkletProcessor {
  constructor(){super();this.frames=0;this.last=0;this.peak=0}
  process(inputs){const ch=inputs[0]?.[0];this.frames+=ch?.length||128;if(ch)for(const val of ch)this.peak=Math.max(Math.abs(val),this.peak);if(this.frames-this.last>=2048){this.port.postMessage({frames:this.frames,peak:this.peak});this.last=this.frames;this.peak=0}return true}
}
registerProcessor('dj-probe',DJProbe)
