# DJ-VULCÃO desktop audio module

Native Web Audio module for two independent decoded tracks. No runtime dependencies, WASM, AudioWorklet, network, persistence or mobile code. The offline development dependencies do not belong in the Vue/Nuxt runtime bundle. This is an optional module and PCM test harness, not the studio UI.

## Integrate without replacing working controls

Copy `src/engine/` into the desktop project. Import `DjAudioEngine` from `DjAudioEngine.js`. In a user click or key event (client only), lazily create one `new AudioContext({ latencyHint: 'interactive' })`, resume it, and keep one engine per active studio. Do not store Web Audio objects inside deep Vue proxies; use `markRaw` or `shallowRef`. Close the context when the studio is disposed and stop animation/timers in the host. The engine already connects the master to `context.destination`.

```js
const ctx = new AudioContext({ latencyHint: 'interactive' });
await ctx.resume();
const dj = new DjAudioEngine(ctx);
const decoded = await dj.loadArrayBuffer(dj.deckA, await file.arrayBuffer());
if (decoded) dj.deckA.play(); // in a real UI, use the Play control, not auto-play
```

- `deckA` / `deckB`: `loadBuffer(buffer)`, `play()`, `pause()`, `stop()` (rewinds), `seek(seconds)`, `setRate(multiplier, 0.25–4)`, `currentPosition()`, `duration`, `playing`. Explicit `play({at, offset})` sets absolute AudioContext clock time and buffer time. `pause({at})` schedules a stop; the deck keeps reporting active until that source ends. UI controls should normally use immediate commands. `setRate` changes tempo **and pitch**. Pull position with `requestAnimationFrame`, not by adding elapsed wall time. A cue-point UI can retain its own position and pass it to `seek`/`play`; no cue-preview bus is included.
- `chA` / `chB`: `setTrim(dB)`, `setFader(0..1)`, `setEq({low,mid,high})` in dB, `setFilterKnob(-1..1)` (negative low-pass, positive high-pass), `setFxSend(0..1)` for the respective parallel wet echo. Keep EQ/trim bounded in the UI and monitor peak levels. FX send is post-channel fader and before its crossfader leg; echo tails don't override that crossfader. `echoA` / `echoB`: `setDelayTime(seconds)` (0.01–2), `setFeedback(0..0.9)`.
- `crossfader.setPosition(0..1)` is equal power, with A left and B right. `master.setMaster(0..1)`, `master.analyser` for PCM meters, `master.setCompressorEnabled(false)` for bypass (not a click-free live toggle). Master compressor is not a hard ceiling; provide visible clipping indication and keep gain staging conservative. Correlated signals can sum above either input even at crossfader center.
- `loadArrayBuffer(deck, bytes)` returns the `AudioBuffer`, or `null` if that decode was superseded by a newer decode for the same deck. Handle rejected unsupported/corrupt audio in the UI. If local file reading itself runs concurrently, use a UI selection token before and after reading to prevent an older choice arriving at the decoder last. Caller can pass the same decoded AudioBuffer to the waveform module; don't decode twice.

## Reproduce

```
npm ci
npm test                 # native Node offline Web Audio reference
npm run test:browser     # actual Chromium OfflineAudioContext, local headless
npm run bench:browser    # browser tests plus five timed renders per configuration
```

The benchmark measures wall-clock time for 12 s of stereo PCM at 48 kHz, with two active decks and the compressor, with and without active EQ/filter/echo. It does not test on-stage, hardware, event-to-speaker latency, dropouts, real-time jitter or installed browser compatibility. Browser runner uses Linux Chromium by default; set `CHROME_PATH` to a matching local executable if needed. Node reference is pinned because a newer native build in this Linux environment did not link against its installed PipeWire. The sample-clock impulse measurement isolates graph look-ahead, not output device latency.

## Not included

No key lock, time-stretch, scratching, beat BPM/sync, looping, slip, cue monitoring, custom effects or Mixxx parity, track library, recording/broadcast, MIDI, device selection, or real soundcard benchmark. Seek and abrupt source switches are not proven clickless. A working UI baseline with some of these features should retain them rather than replace its transport wholesale. Test on a physical desktop/driver with both decks running and UI/redraw stress before claiming low latency or using this on stage.
