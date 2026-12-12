import {CueOutput} from './cue-output.js'
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
export class Studio {
  constructor(){this.decks=[{},{},{},{}];this.decks.forEach((d,i)=>{d.xf=i%2});this.pads=Array.from({length:8},()=>({buffer:null,source:null,volume:.52}));this.ctx=null;this.frames=0;this.process=[]}
  async ready(){if(!this.starting)this.starting=this.init().catch(e=>{this.starting=null;throw e});await this.starting;if(this.ctx.state!=='running')await this.ctx.resume()}
  async init(){
    if(!this.ctx){
      const c=this.ctx=new AudioContext({latencyHint:'interactive'});const initialResume=c.resume();initialResume.catch(()=>{})
      const master=this.master=c.createGain(), comp=c.createDynamicsCompressor(), meter=this.meter=c.createAnalyser(), record=this.record=c.createMediaStreamDestination()
      master.gain.value=.8;comp.threshold.value=-4;comp.knee.value=4;comp.ratio.value=10;meter.fftSize=1024
      const balance=this.balance=c.createStereoPanner();master.connect(balance).connect(comp).connect(meter);meter.connect(c.destination);meter.connect(record)
      const ir=c.createBuffer(2,Math.floor(c.sampleRate*1.37),c.sampleRate);let seed=47;for(let ch=0;ch<2;ch++){const data=ir.getChannelData(ch);for(let n=0;n<data.length;n++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[n]=(seed/2147483648-1)*Math.pow(1-n/data.length,3.7)*.5}}
      for(const d of this.decks){
        const low=c.createBiquadFilter(), mid=c.createBiquadFilter(), high=c.createBiquadFilter(), filter=c.createBiquadFilter(), trim=c.createGain(), fader=c.createGain(), pan=c.createGain(), fx=c.createGain(), dry=c.createGain(), delay=c.createDelay(2), feedback=c.createGain(), room=c.createConvolver(), wash=c.createGain(), crush=c.createWaveShaper(), dirt=c.createGain(), meter=c.createAnalyser()
        low.type='lowshelf';low.frequency.value=180;mid.type='peaking';mid.frequency.value=1000;mid.Q.value=.8;high.type='highshelf';high.frequency.value=4500;filter.type='allpass';filter.frequency.value=1000;filter.Q.value=.707
        delay.delayTime.value=.29;feedback.gain.value=.36;fx.gain.value=0;dry.gain.value=1;room.buffer=ir;wash.gain.value=0;dirt.gain.value=0;crush.curve=Float32Array.from({length:1025},(_,n)=>Math.tanh((n/512-1)*4.1)*.68);crush.oversample='2x';meter.fftSize=512
        trim.connect(low).connect(mid).connect(high).connect(filter);filter.connect(dry).connect(meter);filter.connect(delay).connect(fx).connect(meter);filter.connect(room).connect(wash).connect(meter);filter.connect(crush).connect(dirt).connect(meter);delay.connect(feedback).connect(delay);meter.connect(fader).connect(pan).connect(master)
        Object.assign(d,{low,mid,high,filter,trim,fader,pan,fx,dry,delay,meter,wash,dirt,offset:0,rate:1,source:null,loop:false})
      }
      this.worklet=false
      if(c.audioWorklet){try{
        await c.audioWorklet.addModule('/meter-worklet.js')
        const probe=new AudioWorkletNode(c,'dj-probe'), mute=c.createGain();mute.gain.value=0
        meter.connect(probe).connect(mute).connect(c.destination);probe.port.onmessage=e=>{this.frames=e.data.frames;this.process.push({ms:performance.now(),frames:e.data.frames,peak:e.data.peak});if(this.process.length>18000)this.process.shift()};this.worklet=true
      }catch{}}
    }
    if(this.ctx.state!=='running')await this.ctx.resume()
  }
  async sampleLoad(i,bytes){await this.ready();const b=await this.ctx.decodeAudioData(bytes.slice(0));this.sampleStop(i);this.pads[i].buffer=b;return b.duration}
  sampleStop(i){const pad=this.pads[i];if(pad.source){pad.source.onended=null;pad.source.stop();pad.source.disconnect();pad.gain.disconnect();pad.source=null}}
  sample(i){const pad=this.pads[i];if(!pad.buffer)return false;this.sampleStop(i);const src=this.ctx.createBufferSource(),gain=this.ctx.createGain();gain.gain.value=pad.volume;src.buffer=pad.buffer;src.connect(gain).connect(this.master);pad.source=src;pad.gain=gain;src.onended=()=>{if(pad.source===src){src.disconnect();gain.disconnect();pad.source=null}};src.start(0,0,15);return true}
  sampleVolume(i,v){const pad=this.pads[i];pad.volume=v;if(pad.gain&&pad.source)pad.gain.gain.setTargetAtTime(v,this.ctx.currentTime,.012)}
  headphones(){if(!this.ctx)throw Error('Áudio ainda não iniciado.');if(!this.cueOutput){this.cueOutput=new CueOutput(this.ctx);this.decks.forEach((d,i)=>this.cueOutput.connect(i,d.meter))}return this.cueOutput}
  async load(i,bytes){await this.ready();const bin=await this.ctx.decodeAudioData(bytes.slice(0));this.park(i,0);const d=this.decks[i];d.buffer=bin;d.loop=false;return bin}
  now(i){const d=this.decks[i];let p=d.source?d.offset+(this.ctx.currentTime-d.started)*d.rate:d.offset||0;if(d.loop&&p>=d.end)p=d.begin+(p-d.begin)%(d.end-d.begin);return clamp(p,0,d.buffer?.duration??0)}
  park(i,pos=this.now(i)) {const d=this.decks[i];if(d.source){d.source.onended=null;d.source.stop();d.source.disconnect();d.source=null}d.offset=pos}
  play(i,pos=this.now(i)){const d=this.decks[i];if(!d.buffer)return;this.park(i,pos);const s=this.ctx.createBufferSource();s.buffer=d.buffer;s.playbackRate.value=d.rate;if(d.loop){s.loop=true;s.loopStart=d.begin;s.loopEnd=d.end;if(pos>=d.end)pos=d.begin}d.offset=pos>=d.buffer.duration?0:Math.max(0,pos);d.started=this.ctx.currentTime;d.source=s;s.connect(d.trim);s.onended=()=>{if(d.source===s){s.disconnect();d.source=null;d.offset=0}};s.start(0,d.offset)}
  seek(i,p){const d=this.decks[i];p=clamp(p,0,d.buffer?.duration??0);if(d.source)this.play(i,p);else this.park(i,p)}
  rate(i,v){const d=this.decks[i];if(!d.fader)return;const t=this.now(i);d.offset=t;d.started=this.ctx.currentTime;d.rate=1+v/100;d.source?.playbackRate.setValueAtTime(d.rate,this.ctx.currentTime)}
  loop(i,enabled,start,end){const d=this.decks[i];if(!d?.buffer)return false;const p=this.now(i),playing=!!d.source;d.begin=clamp(start,0,d.buffer.duration);d.end=clamp(end,0,d.buffer.duration);d.loop=enabled&&d.end-d.begin>=.05;if(playing)this.play(i,d.loop?d.begin:p);return d.loop}
  set(i,key,v){const d=this.decks[i],c=this.ctx;if(!c||!d.trim)return;const ramp=(p,x)=>p.setTargetAtTime(x,c.currentTime,.012)
    if(['high','mid','low'].includes(key))ramp(d[key].gain,v);else if(key==='trim'||key==='fader')ramp(d[key].gain,v);else if(key==='cross')ramp(d.pan.gain,v);else if(key==='master')ramp(this.master.gain,v);else if(key==='balance')ramp(this.balance.pan,v);else if(key==='echo')ramp(d.fx.gain,v);else if(key==='wash')ramp(d.wash.gain,v);else if(key==='dirt'){ramp(d.dirt.gain,v);ramp(d.dry.gain,1-v*.84)}else if(key==='filter'){d.filter.type=v===0?'allpass':v<0?'lowpass':'highpass';ramp(d.filter.frequency,v<0?18000* Math.pow(110/18000,-v/100):35*Math.pow(7000/35,v/100))}
  }
  level(a){if(!a)return 0;const data=a._levelBuffer??=(new Float32Array(a.fftSize));a.getFloatTimeDomainData(data);let sum=0;for(const x of data)sum+=x*x;return clamp(Math.sqrt(sum/data.length)*4,0,1)}
}
