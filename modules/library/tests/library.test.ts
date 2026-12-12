import { describe, expect, it } from 'vitest';
import { TrackLibrary } from '../src/library';
import { MemoryStorage } from '../src/storage/memory';
import { InlineWaveformClient } from '../src/waveformClient';
import { mp3WithTags, sineWav } from './fixtures';

function makeLibrary() {
  const storage = new MemoryStorage();
  const lib = new TrackLibrary({ storage, waveforms: new InlineWaveformClient(), waveformBuckets: 128 });
  return { lib, storage };
}

describe('TrackLibrary', () => {
  it('imports a WAV, probes metadata and completes analysis', async () => {
    const { lib } = makeLibrary();
    const events: string[] = [];
    lib.on((e) => events.push(e.type));
    const [result] = await lib.importFiles([{ name: 'Calibre - Test Tone.wav', bytes: sineWav(440, 1) }]);
    expect(result!.ok).toBe(true);
    const track = result!.track!;
    expect(track.title).toBe('Test Tone');
    expect(track.artist).toBe('Calibre');
    expect(track.durationSec).toBeCloseTo(1, 3);
    expect(track.format).toBe('wav');

    const wf = await lib.analyze(track.id);
    expect(wf).not.toBeNull();
    expect(wf!.buckets).toBe(128);
    expect(Math.max(...wf!.max)).toBeGreaterThan(0.7);

    const updated = (await lib.list())[0]!;
    expect(updated.analysisStatus).toBe('ready');
    expect(events).toContain('track-added');
    expect(events).toContain('analysis');
  });

  it('imports MP3 using ID3 tags and marks duration as estimate without decoder', async () => {
    const { lib } = makeLibrary();
    const [result] = await lib.importFiles([{ name: 'zz.mp3', bytes: mp3WithTags('Faixa Teste', 'DJ Teste') }]);
    expect(result!.ok).toBe(true);
    const track = result!.track!;
    expect(track.title).toBe('Faixa Teste');
    expect(track.artist).toBe('DJ Teste');
    expect(track.durationSec).toBeGreaterThan(9);
    // No decoder injected: analysis fails gracefully, track stays imported.
    const wf = await lib.analyze(track.id);
    expect(wf).toBeNull();
    const updated = (await lib.list())[0]!;
    expect(updated.analysisStatus).toBe('failed');
    expect(updated.analysisError).toMatch(/decoder/);
  });

  it('computes MP3 peaks when the app injects a decoder', async () => {
    const storage = new MemoryStorage();
    const withDecoder = new TrackLibrary({
      storage, waveforms: new InlineWaveformClient(), waveformBuckets: 64,
      decodeBytes: async () => ({ sampleRate: 44100, channels: [new Float32Array(44100).fill(0.25)] }),
    });
    const [result] = await withDecoder.importFiles([{ name: 'x.mp3', bytes: mp3WithTags('A', 'B') }]);
    const wf = await withDecoder.analyze(result!.track!.id);
    expect(wf).not.toBeNull();
    expect(Math.max(...wf!.max)).toBeCloseTo(0.25, 5);
  });

  it('caches waveforms and serves them from storage', async () => {
    const { lib, storage } = makeLibrary();
    const [result] = await lib.importFiles([{ name: 'a.wav', bytes: sineWav(440, 0.25) }]);
    const id = result!.track!.id;
    await lib.analyze(id);
    const fromCache = await lib.getWaveform(id);
    expect(fromCache).toBeDefined();
    expect(await storage.getWaveform(id)).toBeDefined();
  });

  it('rejects unknown formats without throwing', async () => {
    const { lib } = makeLibrary();
    const [result] = await lib.importFiles([{ name: 'notes.txt', bytes: new Uint8Array([65, 66, 67]).buffer }]);
    expect(result!.ok).toBe(false);
    expect(result!.error).toMatch(/format/);
  });

  it('removes tracks and their audio', async () => {
    const { lib, storage } = makeLibrary();
    const [result] = await lib.importFiles([{ name: 'a.wav', bytes: sineWav(440, 0.1) }]);
    const id = result!.track!.id;
    await lib.remove(id);
    expect(await storage.getTrack(id)).toBeUndefined();
    expect(await storage.getAudio(id)).toBeUndefined();
    expect(await lib.list()).toHaveLength(0);
  });
});
