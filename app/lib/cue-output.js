export class CueOutput {
  constructor(ctx){this.ctx=ctx;this.bus=ctx.createGain();this.bus.gain.value=.36;this.target=ctx.createMediaStreamDestination();this.bus.connect(this.target);this.audio=new Audio();this.audio.srcObject=this.target.stream;this.channels=[];this.sink='';this.enabled=false}
  connect(index,signal){const gate=this.ctx.createGain();gate.gain.value=0;signal.connect(gate).connect(this.bus);this.channels[index]=gate}
  send(index,on){if(!this.enabled)return false;const ch=this.channels[index];ch?.gain.setTargetAtTime(on?1:0,this.ctx.currentTime,.015);return true}
  volume(value){this.bus.gain.setTargetAtTime(value,this.ctx.currentTime,.015)}
  async choose(id){if(!id||id==='default'||id==='communications'||!this.audio.setSinkId)throw Error('Escolha uma segunda saída de áudio compatível.');this.audio.muted=true;try{await this.audio.setSinkId(id);await this.audio.play();this.sink=id;this.enabled=true;this.audio.muted=false}catch(e){this.disconnect();throw e}}
  disconnect(){this.enabled=false;this.sink='';this.audio.muted=true;this.audio.pause();for(const g of this.channels)if(g)g.gain.value=0}
}
