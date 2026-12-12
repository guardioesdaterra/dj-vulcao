import type { PcmData, WaveformData } from './types';

/** Biquad coefficients for a 2nd-order Butterworth filter (RBJ cookbook). */
function biquad(fc: number, fs: number, kind: 'low' | 'high') {
  const w0 = (2 * Math.PI * fc) / fs;
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const cosw0 = Math.cos(w0);
  const a0 = 1 + alpha;
  const a1 = (-2 * cosw0) / a0;
  const a2 = (1 - alpha) / a0;
  if (kind === 'low') {
    return { b0: ((1 - cosw0) / 2) / a0, b1: (1 - cosw0) / a0, b2: ((1 - cosw0) / 2) / a0, a1, a2 };
  }
  return { b0: ((1 + cosw0) / 2) / a0, b1: -(1 + cosw0) / a0, b2: ((1 + cosw0) / 2) / a0, a1, a2 };
}

type Biquad = ReturnType<typeof biquad>;

function applyBiquad(src: Float32Array, c: Biquad): Float32Array {
  const out = new Float32Array(src.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < src.length; i++) {
    const x0 = src[i]!;
    const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    out[i] = y0;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
  }
  return out;
}

/** Mixxx-like band split: low < 300 Hz, high > 3 kHz, mid in between. */
export const LOW_CUT_HZ = 300;
export const HIGH_CUT_HZ = 3000;

export interface ComputePeaksOptions {
  /** Columns to render. Default 2048. */
  buckets?: number;
  /** Compute 3-band magnitudes. Default true. */
  bands?: boolean;
  /** Checked between chunks; return false to abort (worker cancellation). */
  shouldContinue?: () => boolean;
  /** Samples between shouldContinue checks / event-loop yields. Default 262144. */
  chunkSize?: number;
}

interface DriverState {
  data: WaveformData;
  pcm: PcmData;
  buckets: number;
  samplesPerBucket: number;
  lowSig: Float32Array | null;
  midSig: Float32Array | null;
  highSig: Float32Array | null;
}

function setup(pcm: PcmData, opts: ComputePeaksOptions): DriverState {
  const buckets = Math.max(1, opts.buckets ?? 2048);
  const withBands = opts.bands ?? true;
  if (pcm.channels.length === 0) throw new Error('pcm has no channels');
  const length = pcm.channels[0]!.length;
  const { sampleRate } = pcm;
  const data: WaveformData = {
    buckets, sampleRate, durationSec: length / sampleRate, channels: pcm.channels.length,
    min: new Float32Array(buckets), max: new Float32Array(buckets),
  };
  let lowSig: Float32Array | null = null, midSig: Float32Array | null = null, highSig: Float32Array | null = null;
  if (withBands) {
    const mono = new Float32Array(length);
    for (const ch of pcm.channels) for (let i = 0; i < length; i++) mono[i] = mono[i]! + ch[i]! / pcm.channels.length;
    lowSig = applyBiquad(mono, biquad(LOW_CUT_HZ, sampleRate, 'low'));
    highSig = applyBiquad(mono, biquad(HIGH_CUT_HZ, sampleRate, 'high'));
    midSig = new Float32Array(length);
    for (let i = 0; i < length; i++) midSig[i] = mono[i]! - lowSig[i]! - highSig[i]!;
    data.bands = { low: new Uint8Array(buckets), mid: new Uint8Array(buckets), high: new Uint8Array(buckets) };
  }
  return { data, pcm, buckets, samplesPerBucket: Math.max(1, Math.ceil(length / buckets)), lowSig, midSig, highSig };
}

/** Compute one bucket. */
function bucket(s: DriverState, b: number): void {
  const length = s.pcm.channels[0]!.length;
  const start = b * s.samplesPerBucket;
  if (start >= length) return;
  const end = Math.min(length, start + s.samplesPerBucket);
  let mn = 0, mx = 0;
  for (const ch of s.pcm.channels) {
    for (let i = start; i < end; i++) {
      const v = ch[i]!;
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
  }
  s.data.min[b] = mn;
  s.data.max[b] = mx;
  if (s.data.bands) {
    let l = 0, m = 0, h = 0;
    for (let i = start; i < end; i++) {
      const lv = Math.abs(s.lowSig![i]!); if (lv > l) l = lv;
      const mv = Math.abs(s.midSig![i]!); if (mv > m) m = mv;
      const hv = Math.abs(s.highSig![i]!); if (hv > h) h = hv;
    }
    s.data.bands.low[b] = Math.min(255, Math.round(l * 255));
    s.data.bands.mid[b] = Math.min(255, Math.round(m * 255));
    s.data.bands.high[b] = Math.min(255, Math.round(h * 255));
  }
}

function* driver(pcm: PcmData, opts: ComputePeaksOptions): Generator<void, WaveformData> {
  const s = setup(pcm, opts);
  const length = pcm.channels[0]!.length;
  const chunk = Math.max(1024, opts.chunkSize ?? 262144);
  const bucketsPerChunk = Math.max(1, Math.floor(chunk / s.samplesPerBucket));
  for (let b = 0; b < s.buckets; b++) {
    bucket(s, b);
    if (b % bucketsPerChunk === bucketsPerChunk - 1 || b === s.buckets - 1) yield;
    if (s.samplesPerBucket * (b + 1) >= length && s.samplesPerBucket > 1) {
      // Remaining buckets are beyond the audio; finish early.
      if (b === s.buckets - 1) break;
    }
  }
  return s.data;
}

/** Synchronous peaks computation (pure; safe in Node tests and workers). */
export function computePeaks(pcm: PcmData, opts: ComputePeaksOptions = {}): WaveformData | null {
  const cont = opts.shouldContinue ?? (() => true);
  const d = driver(pcm, opts);
  while (true) {
    const step = d.next();
    if (step.done) return step.value;
    if (!cont()) return null;
  }
}

/** Async variant: yields to the event loop between chunks so a Web Worker can
 *  receive cancel messages mid-computation. */
export async function computePeaksAsync(pcm: PcmData, opts: ComputePeaksOptions = {}): Promise<WaveformData | null> {
  const cont = opts.shouldContinue ?? (() => true);
  const d = driver(pcm, opts);
  while (true) {
    const step = d.next();
    if (step.done) return step.value;
    await new Promise((r) => setTimeout(r, 0));
    if (!cont()) return null;
  }
}
