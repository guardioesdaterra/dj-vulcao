/** In-memory storage adapter: tests and ephemeral sessions. Everything stays
 *  in this tab's RAM; nothing is persisted or transmitted. */
import { coverTagLength } from '../id3-header.mjs';
import type { LibraryStorage, TrackRecord, WaveformData } from '../types';

export class MemoryStorage implements LibraryStorage {
  private tracks = new Map<string, TrackRecord>();
  private audio = new Map<string, ArrayBuffer>();
  private waveforms = new Map<string, WaveformData>();

  async putTrack(record: TrackRecord, audio: ArrayBuffer): Promise<void> {
    this.tracks.set(record.id, record);
    this.audio.set(record.id, audio);
  }
  async getTrack(id: string): Promise<TrackRecord | undefined> { return this.tracks.get(id); }
  async listTracks(): Promise<TrackRecord[]> {
    return [...this.tracks.values()].sort((a, b) => a.addedAt - b.addedAt);
  }
  async removeTrack(id: string): Promise<void> {
    this.tracks.delete(id); this.audio.delete(id); this.waveforms.delete(id);
  }
  async getCoverTag(id: string, signal?: AbortSignal): Promise<ArrayBuffer | null> {
    const bytes = this.audio.get(id);
    if (!bytes || signal?.aborted) return null;
    const n = coverTagLength(new Uint8Array(bytes, 0, Math.min(10, bytes.byteLength)));
    return n && n <= bytes.byteLength ? bytes.slice(0, n) : null;
  }
  async getAudio(id: string): Promise<ArrayBuffer | undefined> { return this.audio.get(id); }
  async putWaveform(id: string, data: WaveformData): Promise<void> { this.waveforms.set(id, data); }
  async getWaveform(id: string): Promise<WaveformData | undefined> { return this.waveforms.get(id); }
}
