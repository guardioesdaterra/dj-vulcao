/** Synthetic audio fixtures: programmatic WAVs and crafted ID3/MP3 headers. */
import { encodeWav16 } from '../src/wav';
import type { PcmData } from '../src/types';

export function sinePcm(freq: number, seconds: number, sampleRate = 44100, channels = 2, amplitude = 0.8): PcmData {
  const n = Math.round(seconds * sampleRate);
  const chs: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    const ch = new Float32Array(n);
    for (let i = 0; i < n; i++) ch[i] = amplitude * Math.sin((2 * Math.PI * freq * i) / sampleRate);
    chs.push(ch);
  }
  return { sampleRate, channels: chs };
}

export function silencePcm(seconds: number, sampleRate = 44100): PcmData {
  return { sampleRate, channels: [new Float32Array(Math.round(seconds * sampleRate))] };
}

/** Two sines: low band (100 Hz) left-dominant content for band tests. */
export function twoTonePcm(lowHz: number, highHz: number, seconds: number, sampleRate = 44100): PcmData {
  const n = Math.round(seconds * sampleRate);
  const ch = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    ch[i] = 0.4 * Math.sin((2 * Math.PI * lowHz * i) / sampleRate) + 0.4 * Math.sin((2 * Math.PI * highHz * i) / sampleRate);
  }
  return { sampleRate, channels: [ch] };
}

export function sineWav(freq: number, seconds: number, sampleRate = 44100, channels = 2, amplitude = 0.8): ArrayBuffer {
  return encodeWav16(sinePcm(freq, seconds, sampleRate, channels, amplitude));
}

/** Minimal 24-bit stereo WAV with a known ramp, to test the 24-bit path. */
export function rampWav24(frames = 480, sampleRate = 48000): ArrayBuffer {
  const channels = 2;
  const dataSize = frames * channels * 3;
  const buffer = new ArrayBuffer(44 + dataSize);
  const v = new DataView(buffer);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + dataSize, true); w(8, 'WAVE');
  w(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * channels * 3, true);
  v.setUint16(32, channels * 3, true); v.setUint16(34, 24, true);
  w(36, 'data'); v.setUint32(40, dataSize, true);
  let p = 44;
  for (let i = 0; i < frames; i++) {
    const s = Math.round(((i / frames) * 2 - 1) * 8388607); // -1..1 ramp
    for (let c = 0; c < channels; c++) {
      v.setUint8(p, s & 0xff); v.setUint8(p + 1, (s >> 8) & 0xff); v.setUint8(p + 2, (s >> 16) & 0xff);
      p += 3;
    }
  }
  return buffer;
}

function syncsafeBytes(n: number): number[] {
  return [(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f];
}

function textFrame(id: string, text: string): number[] {
  const body = [3, ...[...text].map((c) => c.charCodeAt(0))]; // encoding 3 = UTF-8
  return [...[...id].map((c) => c.charCodeAt(0)), ...syncsafeBytes(body.length), 0, 0, ...body];
}

/** ID3v2.4 header with TIT2/TPE1, followed by one MPEG1 Layer III frame header
 *  and padding sized to imply a known duration at the frame's bitrate. */
export function mp3WithTags(title: string, artist: string, audioBytes = 128000 * 10 / 8): ArrayBuffer {
  const frames = [...textFrame('TIT2', title), ...textFrame('TPE1', artist)];
  const header = [0x49, 0x44, 0x33, 4, 0, 0, ...syncsafeBytes(frames.length)];
  // MPEG1 Layer III, 128 kbps, 44100 Hz, stereo: FF FB 90 00
  const frameHeader = [0xff, 0xfb, 0x90, 0x00];
  const out = new Uint8Array(header.length + frames.length + frameHeader.length + audioBytes);
  out.set(header, 0);
  out.set(frames, header.length);
  out.set(frameHeader, header.length + frames.length);
  return out.buffer;
}
