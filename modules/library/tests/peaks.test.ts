import { describe, expect, it } from 'vitest';
import { computePeaks, computePeaksAsync } from '../src/peaks';
import { silencePcm, sinePcm, twoTonePcm } from './fixtures';

describe('computePeaks', () => {
  it('reports exact duration, rate and channel count', () => {
    const data = computePeaks(sinePcm(440, 1.0, 44100, 2), { buckets: 100 })!;
    expect(data.durationSec).toBeCloseTo(1.0, 5);
    expect(data.sampleRate).toBe(44100);
    expect(data.channels).toBe(2);
    expect(data.buckets).toBe(100);
    expect(data.min.length).toBe(100);
    expect(data.bands!.low.length).toBe(100);
  });

  it('min/max track a sine amplitude', () => {
    const data = computePeaks(sinePcm(440, 1.0, 44100, 2, 0.8), { buckets: 10, bands: false })!;
    for (let b = 0; b < 10; b++) {
      expect(data.max[b]!).toBeGreaterThan(0.75);
      expect(data.max[b]!).toBeLessThanOrEqual(0.81);
      expect(data.min[b]!).toBeLessThan(-0.75);
    }
  });

  it('silence yields zero peaks and zero bands', () => {
    const data = computePeaks(silencePcm(0.5), { buckets: 50 })!;
    expect(Math.max(...data.max)).toBe(0);
    expect(Math.min(...data.min)).toBe(0);
    expect(Math.max(...data.bands!.low)).toBe(0);
    expect(Math.max(...data.bands!.high)).toBe(0);
  });

  it('splits a 100 Hz + 8 kHz two-tone into low and high bands', () => {
    const data = computePeaks(twoTonePcm(100, 8000, 1.0), { buckets: 20 })!;
    const low = Math.max(...data.bands!.low);
    const mid = Math.max(...data.bands!.mid);
    const high = Math.max(...data.bands!.high);
    expect(low).toBeGreaterThan(80);   // ~0.4 amplitude in low band
    expect(high).toBeGreaterThan(80);  // ~0.4 amplitude in high band
    expect(mid).toBeLessThan(low);     // little energy between bands
    expect(mid).toBeLessThan(high);
  });

  it('honours shouldContinue cancellation', () => {
    const data = computePeaks(sinePcm(440, 5), { buckets: 100, shouldContinue: () => false });
    expect(data).toBeNull();
  });

  it('async variant matches sync output', async () => {
    const pcm = sinePcm(440, 0.25);
    const a = computePeaks(pcm, { buckets: 64 })!;
    const b = (await computePeaksAsync(pcm, { buckets: 64, chunkSize: 4096 }))!;
    expect(b.max).toEqual(a.max);
    expect(b.min).toEqual(a.min);
    expect(b.bands!.mid).toEqual(a.bands!.mid);
  });
});
