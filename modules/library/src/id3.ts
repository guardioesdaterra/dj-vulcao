/** ID3v2 tag reader + MPEG frame probe. No dependencies. */

const MPEG_BITRATES: Record<number, number[]> = {
  // MPEG1 Layer III, MPEG2/2.5 Layer III (kbps), index 1..14
  3: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  0: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const MPEG_SAMPLE_RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
};

export interface Id3Tags { title?: string; artist?: string; }
export interface Mp3Probe {
  bitrateKbps: number | null;
  sampleRate: number | null;
  channels: number | null;
  /** Estimated from file size and bitrate; null when no frame was found. */
  durationSec: number | null;
  durationEstimated: boolean;
  tags: Id3Tags;
}

function decodeTextFrame(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  const encoding = bytes[0]!;
  const body = bytes.subarray(1);
  try {
    if (encoding === 0) return new TextDecoder('iso-8859-1').decode(body).replace(/\0+$/, '');
    if (encoding === 1) return new TextDecoder('utf-16').decode(body).replace(/\0+$/, '');
    if (encoding === 2) return new TextDecoder('utf-16be').decode(body).replace(/\0+$/, '');
    return new TextDecoder('utf-8').decode(body).replace(/\0+$/, '');
  } catch {
    return '';
  }
}

function syncsafe(view: DataView, offset: number): number {
  return (view.getUint8(offset) << 21) | (view.getUint8(offset + 1) << 14) |
    (view.getUint8(offset + 2) << 7) | view.getUint8(offset + 3);
}

/** Returns byte offset of the first audio frame (past any ID3v2 tag). */
export function skipId3(bytes: ArrayBuffer): number {
  const view = new DataView(bytes);
  if (bytes.byteLength < 10) return 0;
  if (view.getUint8(0) !== 0x49 || view.getUint8(1) !== 0x44 || view.getUint8(2) !== 0x33) return 0; // 'ID3'
  const size = syncsafe(view, 6);
  let total = 10 + size;
  if (view.getUint8(5) & 0x10) total += 10; // footer flag
  return Math.min(total, bytes.byteLength);
}

export function readId3v2(bytes: ArrayBuffer): Id3Tags {
  const tags: Id3Tags = {};
  const view = new DataView(bytes);
  if (bytes.byteLength < 10 || view.getUint8(0) !== 0x49 || view.getUint8(1) !== 0x44 || view.getUint8(2) !== 0x33) return tags;
  const major = view.getUint8(3)!;
  const size = syncsafe(view, 6);
  let offset = 10;
  const end = Math.min(10 + size, bytes.byteLength);
  while (offset + 10 <= end) {
    const id = String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const frameSize = major === 4 ? syncsafe(view, offset + 4) : view.getUint32(offset + 4, false);
    if (frameSize <= 0 || offset + 10 + frameSize > bytes.byteLength) break;
    const body = new Uint8Array(bytes, offset + 10, frameSize);
    if (id === 'TIT2' && !tags.title) tags.title = decodeTextFrame(body) || undefined;
    if ((id === 'TPE1' || id === 'TPE2') && !tags.artist) tags.artist = decodeTextFrame(body) || undefined;
    offset += 10 + frameSize;
  }
  return tags;
}

/** Probe an MP3 buffer for the first valid frame header and derive metadata. */
export function probeMp3(bytes: ArrayBuffer): Mp3Probe {
  const tags = readId3v2(bytes);
  const start = skipId3(bytes);
  const view = new DataView(bytes);
  const limit = Math.min(bytes.byteLength - 4, start + 256 * 1024);
  for (let i = start; i < limit; i++) {
    if (view.getUint8(i) !== 0xff || (view.getUint8(i + 1)! & 0xe0) !== 0xe0) continue;
    const version = (view.getUint8(i + 1)! >> 3) & 0x3; // 3=MPEG1 2=MPEG2 0=MPEG2.5
    const layer = (view.getUint8(i + 1)! >> 1) & 0x3;
    if (version === 1 || layer !== 1) continue; // Layer III only
    const bitrateIdx = (view.getUint8(i + 2)! >> 4) & 0xf;
    const rateIdx = (view.getUint8(i + 2)! >> 2) & 0x3;
    if (bitrateIdx === 0 || bitrateIdx === 15 || rateIdx === 3) continue;
    const bitrateKbps = MPEG_BITRATES[version]![bitrateIdx]!;
    const sampleRate = MPEG_SAMPLE_RATES[version]![rateIdx]!;
    const channels = ((view.getUint8(i + 3)! >> 6) & 0x3) === 3 ? 1 : 2;
    const audioBytes = bytes.byteLength - start;
    const durationSec = (audioBytes * 8) / (bitrateKbps * 1000);
    return { bitrateKbps, sampleRate, channels, durationSec, durationEstimated: true, tags };
  }
  return { bitrateKbps: null, sampleRate: null, channels: null, durationSec: null, durationEstimated: true, tags };
}
