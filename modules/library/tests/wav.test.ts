import { describe, expect, it } from 'vitest';
import { decodeWav, encodeWav16 } from '../src/wav';
import { rampWav24, sinePcm, sineWav } from './fixtures';

describe('decodeWav', () => {
  it('round-trips 16-bit stereo PCM with correct rate/channels/length', () => {
    const pcm = sinePcm(440, 0.5, 44100, 2, 0.5);
    const decoded = decodeWav(encodeWav16(pcm));
    expect(decoded.sampleRate).toBe(44100);
    expect(decoded.channels).toHaveLength(2);
    expect(decoded.channels[0]!.length).toBe(Math.round(0.5 * 44100));
    // 16-bit quantisation: within 1 LSB of source
    const err = Math.abs(decoded.channels[0]![1000]! - pcm.channels[0]![1000]!);
    expect(err).toBeLessThan(1 / 32767);
  });

  it('decodes 24-bit PCM ramps', () => {
    const decoded = decodeWav(rampWav24(480, 48000));
    expect(decoded.sampleRate).toBe(48000);
    expect(decoded.channels).toHaveLength(2);
    expect(decoded.channels[0]!.length).toBe(480);
    expect(decoded.channels[0]![0]).toBeCloseTo(-1, 4);
    expect(decoded.channels[0]![479]).toBeGreaterThan(0.99);
  });

  it('rejects non-WAVE input', () => {
    expect(() => decodeWav(new Uint8Array([1, 2, 3, 4]).buffer)).toThrow(/RIFF/);
  });
});

describe('encodeWav16', () => {
  it('clamps out-of-range samples instead of wrapping', () => {
    const pcm = { sampleRate: 8000, channels: [new Float32Array([2, -2, 0])] };
    const decoded = decodeWav(encodeWav16(pcm));
    expect(decoded.channels[0]![0]).toBeCloseTo(1, 3);
    expect(decoded.channels[0]![1]).toBeCloseTo(-1, 3);
  });
  it('produces a buffer decodeWav accepts (fixture sanity)', () => {
    expect(() => decodeWav(sineWav(220, 0.1))).not.toThrow();
  });
});
