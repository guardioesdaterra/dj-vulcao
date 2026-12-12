// Offline throughput only: wall-clock averages do not measure callback deadlines,
// tail jitter, audio-driver/device latency, dropouts, or UI scheduling.
const OfflineAudioContext = globalThis.OfflineAudioContext ?? (await import('node-web-audio-api')).OfflineAudioContext;
import {DjAudioEngine} from '../src/engine/DjAudioEngine.js';
import {sine} from '../tests/signals.mjs';
const sampleRate=48000, seconds=12, frames=seconds*sampleRate;
async function run(full) {
  const ctx=new OfflineAudioContext(2,frames,sampleRate);
  const e=new DjAudioEngine(ctx);
  for (const [i,k] of ['A','B'].entries()) {
    const mono=sine(ctx,220*(i+1),seconds+0.1,0.4);
    const stereo=ctx.createBuffer(2,mono.length,sampleRate);
    for (let ch=0;ch<2;ch++) stereo.copyToChannel(mono.getChannelData(0),ch);
    e[`deck${k}`].loadBuffer(stereo);
    if (full) {
      e[`ch${k}`].setEq({low:-3,mid:2,high:-1});
      e[`ch${k}`].setFilterKnob(-0.25);
      e[`ch${k}`].setFxSend(0.5);
      e[`echo${k}`].setDelayTime(0.3);
    }
    e[`deck${k}`].play();
  }
  const start=performance.now(); await ctx.startRendering(); return performance.now()-start;
}
for (const full of [false,true]) {
  await run(full);
  const runs=[]; for(let i=0;i<5;i++) runs.push(await run(full));
  runs.sort((a,b)=>a-b);
  const median=runs[2];
  console.log(`${full?'FX on':'FX sends off'}: 12 s stereo/48 kHz offline, median ${median.toFixed(1)} ms (range ${runs[0].toFixed(1)}–${runs[4].toFixed(1)} ms, 5 runs after warmup), ${(seconds*1000/median).toFixed(1)}× realtime equivalent, ${(median/(frames/128)).toFixed(4)} ms average wall-time equivalent per 128 frames. Not a deadline or hardware-latency measurement.`);
}
