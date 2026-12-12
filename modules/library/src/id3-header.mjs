// Read the ten-byte ID3v2 header before reading any frame data.
export const COVER_TAG_CAP = 1024 * 1024;
export function coverTagLength(b) {
  if (!b || b.length < 10 || b[0] !== 73 || b[1] !== 68 || b[2] !== 51 || b[3] < 2 || b[3] > 4) return 0;
  if ((b[6] | b[7] | b[8] | b[9]) & 128) return 0;
  const n = (b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9];
  return n > 0 && n + 10 <= COVER_TAG_CAP ? n + 10 : 0;
}
export async function blobCoverTag(blob, signal) {
  if (!(blob instanceof Blob) || signal?.aborted) return null;
  const header = new Uint8Array(await blob.slice(0, 10).arrayBuffer());
  const n = coverTagLength(header);
  if (signal?.aborted || !n || n > blob.size) return null;
  return blob.slice(0, n).arrayBuffer();
}
