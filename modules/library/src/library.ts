/**
 * TrackLibrary: local import, metadata, queue and waveform orchestration.
 * Privacy: this module performs no network I/O. Audio bytes live in the
 * storage adapter (memory or origin-scoped IndexedDB) and are only ever
 * handed to the injected waveform client or decoder.
 */
import { probeMetadata, parseFilename } from './metadata';
import type {
  ImportResult, LibraryEvent, LibraryStorage, PcmData, TrackRecord, WaveformData,
} from './types';
import type { WaveformClientLike } from './waveformClient';

export interface ImportableFile {
  name: string;
  bytes: ArrayBuffer;
}

export interface LibraryOptions {
  storage: LibraryStorage;
  waveforms: WaveformClientLike;
  /**
   * Injected by the app for formats the worker cannot decode (MP3 etc.):
   * typically wraps AudioContext.decodeAudioData on the UI side. Required to
   * compute peaks for non-WAV tracks; WAV tracks decode inside the worker.
   */
  decodeBytes?: (bytes: ArrayBuffer) => Promise<PcmData>;
  /** Buckets for stored overview waveforms. Default 2048. */
  waveformBuckets?: number;
  idFactory?: () => string;
}

type Listener = (event: LibraryEvent) => void;

const defaultId = (): string =>
  (globalThis.crypto?.randomUUID?.() ?? `t-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export class TrackLibrary {
  private listeners = new Set<Listener>();

  constructor(private opts: LibraryOptions) {}

  on(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: LibraryEvent): void {
    for (const l of this.listeners) l(event);
  }

  /**
   * Import local files. Metadata is probed from container headers (exact for
   * WAV, estimate for MP3) and ID3v2 tags, with a filename fallback. Waveform
   * analysis is queued right away, at low priority for the backlog.
   */
  async importFiles(files: ImportableFile[]): Promise<ImportResult[]> {
    const results: ImportResult[] = [];
    for (const file of files) {
      try {
        const meta = probeMetadata(file.bytes, file.name);
        if (meta.format === 'unknown') throw new Error('unrecognized audio format (expected WAV or MP3)');
        const guess = parseFilename(file.name);
        const record: TrackRecord = {
          id: (this.opts.idFactory ?? defaultId)(),
          title: meta.title ?? guess.title,
          durationSec: meta.durationSec ?? 0,
          sampleRate: meta.sampleRate ?? 0,
          channels: meta.channels ?? 0,
          format: meta.format,
          byteSize: file.bytes.byteLength,
          addedAt: Date.now(),
          analysisStatus: 'pending',
        };
        if (meta.artist ?? guess.artist) record.artist = meta.artist ?? guess.artist;
        await this.opts.storage.putTrack(record, file.bytes);
        this.emit({ type: 'track-added', track: record });
        results.push({ file: file.name, ok: true, track: record });
        void this.analyze(record.id).catch(() => undefined);
      } catch (err) {
        results.push({ file: file.name, ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    }
    return results;
  }

  /** Compute (or return cached) waveform peaks for a track. */
  async analyze(trackId: string, priority = 10): Promise<WaveformData | null> {
    const cached = await this.opts.storage.getWaveform(trackId);
    if (cached) return cached;
    const bytes = await this.opts.storage.getAudio(trackId);
    const track = await this.opts.storage.getTrack(trackId);
    if (!bytes || !track) throw new Error(`unknown track ${trackId}`);
    try {
      let data: WaveformData;
      if (track.format === 'wav') {
        data = await this.opts.waveforms.computePeaks(
          { kind: 'wav-bytes', bytes: bytes.slice(0) },
          { buckets: this.opts.waveformBuckets }, priority,
        );
      } else {
        if (!this.opts.decodeBytes) throw new Error(`no decoder configured for format ${track.format}`);
        const pcm = await this.opts.decodeBytes(bytes.slice(0));
        data = await this.opts.waveforms.computePeaks(
          { kind: 'pcm', pcm }, { buckets: this.opts.waveformBuckets }, priority,
        );
      }
      await this.opts.storage.putWaveform(trackId, data);
      await this.updateStatus(trackId, 'ready');
      return data;
    } catch (err) {
      await this.updateStatus(trackId, 'failed', err instanceof Error ? err.message : String(err));
      return null;
    }
  }

  /**
   * Prioritise the track the user just loaded onto a deck: jumps the queue
   * ahead of import backlog jobs. Returns cached peaks when already ready.
   */
  async prioritize(trackId: string): Promise<WaveformData | null> {
    return this.analyze(trackId, 0);
  }

  async getWaveform(trackId: string): Promise<WaveformData | undefined> {
    return this.opts.storage.getWaveform(trackId);
  }

  async list(): Promise<TrackRecord[]> { return this.opts.storage.listTracks(); }

  async remove(trackId: string): Promise<void> {
    await this.opts.storage.removeTrack(trackId);
    this.emit({ type: 'track-removed', trackId });
  }

  /** Original bytes for a track (e.g. to feed decodeAudioData at deck load). */
  async getAudio(trackId: string): Promise<ArrayBuffer | undefined> {
    return this.opts.storage.getAudio(trackId);
  }

  async getCoverTag(id: string, signal?: AbortSignal): Promise<ArrayBuffer | null> {
    return this.opts.storage.getCoverTag?.(id, signal) ?? null;
  }

  private async updateStatus(trackId: string, status: TrackRecord['analysisStatus'], error?: string): Promise<void> {
    if(this.opts.storage.setAnalysis){await this.opts.storage.setAnalysis(trackId,status,error);this.emit({type:'analysis',trackId,status});return}
    const track = await this.opts.storage.getTrack(trackId);
    if (!track) return;
    const audio = await this.opts.storage.getAudio(trackId);
    const updated: TrackRecord = { ...track, analysisStatus: status };
    if (error) updated.analysisError = error; else delete updated.analysisError;
    await this.opts.storage.putTrack(updated, audio ?? new ArrayBuffer(0));
    this.emit({ type: 'analysis', trackId, status });
  }
}
