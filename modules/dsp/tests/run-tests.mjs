// run-tests.mjs - correctness tests for the DJ-VULCAO audio engine.
// Renders real audio through the actual engine graph in OfflineAudioContext
// (node-web-audio-api, spec-compliant Rust implementation) and measures the
// output signal. No mocks: failures here are real DSP failures.

const OfflineAudioContext = globalThis.OfflineAudioContext ?? (await import('node-web-audio-api')).OfflineAudioContext;
import { DjAudioEngine } from '../src/engine/DjAudioEngine.js';
import { sine, composite, clickTrack } from './signals.mjs';
import { rms, db, goertzel, zeroCrossFreq, peakTimes, peakAbs } from './metrics.mjs';

const SR = 48000;
const results = [];

function test(name, fn) { results.push([name, fn]); }
function ok(name, cond, detail) {
  results.out.push({ name, pass: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`);
}

async function render(seconds, build, channels = 1) {
  const ctx = new OfflineAudioContext(channels, Math.round(seconds * SR), SR);
  const engine = new DjAudioEngine(ctx);
  await build(ctx, engine);
  const buf = await ctx.startRendering();
  return buf.getChannelData(0);
}

// 1. Transport: seek offset places the click at the right time.
test('transport-seek', async () => {
  const out = await render(0.5, (ctx, e) => {
    e.deckA.loadBuffer(clickTrack(ctx, 1.0, [{ at: 0.25, amp: 1 }]));
    e.crossfader.setPosition(0);
    e.master.setCompressorEnabled(false);
    e.deckA.play({ at: 0, offset: 0.2 }); // click expected at 0.05 s
  });
  const peaks = peakTimes(out, SR, 0.5);
  ok('transport-seek', peaks.length === 1 && Math.abs(peaks[0].t - 0.05) < 0.002,
     `peaks=${JSON.stringify(peaks.map(p => +p.t.toFixed(4)))}`);
});

// 2. Transport: playbackRate 2.0 doubles sine frequency.
test('playback-rate', async () => {
  const out = await render(0.5, (ctx, e) => {
    e.deckA.loadBuffer(sine(ctx, 440, 1.0));
    e.crossfader.setPosition(0);
    e.master.setCompressorEnabled(false);
    e.deckA.setRate(2.0);
    e.deckA.play({ at: 0 });
  });
  const f = zeroCrossFreq(out, SR, Math.round(0.05 * SR));
  ok('playback-rate', Math.abs(f - 880) < 15, `measured=${f.toFixed(1)} Hz expected=880`);
});

// 3. Transport: pause produces silence, resume continues.
test('pause-resume', async () => {
  const out = await render(1.0, (ctx, e) => {
    e.deckA.loadBuffer(sine(ctx, 440, 2.0));
    e.crossfader.setPosition(0);
    e.master.setCompressorEnabled(false);
    e.deckA.play({ at: 0 });
    e.deckA.pause({ at: 0.25 });
    e.deckA.play({ at: 0.5 });
  });
  const seg = (a, b) => rms(out, Math.round(a * SR), Math.round(b * SR));
  const r1 = seg(0.05, 0.24), r2 = seg(0.27, 0.48), r3 = seg(0.52, 0.74);
  ok('pause-resume', r1 > 0.1 && r2 < 0.001 && r3 > 0.1,
     `rms: play=${r1.toFixed(3)} paused=${r2.toFixed(5)} resumed=${r3.toFixed(3)}`);
});

// 4. Crossfader equal-power law and bus isolation.
test('crossfade-law', async () => {
  async function mixAt(x) {
    const out = await render(0.4, (ctx, e) => {
      e.deckA.loadBuffer(sine(ctx, 440, 1.0));
      e.deckB.loadBuffer(sine(ctx, 1000, 1.0));
      e.master.setCompressorEnabled(false);
      e.crossfader.setPosition(x);
      e.deckA.play({ at: 0 });
      e.deckB.play({ at: 0 });
    });
    const w = [Math.round(0.1 * SR), Math.round(0.35 * SR)];
    return { a: goertzel(out, SR, 440, ...w), b: goertzel(out, SR, 1000, ...w) };
  }
  const left = await mixAt(0), mid = await mixAt(0.5), right = await mixAt(1);
  const fullA = left.a;
  const condLeft = left.a > 0.3 && left.b < 0.01;
  const condRight = right.b > 0.3 && right.a < 0.01;
  const condMid = Math.abs(mid.a / fullA - 0.7071) < 0.05 && Math.abs(mid.b / right.b - 0.7071) < 0.05;
  ok('crossfade-law', condLeft && condRight && condMid,
     `x=0 A=${left.a.toFixed(3)} B=${left.b.toFixed(4)} | x=.5 A=${mid.a.toFixed(3)} B=${mid.b.toFixed(3)} | x=1 A=${right.a.toFixed(4)} B=${right.b.toFixed(3)}`);
});

// 5. EQ: low kill removes the bass band, mid/high pass.
test('eq-low-kill', async () => {
  async function eqRun(lowDb) {
    const out = await render(0.5, (ctx, e) => {
      e.deckA.loadBuffer(composite(ctx, [
        { freq: 100, amp: 0.3 }, { freq: 1000, amp: 0.3 }, { freq: 10000, amp: 0.3 },
      ], 1.0));
      e.crossfader.setPosition(0);
      e.master.setCompressorEnabled(false);
      if (lowDb !== null) e.chA.setEq({ low: lowDb });
      e.deckA.play({ at: 0 });
    });
    const w = [Math.round(0.15 * SR), Math.round(0.49 * SR)];
    return [100, 1000, 10000].map(f => goertzel(out, SR, f, ...w));
  }
  const flat = await eqRun(null);
  const killed = await eqRun(-40);
  const dLow = db(killed[0] / flat[0]);
  const dMid = db(killed[1] / flat[1]);
  const dHigh = db(killed[2] / flat[2]);
  ok('eq-low-kill', dLow < -25 && Math.abs(dMid) < 2 && Math.abs(dHigh) < 2,
     `low ${dLow.toFixed(1)} dB, mid ${dMid.toFixed(2)} dB, high ${dHigh.toFixed(2)} dB`);
});

// 6. Filter knob: lowpass side kills highs, keeps lows.
test('filter-lowpass-sweep', async () => {
  async function filt(knob) {
    const out = await render(0.5, (ctx, e) => {
      e.deckA.loadBuffer(composite(ctx, [{ freq: 200, amp: 0.3 }, { freq: 5000, amp: 0.3 }], 1.0));
      e.crossfader.setPosition(0);
      e.master.setCompressorEnabled(false);
      e.chA.setFilterKnob(knob);
      e.deckA.play({ at: 0 });
    });
    const w = [Math.round(0.15 * SR), Math.round(0.49 * SR)];
    return [goertzel(out, SR, 200, ...w), goertzel(out, SR, 5000, ...w)];
  }
  const flat = await filt(0);
  const swept = await filt(-0.5);
  const dLow = db(swept[0] / flat[0]);
  const dHigh = db(swept[1] / flat[1]);
  ok('filter-lowpass-sweep', dHigh < -12 && Math.abs(dLow) < 3,
     `200 Hz ${dLow.toFixed(1)} dB, 5 kHz ${dHigh.toFixed(1)} dB`);
});

// 7. Echo: repeats at the delay time with feedback decay.
test('echo-timing-decay', async () => {
  const out = await render(1.0, (ctx, e) => {
    e.deckA.loadBuffer(clickTrack(ctx, 1.0, [{ at: 0.01, amp: 1 }]));
    e.crossfader.setPosition(0);
    e.chA.setFxSend(1);
    e.echoA.setFeedback(0.5);
    e.master.setCompressorEnabled(false);
    e.deckA.play({ at: 0 });
  });
  const peaks = peakTimes(out, SR, 0.05).filter(p => p.t > 0.2).slice(0, 3);
  const timesOk = peaks.length >= 3 &&
    Math.abs(peaks[0].t - 0.26) < 0.01 &&
    Math.abs(peaks[1].t - 0.51) < 0.01 &&
    Math.abs(peaks[2].t - 0.76) < 0.01;
  const ratio = peaks.length >= 2 ? peaks[1].amp / peaks[0].amp : 0;
  ok('echo-timing-decay', timesOk && Math.abs(ratio - 0.5) < 0.08,
     `peaks=${JSON.stringify(peaks.map(p => [+p.t.toFixed(3), +p.amp.toFixed(3)]))} decay=${ratio.toFixed(3)}`);
});

// 8. Master compressor reduces a hot signal.
test('compressor-reduction', async () => {
  async function comp(on) {
    const out = await render(0.5, (ctx, e) => {
      e.deckA.loadBuffer(sine(ctx, 440, 1.0, 1.0)); // 0 dBFS
      e.crossfader.setPosition(0);
      e.master.setCompressorEnabled(on);
      e.deckA.play({ at: 0 });
    });
    return peakAbs(out, Math.round(0.2 * SR));
  }
  const off = await comp(false);
  const on = await comp(true);
  const reduction = db(off / on);
  ok('compressor-reduction', reduction > 2,
     `peak off=${off.toFixed(3)} on=${on.toFixed(3)} reduction=${reduction.toFixed(1)} dB`);
});

// Measure deliberate compressor look-ahead against the no-compressor graph.
test('graph-impulse-latency', async () => {
  async function onset(on) {
    const out = await render(0.2, (ctx, e) => {
      e.deckA.loadBuffer(clickTrack(ctx, 0.15, [{at:0.05,amp:0.05}]));
      e.crossfader.setPosition(0);
      e.master.setCompressorEnabled(on);
      e.deckA.play({at:0});
    });
    return out.findIndex(x => Math.abs(x) > 0.01);
  }
  const dry = await onset(false), compressed = await onset(true);
  const delay = (compressed - dry) / SR * 1000;
  ok('graph-impulse-latency', Math.abs(dry - 0.05 * SR) <= 1 && delay > 0 && delay < 15,
    `dry sample=${dry} compressed=${compressed}; compressor adds ${delay.toFixed(3)} ms offline`);
});

test('echo-crossfader-isolation', async () => {
  const out = await render(0.8, (ctx,e) => {
    e.deckA.loadBuffer(clickTrack(ctx, 0.5, [{at:0.05,amp:1}]));
    e.master.setCompressorEnabled(false);
    e.crossfader.setPosition(0);
    e.crossfader.setPosition(1,{at:0.1});
    e.chA.setFxSend(1);
    e.deckA.play();
  });
  const before = peakAbs(out,0,4800), after = peakAbs(out,9600);
  ok('echo-crossfader-isolation', before > 0.7 && after < 0.0001, `before=${before.toFixed(4)} after=${after.toFixed(6)}`);
});

// run all
results.out = [];
const only = results;
let failed = 0;
for (const [name, fn] of only) {
  try { await fn(); }
  catch (err) { ok(name, false, `exception: ${err.message}`); }
}
for (const r of results.out) if (!r.pass) failed++;
console.log(`\n${results.out.length - failed}/${results.out.length} passed`);
if (typeof process !== 'undefined') process.exitCode = failed ? 1 : 0;
export const report = results.out;
