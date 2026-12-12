# DJ-VULCÃO library + waveform module — integration contract

Desktop-only, local-only track library and waveform analysis. Zero runtime
dependencies, no network I/O (guarded by `tests/privacy.test.ts`). TypeScript,
ESM. Built for the Vue/Nuxt desktop app owned by the UI workstream; nothing in
this module renders UI.

## Merge

Copy `src/` into the app (suggested: `app/lib/library/`) and keep the internal
relative imports as-is. The module never imports from the app, so there are no
file collisions with the UI workstream. `npm run typecheck` passes under
`strict` with `moduleResolution: Bundler`.

## Wiring in the Nuxt app

```ts
import { TrackLibrary } from './lib/library/library';
import { IdbStorage } from './lib/library/storage/idb';
import { WaveformClient } from './lib/library/waveformClient';

const worker = new Worker(
  new URL('./lib/library/worker/waveform.worker.ts', import.meta.url),
  { type: 'module' },
);
const waveforms = new WaveformClient(worker);

const audioCtx = new AudioContext();
const library = new TrackLibrary({
  storage: new IdbStorage(),
  waveforms,
  // Worker cannot decode MP3: decode on the UI side, PCM transfers zero-copy.
  decodeBytes: async (bytes) => {
    const buf = await audioCtx.decodeAudioData(bytes);
    return {
      sampleRate: buf.sampleRate,
      channels: Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c)),
    };
  },
});
```

Vite bundles the worker from that `new URL` pattern automatically.

## Usage flow

1. `await library.importFiles([{ name, bytes }])` — one entry per dropped or
   picked file. Returns per-file `ImportResult`; failures are reported, not
   thrown. Metadata comes from container headers (exact for WAV, bitrate
   estimate for MP3), ID3v2 TIT2/TPE1 tags, then filename fallback
   (`"Artist - Title.ext"`, `"03 - Artist - Title.ext"`).
2. Analysis of imported tracks is queued automatically at backlog priority.
   Subscribe with `library.on(e => ...)` for `track-added` / `analysis` /
   `track-removed`.
3. When the user loads a track on a deck: `await library.prioritize(track.id)`
   jumps its peaks job ahead of the backlog and returns cached peaks when ready.
4. Render with `await library.getWaveform(trackId)`: columnar `min`/`max`
   Float32 per bucket plus optional Mixxx-style 3-band magnitudes
   (`bands.low/mid/high`, 0–255 per bucket; split at 300 Hz / 3 kHz).
   Draw one vertical line per bucket between `min[b]` and `max[b]`, tint by band.
5. `await library.getAudio(trackId)` returns the original bytes for
   `decodeAudioData` at deck load.

`InlineWaveformClient` is the same contract without a worker (SSR, tests,
fallback when Worker construction fails).

## Guarantees and limits

- Privacy: audio bytes and peaks live in memory or origin-scoped IndexedDB
  (`dj-vulcao-library` database). The module contains no fetch/XHR/WebSocket/
  beacon calls; the privacy test fails the build if one is ever added.
- WAV (PCM 8/16/24/32-bit int, 32-bit float) decodes inside the worker;
  duration is exact.
- MP3 duration is a file-size/bitrate estimate (CBR-accurate, approximate for
  VBR). Sample rate, channels and ID3v2 tags are read exactly. Refine duration
  on first deck load via `decodeAudioData` if the UI needs sample-exact length.
- Worker cancellation is cooperative between chunks (`computePeaksAsync`
  yields); client-side queue reorder and dedupe are synchronous.
- Out of scope by design: BPM/key detection and beatgrids (`TrackRecord.bpm`
  is reserved), MP3 decode inside the worker, non-WAV/MP3 containers.

## Tests

`npm test` (vitest, Node): 31 tests across WAV round-trip (16/24-bit),
min/max peaks vs known sine amplitude, silence, 100 Hz + 8 kHz band split,
sync/async parity, cooperative cancel, ID3v2 tag parsing, MP3 frame probe,
filename fallback, queue ordering/dedupe/cancel/promote, library import
lifecycle with in-memory storage, and the no-network guard.
