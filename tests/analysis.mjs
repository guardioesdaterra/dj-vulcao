import assert from 'node:assert/strict';import {tempoFromPeaks} from '../app/lib/analysis.js';
for(const bpm of [95,107,123,141,164]){const sec=25,fps=80,data=Array.from({length:sec*fps},(_,i)=>{const phase=i/fps*bpm/60%1;return .55*Math.exp(-((phase-.082)**2)/.004)+.12*Math.exp(-((phase-.57)**2)/.006)});const found=tempoFromPeaks(data,sec);assert.ok(found&&Math.abs(found.bpm-bpm)<1.5,JSON.stringify({bpm,found}));}assert.equal(tempoFromPeaks(new Float32Array(2000),25),null);assert.equal(tempoFromPeaks([1,0,.5],2),null);console.log('Tempo suggestion: five synthetic tempos and two rejection cases passed');
import {alignPhase} from '../app/lib/beatgrid.js';
assert.ok(Math.abs(alignPhase({position:10.13,anchor:0,bpm:120,duration:30},{position:5.2,anchor:.1,bpm:120})-10.1)<1e-6);
assert.ok(Math.abs(alignPhase({position:10.33,anchor:.1,bpm:60,duration:30},{position:7.2,anchor:0,bpm:150})-10.1)<1e-6);
assert.equal(alignPhase({position:2,anchor:null,bpm:120,duration:30},{position:2,anchor:0,bpm:120}),null);
console.log('One-shot sync: nearest beat phase, two rates with offsets, missing anchor');
