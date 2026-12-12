import type { ContainerMetadata } from './types';
import { probeMp3 } from './id3';

/** Sniff format and extract container metadata without a full decode. */
export function probeMetadata(bytes: ArrayBuffer, filename: string): ContainerMetadata {
  const view = new DataView(bytes);
  if (bytes.byteLength >= 12 && view.getUint32(0, false) === 0x52494646 && view.getUint32(8, false) === 0x57415645) {
    // Parse fmt + data chunk sizes for an exact duration.
    let offset = 12, sampleRate = 0, channels = 0, bits = 0, dataLen = 0, fmt = 1;
    while (offset + 8 <= bytes.byteLength) {
      const id = view.getUint32(offset, false);
      const size = view.getUint32(offset + 4, true);
      const body = offset + 8;
      if (id === 0x666d7420) {
        fmt = view.getUint16(body, true);
        channels = view.getUint16(body + 2, true);
        sampleRate = view.getUint32(body + 4, true);
        bits = view.getUint16(body + 14, true);
      } else if (id === 0x64617461) {
        dataLen = Math.min(size, bytes.byteLength - body);
      }
      offset = body + size + (size % 2);
    }
    const bytesPerFrame = channels > 0 ? channels * (bits / 8) : 0;
    const durationSec = sampleRate > 0 && bytesPerFrame > 0 ? dataLen / bytesPerFrame / sampleRate : null;
    return {
      format: 'wav', durationSec, sampleRate: sampleRate || null, channels: channels || null,
      bitDepth: bits || null, bitrateKbps: null, durationEstimated: false,
    };
  }
  const mp3 = probeMp3(bytes);
  if (mp3.sampleRate !== null || bytes.byteLength >= 3) {
    const nameGuess = parseFilename(filename);
    return {
      format: mp3.sampleRate !== null ? 'mp3' : 'unknown',
      durationSec: mp3.durationSec, sampleRate: mp3.sampleRate, channels: mp3.channels,
      bitDepth: null, bitrateKbps: mp3.bitrateKbps, durationEstimated: true,
      title: mp3.tags.title ?? nameGuess.title,
      artist: mp3.tags.artist ?? nameGuess.artist,
    };
  }
  return { format: 'unknown', durationSec: null, sampleRate: null, channels: null, bitDepth: null, bitrateKbps: null, durationEstimated: true };
}

/**
 * Filename fallback: "Artist - Title.mp3", "01 - Artist - Title.mp3",
 * or bare "Title.mp3". Used when tags are absent.
 */
export function parseFilename(filename: string): { title: string; artist?: string } {
  const base = filename.replace(/\.[a-z0-9]+$/i, '').trim();
  const parts = base.split(' - ').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    let [first, ...rest] = parts as [string, ...string[]];
    if (/^\d{1,3}$/.test(first!) && rest.length >= 2) first = rest.shift()!;
    return { artist: first, title: rest.join(' - ') };
  }
  return { title: base };
}
