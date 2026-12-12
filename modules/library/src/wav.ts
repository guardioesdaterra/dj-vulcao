import type { PcmData } from './types';

/** Minimal RIFF/WAVE parser: PCM 16/24/32-bit integer and 32-bit float. */
export function decodeWav(bytes: ArrayBuffer): PcmData {
  const view = new DataView(bytes);
  if (bytes.byteLength < 44 || view.getUint32(0, false) !== 0x52494646 || view.getUint32(8, false) !== 0x57415645) {
    throw new Error('not a RIFF/WAVE file');
  }
  let offset = 12;
  let audioFormat = 0, numChannels = 0, sampleRate = 0, bitsPerSample = 0;
  let dataOffset = -1, dataLength = 0;
  while (offset + 8 <= bytes.byteLength) {
    const id = view.getUint32(offset, false);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === 0x666d7420) { // 'fmt '
      audioFormat = view.getUint16(body, true);
      numChannels = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bitsPerSample = view.getUint16(body + 14, true);
    } else if (id === 0x64617461) { // 'data'
      dataOffset = body;
      dataLength = Math.min(size, bytes.byteLength - body);
    }
    offset = body + size + (size % 2); // chunks are word-aligned
  }
  if (dataOffset < 0 || numChannels === 0) throw new Error('WAVE data chunk missing');
  if (audioFormat !== 1 && audioFormat !== 3) throw new Error(`unsupported WAVE format ${audioFormat}`);

  const bytesPerSample = bitsPerSample / 8;
  const frames = Math.floor(dataLength / (bytesPerSample * numChannels));
  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) channels.push(new Float32Array(frames));

  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const p = dataOffset + (i * numChannels + c) * bytesPerSample;
      let v: number;
      if (audioFormat === 3) {
        v = view.getFloat32(p, true);
      } else if (bitsPerSample === 16) {
        v = view.getInt16(p, true) / 32768;
      } else if (bitsPerSample === 24) {
        const b0 = view.getUint8(p), b1 = view.getUint8(p + 1), b2 = view.getUint8(p + 2);
        let s = (b2 << 16) | (b1 << 8) | b0;
        if (s & 0x800000) s -= 0x1000000;
        v = s / 8388608;
      } else if (bitsPerSample === 32) {
        v = view.getInt32(p, true) / 2147483648;
      } else if (bitsPerSample === 8) {
        v = (view.getUint8(p) - 128) / 128;
      } else {
        throw new Error(`unsupported WAVE bit depth ${bitsPerSample}`);
      }
      channels[c]![i] = Math.max(-1, Math.min(1, v));
    }
  }
  return { sampleRate, channels };
}

/** Serialise PCM as a 16-bit PCM WAVE (used by tests and exports). */
export function encodeWav16(pcm: PcmData): ArrayBuffer {
  const numChannels = pcm.channels.length;
  const frames = pcm.channels[0]?.length ?? 0;
  const dataSize = frames * numChannels * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (o: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF'); view.setUint32(4, 36 + dataSize, true); writeStr(8, 'WAVE');
  writeStr(12, 'fmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, numChannels, true);
  view.setUint32(24, pcm.sampleRate, true);
  view.setUint32(28, pcm.sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true); view.setUint16(34, 16, true);
  writeStr(36, 'data'); view.setUint32(40, dataSize, true);
  let p = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const v = Math.max(-1, Math.min(1, pcm.channels[c]![i]!));
      view.setInt16(p, Math.round(v * 32767), true);
      p += 2;
    }
  }
  return buffer;
}
